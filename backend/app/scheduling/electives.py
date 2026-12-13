"""Elective labels and course-specific staffing evidence for upper semesters."""

from collections import defaultdict

from ..core.database import rows
from .staffing import Instructor


# Order the reviewed timetable courses by program and semester. These are planning
# references; a course needs a matching section allocation before it enters the draft.
COURSES = {
    "BAI": (("CSC303", "CSC337"), ("AIC456", "CSC337"), ("AIC329", "AIC378", "ECO484")),
    "BCS": (("CSC303", "CSC337"), ("CSC337",), ("CSC418", "ECO484", "HUM430", "HUM434")),
    "BCT": (("CYC367",), ("CSC303", "CSC418", "CYC378"), ("CYC312", "ECO484", "HUM430", "HUM434")),
    "BDS": (("AIC365",), ("AIC365", "CSC337", "CSC418"), ("DSC403", "ECO484", "HUM430", "HUM434")),
    "BEE": ((), ("CSC354", "EEE446"), ("EEE483",)),
    "BEL": ((), (), ("EEE463", "PHY347", "PHY348")),
    "BPH": ((), ("PHY471",), ("PHY451", "PHY456", "PHY465", "PHY476")),
    "BSE": (("AIC354", "CSC303", "CSC337"), ("CSE482",), ("CSE343",)),
    "EEE": (("EEE338", "EEE434"), ("EEE446",), ("CPE445",)),
    "ELC": (("PHY461",), ("PHY459",), ("CSC336", "PHY346", "PHY348")),
}
NUMERALS = ("I", "II", "III", "IV", "V", "VI", "VII", "VIII")
LABELS = {
    (program, semester, code): f"Elective {NUMERALS[index]}"
    for program, semesters in COURSES.items()
    for semester, courses in enumerate(semesters, 6)
    for index, code in enumerate(courses, sum(map(len, semesters[:semester - 6])))
}


def staffing_evidence(connection, course_ids):
    """Accept approved qualifications and actual teaching of the same component."""
    evidence = rows(connection, """
        WITH evidence AS (
            SELECT course_id, component, teacher_id, 0 AS priority, 'Verified course qualification' AS basis
            FROM teacher_course_qualifications WHERE course_id = ANY(:course_ids)
            UNION ALL
            SELECT DISTINCT course_id, component, teacher_id, 2, 'Documented teaching experience'
            FROM course_offerings
            WHERE status = 'history' AND needs_room AND sessions_per_week > 0
              AND course_id = ANY(:course_ids) AND teacher_id IS NOT NULL
        )
        SELECT DISTINCT ON (e.course_id, e.component, e.teacher_id)
               e.*, t.full_name, LEAST(t.max_subjects, p.value::INT) AS subject_limit
        FROM evidence e JOIN teachers t USING (teacher_id)
        JOIN scheduling_policies p ON p.policy_key = 'max_subjects_per_teacher'
        WHERE NOT t.is_placeholder
        ORDER BY e.course_id, e.component, e.teacher_id, e.priority
    """, course_ids=list(course_ids))
    candidates = defaultdict(list)
    for row in evidence:
        candidates[row["course_id"], row["component"]].append(Instructor(
            row["teacher_id"], row["full_name"], row["subject_limit"], row["priority"], 0, row["basis"],
        ))
    return candidates


def elective_offerings(connection, term, departments):
    records = rows(connection, """
        SELECT o.*, s.section_code, s.program, s.semester, COALESCE(s.confirmed_count, s.size_est) AS size_est,
               c.course_code, c.title, c.theory_credits, c.lab_credits
        FROM v_schedule_inputs_with_evidence o JOIN sections s USING (section_pk) JOIN courses c USING (course_id)
        WHERE o.term = :term AND s.dept_code = ANY(:departments) AND s.semester BETWEEN 6 AND 8
          AND o.needs_room AND o.sessions_per_week > 0
        ORDER BY o.offering_id
    """, term=term, departments=list(departments))
    return [row for row in records if (row["program"], row["semester"], row["course_code"]) in LABELS]


def repeated_electives(connection, offerings):
    """Use explicit cohort promotions to catch courses already in an earlier semester plan."""
    pairs = {(row["section_pk"], row["course_id"]) for row in offerings
             if (row["program"], row["semester"], row["course_code"]) in LABELS}
    if not pairs:
        return set()
    previous = rows(connection, """
        WITH RECURSIVE cohort(section_pk, earlier_section_pk) AS (
            SELECT section_pk, promoted_from_section_pk FROM sections WHERE section_pk = ANY(:section_ids)
            UNION ALL
            SELECT c.section_pk, s.promoted_from_section_pk
            FROM cohort c JOIN sections s ON s.section_pk = c.earlier_section_pk
        )
        SELECT DISTINCT c.section_pk, earlier.course_id
        FROM cohort c
        JOIN LATERAL (
            SELECT course_id FROM v_schedule_inputs_with_evidence WHERE section_pk = c.earlier_section_pk
            UNION
            SELECT course_id FROM course_offerings WHERE section_pk = c.earlier_section_pk AND status = 'history'
        ) earlier ON TRUE
    """, section_ids=sorted({section_id for section_id, _ in pairs}))
    return pairs & {(row["section_pk"], row["course_id"]) for row in previous}


def complete_elective_offerings(connection, offerings):
    """Supply components missing from a section when the course catalog requires them."""
    by_course = defaultdict(dict)
    for row in offerings:
        if (row["program"], row["semester"], row["course_code"]) in LABELS:
            by_course[row["section_pk"], row["course_id"]][row["component"]] = row
    if not by_course:
        return []
    lab_slots = rows(connection, "SELECT value::INT AS slots FROM scheduling_policies WHERE policy_key = 'lab_slots'")[0]["slots"]
    first_new_id = min(0, min(row["offering_id"] for row in offerings)) - 1
    additions = []
    for components in by_course.values():
        source = next(iter(components.values()))
        practical_credits = source["lab_credits"]
        # The saved Fall 2024 AI scheme specifies one practical credit for Speech Processing.
        # Keep the other intake versions on their recorded catalog hours.
        if source.get("proposed_elective_intake") == "Fall 2024" and source["course_code"] == "AIC378":
            practical_credits = 1
        for component, count, duration in (
            ("Lecture", ((source["theory_credits"] or 0) * 2 + 2) // 3, 1),
            ("Lab", practical_credits or 0, lab_slots),
        ):
            if count and component not in components:
                additions.append({
                    **source, "offering_id": first_new_id - len(additions), "component": component,
                    "sessions_per_week": count, "slots_per_session": duration, "teacher_id": None,
                    "instructor_confirmed": False, "merge_group": None, "projected": True,
                })
    return additions


def apply_elective_labels(connection, term, departments, sessions, unscheduled):
    """A reserved slot becomes an offer only when its full course can be delivered."""
    offerings = elective_offerings(connection, term, departments)
    offerings += complete_elective_offerings(connection, offerings)
    by_section = {(row["section_code"], row["course_code"], row["component"]): row for row in offerings}
    evidence = staffing_evidence(connection, {row["course_id"] for row in offerings}) if offerings else {}
    eligible = {
        key: {candidate.teacher_id: candidate.basis for candidate in candidates}
        for key, candidates in evidence.items()
    }
    expected = defaultdict(set)
    for section, code, component in by_section:
        expected[section, code].add(component)
    present = defaultdict(set)
    issues = defaultdict(set)
    repeated = repeated_electives(connection, offerings)
    for row in offerings:
        if (row["section_pk"], row["course_id"]) in repeated:
            issues[row["section_code"], row["course_code"]].add("Course already listed for this cohort in an earlier semester")
    linked = []
    for item in sessions + unscheduled:
        matches = [by_section[section, item["course_code"], item["component"]] for section in item["sections"]
                   if (section, item["course_code"], item["component"]) in by_section]
        if not matches:
            continue
        keys = [(row["section_code"], row["course_code"]) for row in matches]
        basis = eligible.get((matches[0]["course_id"], item["component"]), {}).get(item.get("teacher_id"))
        linked.append((item, keys, matches, basis))
        for key in keys:
            present[key].add(item["component"])
            if "reason" in item:
                issues[key].add("Placement needed")
            if not basis and not any((row["section_pk"], row["course_id"]) in repeated for row in matches):
                issues[key].add(f"Qualified {item['component'].lower()} instructor needed")
    for key, required in expected.items():
        for component in required - present[key]:
            issues[key].add(f"{component} placement needed")
    # A shared class must have the same offer status for each participating section.
    shared = {tuple(keys) for _, keys, _, _ in linked if len(keys) > 1}
    while shared:
        pending = {keys for keys in shared if any(issues[key] for key in keys)}
        if not pending:
            break
        for keys in pending:
            for key in keys:
                issues[key].add("Shared elective coverage pending")
        shared.difference_update(pending)
    for item, keys, matches, basis in linked:
        labels = {row["section_code"]: LABELS[row["program"], row["semester"], row["course_code"]] for row in matches}
        notes = sorted({note for key in keys for note in issues[key]})
        item.update(elective_label=" / ".join(dict.fromkeys(labels.values())), elective_labels=labels,
                    elective_status="reserved" if notes else "offered", elective_notes=notes)
        if not notes:
            item["instructor_basis"] = basis
        else:
            item.update(course_code=item["elective_label"], title="Elective slot reserved", teacher=None,
                        teacher_id=None, instructor_basis=None, curriculum_source=None, proposed_elective_intake=None)
    return [
        {"section_code": section, "label": LABELS[row["program"], row["semester"], code],
         "reasons": sorted(issues[section, code])}
        for (section, code), components in sorted(expected.items()) if issues[section, code]
        for row in [by_section[section, code, min(components)]]
    ]
