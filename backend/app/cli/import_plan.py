"""Load the reviewed Spring 2027 inputs and create the four-term planning horizon."""

import argparse
import json
from pathlib import Path

from sqlalchemy import text

from ..core.database import PROJECT, engine

FUTURE_TERMS = [(2027, "Fall"), (2028, "Spring"), (2028, "Fall")]


def apply(file: Path) -> None:
    payload = json.loads(file.read_text(encoding="utf-8"))
    sections = payload["sections"]
    rooms = payload["rooms"]
    meetings = [meeting for meeting in payload["meetings"]
                if not (meeting["teaching_term"] == "Fall 2026" and meeting["department"] == "PHY"
                        and meeting["section_code"].startswith("ELC-"))]

    with engine.begin() as connection:
        connection.execute(text("SELECT pg_advisory_xact_lock(hashtext('timetable'), hashtext('Spring 2027'))"))
        connection.execute(text("SELECT roll_over_term('Fall 2026', 'Spring 2027')"))
        expected = set(connection.execute(text("SELECT section_code FROM sections WHERE term = 'Spring 2027'")).scalars())
        submitted = {row["section_code"] for row in sections}
        if expected != submitted or len(submitted) != len(sections):
            raise ValueError(f"Section mismatch. Missing {sorted(expected - submitted)}. Extra {sorted(submitted - expected)}.")
        if any(type(row["confirmed_count"]) is not int or row["confirmed_count"] <= 0 for row in sections):
            raise ValueError("The imported Spring 2027 headcounts must be positive integers.")
        connection.execute(text("""
            UPDATE sections SET confirmed_count = :confirmed_count, size_est = :confirmed_count,
              size_source = 'Spring 2027 headcount confirmed by user'
            WHERE term = 'Spring 2027' AND section_code = :section_code
        """), sections)
        room_codes = set(connection.execute(text("SELECT room_id FROM rooms")).scalars())
        unknown = {room["room_id"] for room in rooms} - room_codes
        if unknown:
            raise ValueError(f"Unknown room codes: {sorted(unknown)}")
        if rooms:
            connection.execute(text("""
                UPDATE rooms
                SET working_stations = COALESCE(:working_stations, working_stations),
                    capacity = COALESCE(:usable_seats, capacity),
                    capacity_status = CASE WHEN :usable_seats IS NOT NULL THEN 'User confirmed' ELSE capacity_status END,
                    verified = verified OR :usable_seats IS NOT NULL
                WHERE room_id = :room_id
            """), rooms)
        connection.execute(text("""
            WITH aliases AS (
                SELECT r.room_id, regexp_replace(lower(name), '[^a-z0-9]', '', 'g') AS label
                FROM rooms r CROSS JOIN LATERAL unnest(array_prepend(r.room_id, r.aliases)) name
            ), normalized AS (
                SELECT label, min(room_id) AS room_id FROM aliases WHERE label <> ''
                GROUP BY label HAVING COUNT(DISTINCT room_id) = 1
            )
            INSERT INTO source_timetable_meetings (
                source_file, source_location, teaching_term, dept_code, cohort_intake_label, section_code,
                course_code, course_title, day, start_time, end_time, timing_source, room_label, room_id, note
            )
            SELECT m.document, m.location, m.teaching_term, m.department, m.cohort_intake, m.section_code,
                   m.course_code, m.course_title, m.day, m.start_time, m.end_time, m.timing_source,
                   m.room_label, n.room_id, m.note
            FROM jsonb_to_recordset(CAST(:meetings AS jsonb)) AS m(
                document TEXT, location TEXT, department TEXT, teaching_term TEXT, cohort_intake TEXT, section_code TEXT,
                day TEXT, course_code TEXT, course_title TEXT, room_label TEXT, start_time TIME, end_time TIME,
                timing_source TEXT, note TEXT
            ) LEFT JOIN normalized n ON n.label = regexp_replace(lower(m.room_label), '[^a-z0-9]', '', 'g')
            ON CONFLICT (source_file, source_location) DO UPDATE
            SET room_id = EXCLUDED.room_id, room_label = EXCLUDED.room_label,
                start_time = EXCLUDED.start_time, end_time = EXCLUDED.end_time,
                timing_source = EXCLUDED.timing_source, note = EXCLUDED.note
        """), {"meetings": json.dumps(meetings)})

        previous = "Spring 2027"
        for year, season in FUTURE_TERMS:
            term = f"{season} {year}"
            connection.execute(text("""
                INSERT INTO academic_terms (term, academic_year, season) VALUES (:term, :year, :season)
                ON CONFLICT (term) DO NOTHING
            """), dict(term=term, year=year, season=season))
            connection.execute(text("SELECT roll_over_term(:previous, :upcoming)"), dict(previous=previous, upcoming=term))
            previous = term

        readiness = connection.execute(text("""
            SELECT r.* FROM v_term_schedule_readiness r JOIN academic_terms t USING (term)
            WHERE r.term <> 'Fall 2026' ORDER BY t.academic_year, t.season = 'Fall'
        """)).mappings().all()
    for row in readiness:
        print(dict(row))
    print(f"Imported {len(sections)} headcounts, {len(rooms)} room records and {len(meetings)} timetable cells.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", nargs="?", type=Path, default=PROJECT / "database/data/planning_inputs.json")
    apply(parser.parse_args().file)
