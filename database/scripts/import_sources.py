"""Extract source meetings and workbook inputs for the PostgreSQL planning import."""

import argparse
import json
import re
from pathlib import Path

import pdfplumber
from openpyxl import load_workbook


DAYS = {day.upper(): day for day in ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")}
COHORT = re.compile(r"\b((?:Fall|Spring)\s+20\d\d)\s*[-–]\s*(BCS|BSE|BAI|BDS|BCT|BEE|EEE|ELC|BEL|BPH)\s*[-–]?\s*(\d+(?:/\d+)?[A-Z]{0,2})\b", re.I)
COURSE = re.compile(r"^([A-Z]{2,4}\d{3})\s*[-–]?\s*(.*)", re.I)
TIME = re.compile(r"(?<!\d)([012]?\d:?\d{2})\s*[-–]\s*([012]?\d:?\d{2})(?!\d)")


def clean(value):
    return " ".join(str(value).split()) if value is not None else ""


def clock(value):
    digits = value.replace(":", "").zfill(4)
    hour, minute = int(digits[:2]), int(digits[2:])
    return f"{hour:02}:{minute:02}" if hour < 24 and minute < 60 else None


def read_grid(rows, cohort, document, location, department):
    intake, program, code = cohort.groups()
    day_columns = {}
    default_time = ""
    pending = None

    def emit(rooms=()):
        if pending is None:
            return
        index, titles, details = pending
        for column, day in day_columns.items():
            title = clean(titles[column]) if column < len(titles) else ""
            course = COURSE.match(title)
            if not course:
                continue
            detail = clean(details.get(column))
            raw_room = clean(rooms[column]) if column < len(rooms) else ""
            period = TIME.search(detail) or TIME.search(default_time)
            start, end = (clock(value) for value in period.groups()) if period else (None, None)
            if start and end and start >= end:
                start = end = None
            yield dict(document=document, department=department, location=f"{location}, row {index}, {day}",
                       teaching_term="Fall 2026", cohort_intake=intake.title(),
                       section_code=f"{program.upper()}-{code.upper()}", day=day,
                       course_code=course[1].upper(), course_title=course[2],
                       room_label=raw_room or None, start_time=start, end_time=end,
                       timing_source="Class cell" if TIME.search(detail) else "Row label" if period else None,
                       note=detail or None)

    for index, row in rows:
        headings = {i: DAYS[value[:3].upper()] for i, cell in enumerate(row)
                    if (value := clean(cell)).upper() in
                    {"MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"}}
        if headings:
            day_columns = headings
            continue
        if not day_columns:
            continue
        first = clean(row[0] if row else None)
        if first.lower().startswith("room"):
            yield from emit(row)
            pending = None
        elif any(COURSE.match(clean(row[i])) for i in day_columns if i < len(row)):
            yield from emit()
            pending = (index, row, {})
            default_time = first
        elif pending:
            pending[2].update({i: clean(row[i]) for i in day_columns if i < len(row)})
    yield from emit()


def pdf_meetings(path, department):
    with pdfplumber.open(path) as pdf:
        for page in pdf.pages:
            for index, table in enumerate(page.extract_tables(), start=1):
                heading = COHORT.search(" ".join(clean(cell) for row in table[:2] for cell in row))
                if heading:
                    yield from read_grid(enumerate(table, 1), heading, path.name,
                                         f"page {page.page_number}, table {index}", department)


def ee_meetings(path):
    sheet = load_workbook(path, data_only=True, read_only=True)["TT-FA26"]
    current = None
    grid = []
    for row_number, row in enumerate(sheet.iter_rows(min_col=2, max_col=7, values_only=True), start=1):
        title = COHORT.search(clean(row[5]))
        if title or clean(row[0]).lower() in {"class", "course id"}:
            if current:
                yield from read_grid(grid, current, path.name, "TT-FA26", "EE")
            grid = []
            current = title
        elif current:
            grid.append((row_number, row))
    if current:
        yield from read_grid(grid, current, path.name, "TT-FA26", "EE")


def workbook_inputs(path):
    wb = load_workbook(path, data_only=True, read_only=True)
    sections = [
        {"section_code": r[4], "confirmed_count": r[5]}
        for r in wb["Sections"].iter_rows(min_row=8, min_col=2, max_col=8, values_only=True) if r[4]
    ]
    if not sections or any(type(s["confirmed_count"]) is not int or s["confirmed_count"] <= 0 for s in sections):
        raise ValueError("Every workbook section must have a positive integer in Estimated students.")
    if len({s["section_code"] for s in sections}) != len(sections):
        raise ValueError("Workbook contains duplicate section codes.")
    rooms = [
        {"room_id": r[0], "usable_seats": r[6], "working_stations": r[7]}
        for r in wb["Rooms and Labs"].iter_rows(min_row=8, min_col=2, max_col=9, values_only=True)
        if r[0] and (r[6] is not None or r[7] is not None)
    ]
    for room in rooms:
        if any(value is not None and (type(value) is not int or value <= 0)
               for value in (room["usable_seats"], room["working_stations"])):
            raise ValueError(f"Invalid capacity for {room['room_id']}")
    return sections, rooms


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("cs", "ee", "physics", "inputs", "output"):
        parser.add_argument("--" + key, required=True, type=Path)
    args = parser.parse_args()
    sections, rooms = workbook_inputs(args.inputs)
    physics = (meeting for meeting in pdf_meetings(args.physics, "PHY")
               if not meeting["section_code"].startswith("ELC-"))
    meetings = [*pdf_meetings(args.cs, "CS"), *ee_meetings(args.ee), *physics]
    if not all(any(m["department"] == dept for m in meetings) for dept in ("CS", "EE", "PHY")):
        raise ValueError("One or more timetable grids could not be read.")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps({"sections": sections, "rooms": rooms, "meetings": meetings},
                                     ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
