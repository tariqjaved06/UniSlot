"""Persisted term drafts and read-only Fall 2026 source schedules."""

import argparse
import json
from dataclasses import asdict
from datetime import date, time
from itertools import pairwise

from sqlalchemy import text
from sqlalchemy.engine import Connection

from ..core.database import ELC_PREVIEW_TERMS, engine, rows
from .electives import apply_elective_labels
from .repository import load_problem
from ..core.models import ScheduleError
from .solver import candidates, solve_draft

DEPARTMENTS = ("CS", "EE", "PHY")
HISTORICAL_TERM = "Fall 2026"
TERM_ALIASES = {
    f"{season[:2].lower()}{year[-2:]}": term
    for term in (HISTORICAL_TERM, *ELC_PREVIEW_TERMS)
    for season, year in (term.split(),)
}


def normalize_term(term: str) -> str:
    return TERM_ALIASES.get(term.strip().lower(), term.strip().title())


def json_value(value):
    if isinstance(value, (date, time)):
        return value.isoformat()
    raise TypeError(f"Unexpected draft field {type(value).__name__}")


def coverage(connection: Connection, term: str, departments: tuple[str, ...]):
    return rows(connection, """
        SELECT s.section_code, s.program, s.dept_code, s.confirmed_count,
               COALESCE(s.confirmed_count, s.size_est) AS enrollment,
               COUNT(o.offering_id) AS offerings,
               COALESCE(SUM(o.sessions_per_week) FILTER (WHERE o.needs_room), 0) AS weekly_sessions,
               BOOL_OR(o.projected) AS projected,
               COALESCE(BOOL_AND(o.source_term = 'Proposed elective'), FALSE) AS elective_only,
               ARRAY_AGG(DISTINCT o.curriculum_source) FILTER (WHERE o.curriculum_source IS NOT NULL) AS curriculum_sources,
               ARRAY_AGG(DISTINCT c.course_code || ' ' || c.title)
                   FILTER (WHERE NOT o.needs_room AND s.program = 'ELC') AS outside_timetable
        FROM sections s LEFT JOIN v_schedule_inputs_with_evidence o USING(section_pk)
        LEFT JOIN courses c USING(course_id)
        WHERE s.term = :term AND s.dept_code = ANY(:departments)
        GROUP BY s.section_pk ORDER BY s.dept_code, s.program, s.semester, s.section_code
    """, term=term, departments=list(departments))


def grid(connection: Connection):
    return rows(connection, """
        SELECT slot_no, start_time, end_time FROM timeslots WHERE day = 'Mon' ORDER BY slot_no
    """)


def create_draft(term: str, departments: tuple[str, ...] = DEPARTMENTS) -> dict:
    term = normalize_term(term)
    departments = tuple(sorted(set(departments)))
    if term == HISTORICAL_TERM:
        raise ScheduleError("Fall 2026 is an imported historical timetable. Choose a future term to generate a draft.")
    if not departments or not set(departments).issubset(DEPARTMENTS):
        raise ScheduleError("Choose at least one supported department.")
    with engine.begin() as connection:
        connection.execute(text("SELECT pg_advisory_xact_lock(hashtext(:term), hashtext(:scope))"),
                           {"term": term, "scope": ",".join(departments)})
        if not connection.scalar(text("SELECT EXISTS (SELECT 1 FROM academic_terms WHERE term = :term)"), {"term": term}):
            raise ScheduleError("That teaching term has not been registered.")
        sections = coverage(connection, term, departments)
        if not sections:
            raise ScheduleError("No sections are registered for the selected term and departments.")
        department_by_section = {section["section_code"]: section["dept_code"] for section in sections}
        missing = [section for section in sections if section["offerings"] == 0]
        sessions, unscheduled, warnings = [], [], []
        projected = any(section["projected"] or section["confirmed_count"] is None for section in sections)
        stats = {"assignments": 0, "backtracks": 0, "seconds": 0}
        classroom_capacity = None
        room_reviews = {}
        if any(section["weekly_sessions"] for section in sections):
            problem, warnings, assigned, titles, times, input_projected = load_problem(
                connection, term, departments=departments,
            )
            projected = projected or input_projected
            curriculum_evidence = {item["offering_id"]: item for item in rows(connection, """
                SELECT offering_id, curriculum_source, to_jsonb(o)->>'proposed_elective_intake' AS proposed_elective_intake
                FROM v_schedule_inputs_with_evidence o
                WHERE term = :term AND curriculum_source IS NOT NULL
            """, term=term)}
            placements, search_stats = solve_draft(problem)
            stats = asdict(search_stats)
            rooms = {room.code: room for room in problem.rooms}
            classrooms = {room.code for room in problem.rooms if room.kind == "lecture" and room.capacity is not None}
            demand = sum(session.duration for session in problem.sessions
                         if session.component == "Lecture" or session.room_kind == "lecture")
            available = sum((room, day, slot) not in problem.room_blocks for room in classrooms
                            for day, slots in problem.slots.items() for slot in slots)
            classroom_capacity = {"required_slots": demand, "available_slots": available,
                                  "minimum_shortfall": max(0, demand - available)}
            if classroom_capacity["minimum_shortfall"]:
                warnings.append(f"Classroom demand is {demand} periods, with only {available} bookable periods in the current room inventory.")
            unverified = set()
            for session, placement in zip(problem.sessions, placements, strict=True):
                instructor = assigned.get(session.offering_id)
                curriculum = curriculum_evidence.get(session.offering_id, {})
                entry = {
                    "offering_id": session.offering_id, "session_no": session.number,
                    "course_code": session.course_code, "title": titles[session.offering_id],
                    "component": session.component, "sections": session.section_codes,
                    "department": department_by_section[session.section_codes[0]],
                    "teacher": instructor.name if instructor else None,
                    "teacher_id": instructor.teacher_id if instructor else None,
                    "instructor_basis": instructor.basis if instructor else None,
                    "curriculum_source": curriculum.get("curriculum_source"),
                    "proposed_elective_intake": curriculum.get("proposed_elective_intake"),
                    "lab_group": session.lab_group, "lab_groups": session.lab_groups,
                }
                if placement is None:
                    if session.component == "Lab" and session.room_kind != "lecture" and not problem.lab_rooms.get(session.course_id):
                        entry["reason"] = "No eligible lab room is recorded"
                    elif next(candidates(problem, session), None) is None:
                        entry["reason"] = "No eligible room and time"
                    else:
                        entry["reason"] = "No conflict-free placement found"
                    unscheduled.append(entry)
                    continue
                first, last = placement.slots[0], placement.slots[-1]
                if not rooms[placement.room].verified:
                    unverified.add(placement.room)
                sessions.append({
                    **entry, "day": placement.day, "start_slot": first, "end_slot": last,
                    "start_time": times[placement.day, first]["start_time"],
                    "end_time": times[placement.day, last]["end_time"], "room_id": placement.room,
                })
            if unverified:
                warnings.append("Room details need confirmation: " + ", ".join(sorted(unverified)) + ".")
                for item in rows(connection, """
                    SELECT e.*, r.capacity, r.capacity_status, r.working_stations
                    FROM room_review_evidence e JOIN rooms r USING (room_id)
                    WHERE e.room_id = ANY(:room_ids)
                """, room_ids=sorted(unverified)):
                    room_id = item.pop("room_id")
                    room_reviews[room_id] = {**item, "planning_limit": rooms[room_id].effective_capacity}
        elective_reservations = apply_elective_labels(connection, term, departments, sessions, unscheduled)
        if elective_reservations:
            warnings.append("Reserved electives need staffing or timetable coverage before they can be offered.")
        if any(item.get("proposed_elective_intake") for item in sessions + unscheduled):
            warnings.append("Proposed electives use the cohort scheme. Confirm course offerings and individual prerequisites before registration.")
        elective_only = [item["section_code"] for item in sections if item["elective_only"]]
        if elective_only:
            warnings.append("Only proposed electives are placed for these sections. Confirm their remaining course allocations: "
                            + ", ".join(elective_only) + ".")
        if missing and not warnings:
            warnings = [f"{item['section_code']} has no course reference." for item in missing]
        missing_departments = sorted(set(departments) - {section["dept_code"] for section in sections})
        if missing_departments:
            warnings.append("No registered sections for: " + ", ".join(missing_departments) + ".")
        if term != "Spring 2027":
            warnings.append("Draft includes registered cohorts only. Future intakes need confirmed sections and enrollments.")
        result = {
            "term": term, "departments": departments, "sessions": sessions, "grid": grid(connection),
            "sections": sections, "missing_sections": missing, "unscheduled": unscheduled,
            "curriculum_review_sections": [item for item in sections if item["curriculum_sources"]],
            "session_count": len(sessions), "search_stats": stats, "warnings": warnings,
            "projected": projected, "source": "draft", "classroom_capacity": classroom_capacity,
            "room_reviews": room_reviews,
            "elective_reservations": elective_reservations,
            "instructor_vacancies": sum(session["teacher_id"] is None and session.get("elective_status") != "reserved"
                                        for session in sessions),
        }
        payload = json.dumps(result, default=json_value)
        generated_at = connection.scalar(text("""
            INSERT INTO timetable_drafts (term, departments, payload)
            VALUES (:term, :departments, CAST(:payload AS jsonb))
            ON CONFLICT (term, departments) DO UPDATE SET payload = EXCLUDED.payload, generated_at = now()
            RETURNING generated_at
        """), {"term": term, "departments": list(departments), "payload": payload})
        return {**result, "generated_at": generated_at}


def read_timetable(connection: Connection, term: str, departments: tuple[str, ...] | None = None):
    term = normalize_term(term)
    if term == HISTORICAL_TERM:
        return historical_timetable(connection, departments or DEPARTMENTS)
    if not connection.scalar(text("SELECT EXISTS (SELECT 1 FROM academic_terms WHERE term = :term)"), {"term": term}):
        return None
    saved = rows(connection, """
        SELECT generated_at, payload FROM timetable_drafts
        WHERE term = :term AND (:any_scope OR departments = CAST(:departments AS text[]))
        ORDER BY cardinality(departments) DESC, generated_at DESC LIMIT 1
    """, term=term, any_scope=departments is None, departments=list(departments or ()))
    if saved:
        item = saved[0]
        payload = item["payload"]
        if "elective_reservations" not in payload:
            payload["elective_reservations"] = apply_elective_labels(
                connection, term, payload.get("departments", departments or DEPARTMENTS),
                payload["sessions"], payload.get("unscheduled", []),
            )
        return {**payload, "generated_at": item["generated_at"], "generation": {
            "warnings": payload["warnings"], "projected": payload["projected"], "search_stats": payload["search_stats"],
        }}
    return {
        "term": term, "sessions": [], "sections": coverage(connection, term, departments or DEPARTMENTS),
        "grid": grid(connection), "generation": None,
    }


def historical_timetable(connection: Connection, departments: tuple[str, ...]):
    meetings = rows(connection, """
        SELECT DISTINCT ON (m.dept_code, m.section_code, m.course_code, m.day, m.start_time, m.end_time, m.room_label)
               m.dept_code AS department, m.section_code, m.course_code, m.course_title,
               m.day, m.start_time, m.end_time, m.room_id, m.room_label, m.timing_source,
               m.source_file, m.source_location, instructor.teacher_id, instructor.teacher,
               instructor.component AS confirmed_component
        FROM source_timetable_meetings m
        LEFT JOIN rooms mapped_room ON mapped_room.room_id = m.room_id
        LEFT JOIN LATERAL (
            SELECT MIN(t.teacher_id) AS teacher_id, MIN(t.full_name) AS teacher,
                   CASE WHEN COUNT(DISTINCT o.component) = 1 THEN MIN(o.component) END AS component
            FROM sections s JOIN course_offerings o USING (section_pk)
            JOIN courses c USING (course_id) JOIN teachers t USING (teacher_id)
            WHERE (s.term, s.section_code) = (m.teaching_term, m.section_code)
              AND c.course_code = m.course_code AND o.status = 'history'
              AND NOT t.is_placeholder AND o.instructor_status = 'assigned'
              AND (mapped_room.room_type NOT IN ('lab', 'lecture') OR mapped_room.room_type IS NULL
                   OR lower(o.component) = mapped_room.room_type)
            HAVING COUNT(DISTINCT t.teacher_id) = 1
        ) instructor ON TRUE
        WHERE m.teaching_term = :term AND m.dept_code = ANY(:departments)
        ORDER BY m.dept_code, m.section_code, m.course_code, m.day, m.start_time, m.end_time, m.room_label,
                 m.timing_source NULLS LAST, m.source_location
    """, term=HISTORICAL_TERM, departments=list(departments))
    timed = [item for item in meetings if item["start_time"] and item["end_time"] and
             item["day"] in ("Mon", "Tue", "Wed", "Thu", "Fri")]
    boundaries = sorted({item[key] for item in timed for key in ("start_time", "end_time")})
    slots = {point: index + 1 for index, point in enumerate(boundaries)}
    sessions = [{
        **item, "offering_id": f"history-{index}", "session_no": 1,
        "component": item["confirmed_component"] or "Imported", "historical": True,
        "sections": [item["section_code"]], "title": item["course_title"] or item["course_code"],
        "start_slot": slots[item["start_time"]], "end_slot": slots[item["end_time"]] - 1,
        "room_verified": bool(item["room_id"]), "room_id": item["room_id"] or item["room_label"],
        "instructor_basis": "Historical teaching allocation" if item["teacher_id"] else None,
    } for index, item in enumerate(timed, start=1)]
    return {
        "term": HISTORICAL_TERM, "source": "history", "sessions": sessions,
        "sections": coverage(connection, HISTORICAL_TERM, departments),
        "grid": [{"slot_no": start, "start_time": first, "end_time": last}
                 for start, (first, last) in enumerate(pairwise(boundaries), start=1)],
        "unplaced_source_meetings": [item for item in meetings
                                      if not item["start_time"] or not item["end_time"] or
                                      item["day"] not in ("Mon", "Tue", "Wed", "Thu", "Fri")],
        "generation": None,
    }


def main():
    parser = argparse.ArgumentParser(description="Generate and save timetable drafts.")
    parser.add_argument("terms", nargs="*", default=ELC_PREVIEW_TERMS)
    args = parser.parse_args()
    for term in args.terms:
        result = create_draft(term)
        print(f"{result['term']}: {len(result['sessions'])} scheduled, "
              f"{len(result['unscheduled'])} unplaced, {len(result['missing_sections'])} sections without course data, "
              f"{result['instructor_vacancies']} scheduled sessions without an instructor.", flush=True)


if __name__ == "__main__":
    main()
