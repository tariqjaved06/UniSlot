"""Load the timetable planning and faculty workbooks into the new database."""

import argparse
import hashlib
import json
from datetime import date, time
from pathlib import Path

import sys

from openpyxl import load_workbook
from sqlalchemy import text

# Make the backend package importable when this script runs from the project root.
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "backend"))

from app.core.database import PROJECT, engine  # noqa: E402


FACULTY_WORKBOOK = PROJECT / "data/workbooks/CS PHY EE Faculty and Subject Matches.xlsx"
PLANNING_WORKBOOK = PROJECT / "data/workbooks/Spring 2027 Timetable Inputs - Draft Counts.xlsx"

SCHEMA = """
CREATE SCHEMA IF NOT EXISTS workbook;
CREATE TABLE IF NOT EXISTS workbook.import_rows (
    workbook_name text NOT NULL,
    workbook_sha256 text NOT NULL,
    worksheet text NOT NULL,
    excel_row int NOT NULL CHECK (excel_row >= 8),
    values jsonb NOT NULL CHECK (jsonb_typeof(values) = 'object'),
    PRIMARY KEY (workbook_name, worksheet, excel_row)
);
CREATE TABLE IF NOT EXISTS workbook.faculty_course_matches (
    workbook_name text NOT NULL,
    worksheet text NOT NULL,
    excel_row int NOT NULL,
    dept_code text NOT NULL,
    program text NOT NULL,
    course_id int NOT NULL REFERENCES public.courses,
    teacher_id int REFERENCES public.teachers,
    instructor text NOT NULL,
    component text NOT NULL CHECK (component IN ('Lecture','Lab','Review')),
    faculty_home_department text,
    qualification text,
    research text,
    match_basis text NOT NULL,
    evidence text,
    source_urls text[] NOT NULL,
    review_note text,
    CHECK (left(match_basis, 12) <> 'Math faculty' OR faculty_home_department IS NOT DISTINCT FROM 'Mathematics'),
    FOREIGN KEY (program, dept_code) REFERENCES public.programs (program, dept_code),
    PRIMARY KEY (workbook_name, worksheet, excel_row),
    FOREIGN KEY (workbook_name, worksheet, excel_row)
        REFERENCES workbook.import_rows ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_workbook_matches_course_program
    ON workbook.faculty_course_matches (course_id, program, component);
"""


def read_workbook(path: Path) -> list[dict]:
    """Preserve Excel row numbers, displayed values and native source links."""
    book = load_workbook(path, data_only=True)
    with path.open("rb") as workbook_file:
        digest = hashlib.file_digest(workbook_file, "sha256").hexdigest()
    result = []
    try:
        for sheet in book:
            header = [(cell.column, cell.value) for cell in sheet[7] if cell.value]
            if not header or len({name for _, name in header}) != len(header):
                raise ValueError(f"Missing or duplicate headers in {path.name}/{sheet.title}")
            for number in range(8, sheet.max_row + 1):
                cells = {name: sheet.cell(number, col) for col, name in header}
                values = {name: cell.value for name, cell in cells.items()}
                if not any(value is not None for value in values.values()):
                    continue
                values["Source URLs"] = [
                    cell.hyperlink.target for cell in cells.values()
                    if cell.hyperlink and cell.hyperlink.target
                ]
                result.append(dict(workbook_name=path.name, workbook_sha256=digest,
                                   worksheet=sheet.title, excel_row=number, values=values))
    finally:
        book.close()
    return result


def json_value(value):
    if isinstance(value, (date, time)):
        return value.isoformat()
    raise TypeError(f"Unsupported Excel value type: {type(value).__name__}")


def load(faculty_path: Path, planning_path: Path):
    faculty = read_workbook(faculty_path)
    planning = read_workbook(planning_path)
    if not faculty or not planning:
        raise ValueError("Both workbooks must contain data rows.")
    inputs = [{**row, "values": json.dumps(row["values"], default=json_value)} for row in faculty + planning]
    with engine.begin() as connection:
        connection.execute(text("SELECT pg_advisory_xact_lock(hashtext('timetable-workbooks'))"))
        connection.exec_driver_sql(SCHEMA)
        course_ids = {
            (code, title): course_id for course_id, code, title in connection.execute(
                text("SELECT course_id, course_code, title FROM public.courses")
            )
        }
        assignments = []
        for row in faculty:
            v = row["values"]
            course_key = (v["Course code"], v["Course title"])
            if course_key not in course_ids:
                raise ValueError(f"Course {course_key!r} is missing at Excel row {row['excel_row']}.")
            teacher_id = v["Teacher ID"]
            if teacher_id is None:
                if not v["Teaching match"].startswith("Math faculty") or v["Faculty home department"] != "Mathematics":
                    raise ValueError(f"Missing teacher ID at Excel row {row['excel_row']}.")
                connection.execute(text("""
                    INSERT INTO public.teachers(full_name, home_dept, qualification, qualification_source)
                    VALUES (:name, 'MATH', :qualification, :source)
                    ON CONFLICT (full_name) DO NOTHING
                """), dict(name=v["Instructor"], qualification=v["Qualification"],
                           source=next(iter(v["Source URLs"]), None)))
                teacher_id = connection.execute(text("""
                    SELECT teacher_id FROM public.teachers WHERE full_name = :name AND home_dept = 'MATH'
                """), {"name": v["Instructor"]}).scalar_one()
            assignments.append(dict(
                workbook_name=row["workbook_name"], worksheet=row["worksheet"], excel_row=row["excel_row"],
                dept_code=v["Department"], program=v["Program"], course_id=course_ids[course_key],
                teacher_id=teacher_id, instructor=v["Instructor"], component=v["Component"],
                faculty_home_department=v["Faculty home department"], qualification=v["Qualification"],
                research=v["Research or technical work"], match_basis=v["Teaching match"],
                evidence=v["Evidence or term"], source_urls=v["Source URLs"], review_note=v["Review note"],
            ))
        for name in sorted({row["workbook_name"] for row in inputs}):
            connection.execute(text("DELETE FROM workbook.import_rows WHERE workbook_name = :name"), {"name": name})
        connection.execute(text("""
            INSERT INTO workbook.import_rows (workbook_name, workbook_sha256, worksheet, excel_row, values)
            VALUES (:workbook_name, :workbook_sha256, :worksheet, :excel_row, CAST(:values AS jsonb))
        """), inputs)
        connection.execute(text("""
            INSERT INTO workbook.faculty_course_matches (
                workbook_name, worksheet, excel_row, dept_code, program, course_id, teacher_id, instructor,
                component, faculty_home_department, qualification, research, match_basis, evidence, source_urls, review_note
            ) VALUES (
                :workbook_name, :worksheet, :excel_row, :dept_code, :program, :course_id, :teacher_id, :instructor,
                :component, :faculty_home_department, :qualification, :research, :match_basis, :evidence,
                :source_urls, :review_note
            )
        """), assignments)
    print(f"Imported {len(faculty)} linked faculty matches and {len(planning)} planning workbook rows.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--faculty", type=Path, default=FACULTY_WORKBOOK)
    parser.add_argument("--planning", type=Path, default=PLANNING_WORKBOOK)
    args = parser.parse_args()
    load(args.faculty, args.planning)
