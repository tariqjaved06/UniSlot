"""Faculty profiles with sourced qualifications and course-level evidence."""

from collections import defaultdict

from sqlalchemy import text
from sqlalchemy.engine import Connection

from ..core.database import rows
from ..scheduling.electives import LABELS, apply_elective_labels


def faculty_profiles(connection: Connection, teacher_id: int | None = None) -> list[dict]:
    people = rows(connection, """
        SELECT t.teacher_id, t.full_name, t.title, t.designation, t.qualification, t.is_placeholder,
               t.qualification_source, t.designation_source, COALESCE(t.home_dept, t.dept_guess) AS department,
               ARRAY(SELECT c.course_code || ' ' || c.title FROM teacher_subjects ts JOIN courses c USING (course_id)
                     WHERE ts.teacher_id = t.teacher_id AND ts.is_primary ORDER BY ts.rank_in_teacher, c.course_code) AS subjects
        FROM teachers t WHERE (:all_teachers OR t.teacher_id = :teacher_id)
        ORDER BY t.is_placeholder, t.full_name
    """, all_teachers=teacher_id is None, teacher_id=teacher_id)
    by_id = {person["teacher_id"]: person for person in people}
    if not by_id:
        return []
    for person in people:
        base = person["qualification"]
        person["qualifications"] = [] if not base else [{
            "description": base, "sources": [person["qualification_source"]] if person["qualification_source"] else [],
        }]
        person["education"] = []
        person["teaching_history"] = []
        person["future_assignments"] = []
        person["teaching_capabilities"] = []

    education = rows(connection, """
        SELECT teacher_id, degree, institution, completion_year, specialization
        FROM teacher_education WHERE teacher_id = ANY(:ids)
        ORDER BY teacher_id, sort_order
    """, ids=list(by_id))
    for record in education:
        by_id[record.pop("teacher_id")]["education"].append(record)

    allocations = rows(connection, """
        SELECT o.teacher_id, o.term, o.course_id, c.course_code, c.title, o.component,
               o.status, o.instructor_confirmed,
               jsonb_agg(DISTINCT jsonb_build_array(s.section_code, s.program, s.semester)) AS sections
        FROM course_offerings o JOIN courses c USING (course_id) JOIN sections s USING (section_pk)
        WHERE o.teacher_id = ANY(:ids) AND o.needs_room AND o.sessions_per_week > 0
        GROUP BY o.teacher_id, o.term, o.course_id, c.course_code, c.title, o.component, o.status, o.instructor_confirmed
        ORDER BY o.term, c.course_code, o.component
    """, ids=list(by_id))
    for item in allocations:
        person = by_id[item.pop("teacher_id")]
        status = item.pop("status")
        confirmed = item.pop("instructor_confirmed")
        item["sections"] = sorted(section for section, program, semester in item["sections"]
                                  if status == "history" or (program, semester, item["course_code"]) not in LABELS)
        if status == "history":
            person["teaching_history"].append({**item, "basis": "Historical teaching allocation"})
        elif item["sections"]:
            person["future_assignments"].append({
                **item, "status": "confirmed" if confirmed else "planned_candidate",
            })

    qualifications = rows(connection, """
        SELECT q.teacher_id, q.course_id, c.course_code, c.title, q.component, q.evidence
        FROM teacher_course_qualifications q JOIN courses c USING (course_id)
        WHERE q.teacher_id = ANY(:ids) ORDER BY c.course_code, q.component
    """, ids=list(by_id))
    for qualification in qualifications:
        by_id[qualification.pop("teacher_id")]["teaching_capabilities"].append({
            **qualification, "status": "verified", "basis": "Verified course qualification", "sources": [],
        })

    if connection.scalar(text("SELECT to_regclass('workbook.faculty_course_matches')")) is not None:
        add_workbook_evidence(connection, by_id)
    supplemental = rows(connection, """
        SELECT e.teacher_id, c.course_id, c.course_code, c.title, e.component, e.evidence,
               ARRAY[e.source_url] AS sources
        FROM draft_instructor_candidates e JOIN courses c USING (course_id)
        WHERE e.teacher_id = ANY(:ids) ORDER BY c.course_code, e.component
    """, ids=list(by_id))
    for option in supplemental:
        by_id[option.pop("teacher_id")]["teaching_capabilities"].append({
            **option, "status": "suggested", "basis": "Sourced instructor candidate",
        })
    add_draft_assignments(connection, by_id)
    return people


def add_workbook_evidence(connection, by_id):
    evidence = rows(connection, """
        SELECT m.teacher_id, m.course_id, c.course_code, c.title, m.component, m.qualification,
               m.match_basis, m.evidence, m.source_urls, m.workbook_name, m.worksheet, m.excel_row
        FROM workbook.faculty_course_matches m JOIN courses c USING (course_id)
        WHERE m.teacher_id = ANY(:ids)
        ORDER BY m.teacher_id, c.course_code, m.component, m.match_basis, m.workbook_name, m.worksheet, m.excel_row
    """, ids=list(by_id))
    seen = defaultdict(set)
    for row in evidence:
        person = by_id[row["teacher_id"]]
        description = (row["qualification"] or "").strip()
        if description and not description.lower().startswith(("not ", "unverified", "unknown", "see ")):
            sources = [url for url in row["source_urls"] if url.startswith(("https://", "http://"))]
            existing = next((item for item in person["qualifications"] if item["description"] == description), None)
            if existing:
                existing["sources"] = sorted({*existing["sources"], *sources})
            else:
                person["qualifications"].append({"description": description, "sources": sources})
            if not person["qualification"] and sources:
                person["qualification"] = description
                person["qualification_source"] = sources[0]

        category = row["match_basis"].lower()
        if "suggestion" not in category and "related course" not in category:
            continue
        key = (row["course_id"], row["component"], row["match_basis"])
        if key not in seen[row["teacher_id"]]:
            seen[row["teacher_id"]].add(key)
            person["teaching_capabilities"].append({
                "course_id": row["course_id"], "course_code": row["course_code"], "title": row["title"],
                "component": None if row["component"] == "Review" else row["component"],
                "status": "suggested", "basis": row["match_basis"],
                "evidence": row["evidence"], "sources": row["source_urls"],
            })


def add_draft_assignments(connection, by_id):
    drafts = rows(connection, """
        SELECT DISTINCT ON (term) term, departments, payload FROM timetable_drafts
        ORDER BY term, cardinality(departments) DESC, generated_at DESC
    """)
    assignments = defaultdict(set)
    for draft in drafts:
        payload = draft["payload"]
        if "elective_reservations" not in payload:
            apply_elective_labels(connection, draft["term"], draft["departments"],
                                  payload["sessions"], payload.get("unscheduled", []))
        for item in payload["sessions"]:
            if item.get("teacher_id") in by_id and item.get("elective_status") != "reserved":
                key = (item["teacher_id"], draft["term"], item["course_code"], item["title"], item["component"],
                       item.get("elective_label"), item.get("instructor_basis"))
                assignments[key].update(item["sections"])

    for key in sorted(assignments, key=lambda item: item[:5]):
        teacher, term, code, title, component, label, basis = key
        by_id[teacher]["future_assignments"].append({
            "term": term, "course_code": code, "title": title, "component": component,
            "elective_label": label, "basis": basis, "sections": sorted(assignments[key]), "status": "draft",
        })
