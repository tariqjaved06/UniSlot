"""Load scheduling problems (sessions, rooms, slots, instructors) from PostgreSQL."""

from collections import defaultdict
from dataclasses import asdict, replace
from math import ceil
from statistics import median_low

from sqlalchemy import text
from sqlalchemy.engine import Connection

from .electives import LABELS, complete_elective_offerings, repeated_electives, staffing_evidence
from .lab_evidence import CLASSROOM_PRACTICALS, COMPUTER_PRACTICALS, provisional_labs
from ..core.models import Problem, Room, ScheduleError, Session
from .solver import solve
from .staffing import (
    MULTI_SECTION_SUBJECT_LIMIT,
    SINGLE_SECTION_SUBJECT_LIMIT,
    SUGGESTED_INSTRUCTOR_PRIORITY,
    Instructor,
    TeachingLoad,
    allocate_draft_instructors,
    allocate_instructors,
)
from ..core.database import ELC_PREVIEW_TERMS, engine, rows


def load_problem(connection: Connection, term: str, *, departments: tuple[str, ...] | None = None):
    source = "v_schedule_inputs_with_evidence" if departments else "v_elc_preview_offerings"
    offerings = rows(connection, f"""
        SELECT o.*, s.section_code, s.program, s.semester, COALESCE(s.confirmed_count, s.size_est) AS size_est,
               c.course_code, c.title, c.theory_credits, c.lab_credits
        FROM {source} o JOIN sections s USING (section_pk) JOIN courses c USING (course_id)
        WHERE o.term = :term AND (:all_elc OR s.dept_code = ANY(:departments)) AND o.needs_room AND o.sessions_per_week > 0
        ORDER BY o.offering_id
    """, term=term, all_elc=departments is None, departments=list(departments or ()))
    if not offerings:
        raise ScheduleError("This term has no scheduled course offerings. Add the term's course allocations first.")
    if departments:
        offerings.extend(complete_elective_offerings(connection, offerings))

    warnings = set()
    projected = any(offering["projected"] for offering in offerings)
    if projected:
        warnings.add("Projected courses, enrollments, and instructor nominations require term confirmation. Only registered cohorts are included.")
    missing_sections = rows(connection, f"""
        SELECT s.section_code FROM sections s
        WHERE s.term = :term
          AND ((:all_elc AND s.program = 'ELC') OR (NOT :all_elc AND s.dept_code = ANY(:departments)))
          AND NOT EXISTS (SELECT 1 FROM {source} o WHERE o.section_pk = s.section_pk)
        ORDER BY s.section_code
    """, term=term, all_elc=departments is None, departments=list(departments or ()))
    for section in missing_sections:
        warnings.add(f"{section['section_code']} has no course reference and is outside this preview.")
    groups = defaultdict(list)
    for offering in offerings:
        if offering["size_est"] is None:
            warnings.add(f"Enrollment is unknown for {offering['section_code']}.")
        key = ("group", offering["merge_group"]) if offering["merge_group"] else ("offering", offering["offering_id"])
        groups[key].append(offering)

    lab_duration = connection.execute(text("""
        SELECT value::INT FROM scheduling_policies WHERE policy_key = 'lab_slots'
    """)).scalar_one()
    room_inventory = rows(connection, """
        SELECT room_id, room_type, capacity, verified, working_stations, building_code, lab_kind
        FROM rooms ORDER BY room_id
    """)
    rooms = [Room(r["room_id"], r["room_type"], r["capacity"], r["verified"], r["working_stations"])
             for r in room_inventory]
    selected_labs = {item["course_id"]: item["course_code"] for item in offerings if item["component"] == "Lab"}
    lab_rooms = defaultdict(set)
    for row in rows(connection, "SELECT course_id, room_id, basis FROM course_lab_rooms"):
        lab_rooms[row["course_id"]].add(row["room_id"])
        if departments and row["course_id"] in selected_labs and row["basis"].startswith("Provisional:"):
            code = selected_labs[row["course_id"]]
            warnings.add(f"{code} has provisional lab options. Confirm equipment, software, and room access.")
    if departments:
        # Infer a draft option only when an imported Fall 2026 meeting maps to a known lab
        # and to the same course and section. Added choices remain provisional.
        historical_options = rows(connection, """
            SELECT DISTINCT o.course_id, c.course_code, m.room_id
            FROM source_timetable_meetings m
            JOIN sections s ON (s.term, s.section_code) = (m.teaching_term, m.section_code)
            JOIN rooms r ON r.room_id = m.room_id AND r.room_type = 'lab'
            JOIN course_offerings o ON o.section_pk = s.section_pk AND o.component = 'Lab' AND o.status = 'history'
            JOIN courses c ON c.course_id = o.course_id AND c.course_code = m.course_code
            WHERE m.teaching_term = 'Fall 2026'
              AND NOT EXISTS (SELECT 1 FROM course_lab_rooms approved
                              WHERE (approved.course_id, approved.room_id) = (o.course_id, m.room_id))
            ORDER BY c.course_code, m.room_id
        """)
        for item in historical_options:
            if item["course_id"] in selected_labs:
                lab_rooms[item["course_id"]].add(item["room_id"])
                warnings.add(f"Lab eligibility needs confirmation for {item['course_code']} in {item['room_id']} (historical room).")
    if departments:
        for course_id, course_code in sorted({(item["course_id"], item["course_code"])
                                              for item in offerings if item["component"] == "Lab"}):
            options = provisional_labs(course_code, room_inventory) - lab_rooms[course_id]
            if options:
                lab_rooms[course_id].update(options)
                warnings.add(f"{course_code} has provisional lab options. Confirm equipment, software, and room access.")
        if any(item["course_code"] in CLASSROOM_PRACTICALS and item["component"] == "Lab" for item in offerings):
            warnings.add("Fehm-e-Quran practicals use a classroom in this draft. Confirm the room arrangement.")
        if any(item["curriculum_source"] for item in offerings):
            warnings.add("Published curriculum supplied course references. Confirm electives, exemptions and cohort applicability.")
    sessions = []
    load_sizes = {}
    members_by_offering = {}
    blocked_days = defaultdict(set)
    for block in rows(connection, """
        SELECT b.section_pk, b.course_id, b.component, b.session_no, b.day
        FROM session_day_blocks b JOIN sections s USING (section_pk)
        WHERE s.term = :term
    """, term=term):
        blocked_days[block["section_pk"], block["course_id"], block["component"], block["session_no"]].add(block["day"])
    for members in groups.values():
        first = members[0]
        fields = ("course_id", "component", "sessions_per_week", "slots_per_session")
        if any(any(member[field] != first[field] for field in fields) for member in members):
            raise ScheduleError(f"Shared class {first['merge_group']} has inconsistent course or hours.")
        duration = first["slots_per_session"]
        expected_duration = lab_duration if first["component"] == "Lab" else 1
        if duration != expected_duration:
            raise ScheduleError(f"Review the slot duration for {first['course_code']} {first['component']}.")
        sizes = [member["size_est"] for member in members]
        enrollment = sum(size for size in sizes if size is not None) if any(size is not None for size in sizes) else None
        groups_needed = 1
        sections = tuple(member["section_pk"] for member in members)
        codes = tuple(member["section_code"] for member in members)
        classroom_practical = departments and first["course_code"] in CLASSROOM_PRACTICALS and first["component"] == "Lab"
        if first["component"] == "Lab" and enrollment and not classroom_practical:
            approved = lab_rooms[first["course_id"]]
            available = [room.effective_capacity for room in rooms
                         if room.code in approved and room.kind == "lab" and room.effective_capacity is not None]
            group_capacity = max(available, default=enrollment)
            # Keep standard software groups small enough to use the typical workstation lab,
            # avoiding a bottleneck where most cohorts can only fit the largest three rooms.
            if departments and first["course_code"] in COMPUTER_PRACTICALS and available:
                group_capacity = median_low(available)
            groups_needed = ceil(enrollment / group_capacity)
            if groups_needed > 1:
                warnings.add(f"{'/'.join(codes)} {first['course_code']} uses {groups_needed} lab groups. Confirm group assignments.")
        sessions_per_week = first["sessions_per_week"] * groups_needed
        load_sizes[first["offering_id"]] = sessions_per_week * duration
        members_by_offering[first["offering_id"]] = members
        for number in range(1, sessions_per_week + 1):
            sessions.append(Session(
                first["offering_id"], number, first["course_id"], first["course_code"], first["component"],
                None, sections, codes, ceil(enrollment / groups_needed) if enrollment else enrollment,
                duration, (number - 1) % groups_needed + 1, groups_needed,
                "lecture" if classroom_practical else None,
                frozenset(day for section in sections
                          for day in blocked_days.get((section, first["course_id"], first["component"], number), ())),
            ))

    times = {(row["day"], row["slot_no"]): row for row in rows(connection, """
        SELECT day, slot_no, start_time, end_time FROM timeslots
        WHERE slot_no BETWEEN 1 AND 6
          AND start_time = TIME '08:30' + (slot_no - 1) * INTERVAL '90 minutes'
          AND end_time = start_time + INTERVAL '90 minutes'
          AND NOT (day = 'Fri' AND start_time < TIME '14:30' AND end_time > TIME '13:00')
        ORDER BY slot_id
    """)}
    slots = defaultdict(set)
    for day, slot in times:
        slots[day].add(slot)
    teacher_blocks = set(connection.execute(text("""
        SELECT teacher_id, day, slot_no FROM teacher_unavailability WHERE term = :term
    """), {"term": term}).tuples())
    room_blocks = set(connection.execute(text("""
        SELECT room_id, day, slot_no FROM room_unavailability WHERE term = :term
    """), {"term": term}).tuples())
    candidates = instructor_candidates(connection, term, draft=departments is not None)
    elective_courses = {
        row["course_id"] for row in offerings
        if departments and (row["program"], row["semester"], row["course_code"]) in LABELS
    }
    elective_candidates = staffing_evidence(connection, elective_courses) if elective_courses else {}
    repeated = repeated_electives(connection, offerings) if elective_courses else set()
    multi_section_cohorts = set(connection.execute(text("""
        SELECT program, semester FROM sections WHERE term = :term
        GROUP BY program, semester HAVING COUNT(*) > 1
    """), {"term": term}).tuples()) if departments else set()
    loads = []
    available = {}
    for offering_id, members in members_by_offering.items():
        options = {}
        first = members[0]
        elective = departments and any((member["program"], member["semester"], member["course_code"]) in LABELS
                                       for member in members)
        repeat = elective and any((member["section_pk"], member["course_id"]) in repeated for member in members)
        for member in members:
            if repeat:
                continue
            choices = (elective_candidates.get((member["course_id"], member["component"]), ()) if elective
                       else candidates[member["offering_id"]])
            for candidate in choices:
                if elective and member["instructor_confirmed"] and candidate.teacher_id != member["teacher_id"]:
                    continue
                if elective and member["instructor_confirmed"]:
                    candidate = replace(candidate, priority=-1)
                previous = options.get(candidate.teacher_id)
                if previous is None or (candidate.priority, candidate.rank) < (previous.priority, previous.rank):
                    options[candidate.teacher_id] = candidate
                available[candidate.teacher_id] = sum(
                    (candidate.teacher_id, day, slot) not in teacher_blocks for day, slot in times
                )
        subject_limit = (MULTI_SECTION_SUBJECT_LIMIT if any(
            (member["program"], member["semester"]) in multi_section_cohorts for member in members
        ) else SINGLE_SECTION_SUBJECT_LIMIT)
        loads.append(TeachingLoad(offering_id, first["course_id"], load_sizes[offering_id],
                                  tuple(options.values()), subject_limit))
        if not options and not repeat:
            codes = ", ".join(member["section_code"] for member in members)
            warnings.add(f"Instructor needed for {codes} {first['course_code']} {first['component']}.")
    assigned = (allocate_draft_instructors if departments else allocate_instructors)(loads, available)
    if departments:
        for load in loads:
            if load.candidates and load.offering_id not in assigned:
                members = members_by_offering[load.offering_id]
                codes = ", ".join(member["section_code"] for member in members)
                warnings.add(f"Instructor workload or availability needs review for {codes} {members[0]['course_code']} {members[0]['component']}.")
    if any(instructor.priority > 0 for instructor in assigned.values()):
        warnings.add("Provisional instructors are based on nominations, prior teaching, or cited faculty evidence. Confirm appointments and availability.")
    if any(instructor.priority >= SUGGESTED_INSTRUCTOR_PRIORITY for instructor in assigned.values()):
        warnings.add("Some classes use suggested instructors because preferred instructors were unavailable or at capacity. Review the suggested assignments before publishing.")
    sessions = [replace(session, teacher_id=assigned[session.offering_id].teacher_id)
                if session.offering_id in assigned else session for session in sessions]
    titles = {offering["offering_id"]: offering["title"] for offering in offerings}
    return Problem(sessions, rooms, slots, lab_rooms, teacher_blocks, room_blocks), sorted(warnings), assigned, titles, times, projected


def instructor_candidates(connection: Connection, term: str, *, draft: bool = False) -> dict[int, list[Instructor]]:
    source = "v_schedule_inputs_with_evidence" if draft else "v_elc_preview_offerings"
    has_workbook = connection.scalar(text("SELECT to_regclass('workbook.faculty_course_matches')")) is not None
    evidence = rows(connection, f"""
        WITH elc AS (
            SELECT o.offering_id, o.course_id, o.component, o.teacher_id, o.instructor_confirmed, o.projected,
                   course.owner_dept = 'MATH' AS math_course
            FROM {source} o JOIN courses course USING (course_id)
            WHERE o.term = :term AND o.needs_room AND o.sessions_per_week > 0
        ), candidates AS (
            SELECT o.offering_id, q.teacher_id, 0 AS priority, 0 AS rank,
                   'Verified course qualification' AS basis
            FROM elc o JOIN teacher_course_qualifications q USING (course_id, component)
            WHERE NOT o.instructor_confirmed
            UNION ALL
            SELECT offering_id, teacher_id, CASE WHEN instructor_confirmed THEN -1 ELSE 1 END, 0,
                   CASE WHEN instructor_confirmed THEN 'User-confirmed course assignment'
                        WHEN projected THEN 'Projected course nomination' ELSE 'Provisional course nomination' END
            FROM elc
            UNION ALL
            SELECT o.offering_id, ts.teacher_id, 2, ts.rank_in_teacher, 'Documented teaching experience'
            FROM elc o JOIN teacher_subjects ts USING (course_id)
            WHERE NOT o.instructor_confirmed
              AND (CASE o.component WHEN 'Lab' THEN ts.lab_sections ELSE ts.lecture_sections END) > 0
              AND (NOT :draft OR EXISTS (
                  SELECT 1 FROM course_offerings history
                  WHERE history.status = 'history' AND history.needs_room
                    AND (history.teacher_id, history.course_id, history.component) =
                        (ts.teacher_id, o.course_id, o.component)
              ))
        )
        SELECT DISTINCT ON (c.offering_id, t.teacher_id) c.offering_id, t.teacher_id, t.full_name,
               LEAST(t.max_subjects, p.value::INT) AS subject_limit, c.priority, c.rank, c.basis
        FROM candidates c JOIN teachers t USING (teacher_id)
        JOIN scheduling_policies p ON p.policy_key = 'max_subjects_per_teacher'
        JOIN elc o USING (offering_id)
        WHERE NOT t.is_placeholder AND (NOT o.math_course OR t.home_dept = 'MATH')
        ORDER BY c.offering_id, t.teacher_id, c.priority, c.rank
    """, term=term, draft=draft)
    if has_workbook:
        workbook_matches = rows(connection, f"""
            SELECT DISTINCT ON (o.offering_id, t.teacher_id) o.offering_id, t.teacher_id, t.full_name,
                   LEAST(t.max_subjects, p.value::INT) AS subject_limit,
                   CASE WHEN :draft AND (m.component = 'Review' OR m.match_basis = 'Math faculty · related course')
                        THEN :suggested_priority ELSE 3 END AS priority,
                   CASE m.match_basis WHEN 'Math faculty · related course' THEN 1
                        WHEN 'Qualification-based suggestion' THEN 1
                        WHEN 'Research-based suggestion' THEN 2 ELSE 0 END AS rank,
                   CASE WHEN m.component = 'Review'
                        THEN concat_ws(': ', m.match_basis, NULLIF(m.evidence, ''))
                        ELSE m.match_basis END AS basis
            FROM {source} o
            JOIN sections s USING (section_pk)
            JOIN courses c USING (course_id)
            JOIN workbook.faculty_course_matches m ON m.course_id = o.course_id AND m.program = s.program
            JOIN teachers t ON t.teacher_id = m.teacher_id
            JOIN scheduling_policies p ON p.policy_key = 'max_subjects_per_teacher'
            WHERE o.term = :term AND o.needs_room AND o.sessions_per_week > 0
              AND NOT o.instructor_confirmed AND NOT t.is_placeholder
              AND (c.owner_dept IS DISTINCT FROM 'MATH' OR t.home_dept = 'MATH'
                   OR (:draft AND t.home_dept IS NULL AND m.faculty_home_department = 'Mathematics'))
              AND (
                  (m.component = o.component AND c.owner_dept = 'MATH'
                   AND left(m.match_basis, 12) = 'Math faculty' AND m.faculty_home_department = 'Mathematics')
                  OR (:draft AND o.component = 'Lecture' AND m.component = 'Review'
                      AND m.match_basis IN ('Qualification-based suggestion', 'Research-based suggestion'))
              )
            ORDER BY o.offering_id, t.teacher_id, priority, rank, basis
        """, term=term, draft=draft, suggested_priority=SUGGESTED_INSTRUCTOR_PRIORITY)
        existing = {(row["offering_id"], row["teacher_id"]): row for row in evidence}
        for match in workbook_matches:
            candidate = existing.get((match["offering_id"], match["teacher_id"]))
            if candidate is None:
                evidence.append(match)
            elif candidate["priority"] > 0 and match["rank"] == 0:
                candidate["basis"] = match["basis"]
    if draft:
        added = rows(connection, f"""
            SELECT o.offering_id, t.teacher_id, t.full_name,
                   LEAST(t.max_subjects, p.value::INT) AS subject_limit, :suggested_priority AS priority, 0 AS rank,
                   concat_ws(': ', 'Suggested instructor', candidate.evidence) AS basis
            FROM {source} o JOIN draft_instructor_candidates candidate USING (course_id, component)
            JOIN teachers t ON t.teacher_id = candidate.teacher_id
            JOIN scheduling_policies p ON p.policy_key = 'max_subjects_per_teacher'
            WHERE o.term = :term AND o.needs_room AND o.sessions_per_week > 0
              AND NOT o.instructor_confirmed AND NOT t.is_placeholder
        """, term=term, suggested_priority=SUGGESTED_INSTRUCTOR_PRIORITY)
        existing = {(row["offering_id"], row["teacher_id"]): row for row in evidence}
        for match in added:
            previous = existing.get((match["offering_id"], match["teacher_id"]))
            if previous is None:
                evidence.append(match)
            elif previous["priority"] == SUGGESTED_INSTRUCTOR_PRIORITY:
                previous.update(match)
    by_offering = defaultdict(list)
    for row in evidence:
        by_offering[row["offering_id"]].append(Instructor(
            row["teacher_id"], row["full_name"], row["subject_limit"], row["priority"], row["rank"], row["basis"],
        ))
    return by_offering


def generate(term: str, *, connection: Connection | None = None) -> dict:
    if term not in ELC_PREVIEW_TERMS:
        raise ScheduleError("Choose a supported ELC preview term.")
    if connection is None:
        with engine.connect() as source:
            return generate(term, connection=source)
    problem, warnings, assigned, titles, times, projected = load_problem(connection, term)

    placements, stats = solve(problem)
    used_rooms = {placement.room for placement in placements}
    unverified = [room.code for room in problem.rooms if room.code in used_rooms and not room.verified]
    if unverified:
        warnings.append(f"Room details need confirmation: {', '.join(unverified)}.")

    preview = []
    for session, placement in zip(problem.sessions, placements):
        instructor = assigned.get(session.offering_id)
        start_slot, end_slot = placement.slots[0], placement.slots[-1]
        preview.append({
            "offering_id": session.offering_id, "session_no": session.number,
            "course_code": session.course_code, "title": titles[session.offering_id],
            "component": session.component, "sections": session.section_codes,
            "day": placement.day, "start_slot": start_slot, "end_slot": end_slot,
            "start_time": times[(placement.day, start_slot)]["start_time"],
            "end_time": times[(placement.day, end_slot)]["end_time"],
            "room_id": placement.room, "teacher": instructor.name if instructor else None,
            "teacher_id": session.teacher_id,
            "instructor_basis": instructor.basis if instructor else None,
            "lab_group": session.lab_group, "lab_groups": session.lab_groups,
        })
    return {"sessions": preview, "session_count": len(preview), "search_stats": asdict(stats),
            "warnings": warnings, "projected": projected}
