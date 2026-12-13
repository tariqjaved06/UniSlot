"""FastAPI entry point: JSON API under /api and the built React app at /."""

import json
import os
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError, OperationalError, ProgrammingError

from .core.config import DATABASE_DIR, FRONTEND_DIST
from .core.database import engine, rows
from .services.faculty import faculty_profiles
from .core.models import ScheduleError
from .scheduling.planner import DEPARTMENTS, HISTORICAL_TERM, create_draft
from .scheduling.planner import read_timetable as load_timetable

app = FastAPI(
    title="UniSlot API",
    description="Constraint-based timetable generation for COMSATS University Islamabad.",
    version="1.0.0",
)


# Timetable payloads run to several hundred kilobytes for a full term; compress anything sizeable.
app.add_middleware(GZipMiddleware, minimum_size=1024)

# Only needed when the React app is served from another origin (VITE_API_BASE). Comma-separated list.
if origins := [origin.strip() for origin in os.getenv("UNISLOT_CORS_ORIGINS", "").split(",") if origin.strip()]:
    app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST"], allow_headers=["Content-Type"])


@app.exception_handler(OperationalError)
async def database_unavailable(request, error):
    return JSONResponse(status_code=503, content={"detail": "The timetable database is temporarily unavailable. Try again shortly."})


@app.exception_handler(ProgrammingError)
async def schema_missing(request, error):
    # 42P01 undefined table, 42883 undefined function, 42703 undefined column: the schema is behind the code.
    if getattr(error.orig, "sqlstate", None) in {"42P01", "42883", "42703"}:
        return JSONResponse(status_code=503, content={
            "detail": "The timetable database needs setup. Run database/build.sql (see the README) and try again.",
        })
    raise error


@app.exception_handler(RequestValidationError)
async def readable_validation_error(request, error):
    # The interface shows `detail` as one sentence, so flatten FastAPI's list of problems.
    problems = []
    for item in error.errors():
        field = ".".join(str(part) for part in item.get("loc", ())[1:]) or "request"
        problems.append(f"{field}: {item.get('msg', 'invalid value')}")
    return JSONResponse(status_code=422, content={"detail": "Check the request. " + "; ".join(problems) + "."})


@app.get("/api/health")
def health():
    with engine.connect() as connection:
        ready = connection.scalar(text("""
            SELECT to_regclass('public.v_elc_preview_offerings') IS NOT NULL
               AND to_regclass('public.v_term_schedule_readiness') IS NOT NULL
               AND to_regclass('public.timetable_drafts') IS NOT NULL
               AND to_regclass('public.v_schedule_inputs_with_evidence') IS NOT NULL
        """))
    if not ready:
        raise HTTPException(status_code=503, detail="The database is reachable. The timetable schema still needs setup.")
    return {"status": "ready"}


class TermPair(BaseModel):
    previous: str
    upcoming: str


class GenerateRequest(BaseModel):
    departments: list[Literal["CS", "EE", "PHY"]] = Field(default_factory=lambda: list(DEPARTMENTS), min_length=1, max_length=3)


class NewTerm(BaseModel):
    season: Literal["Spring", "Fall"]
    year: int = Field(ge=1, le=9999)


@app.get("/api/terms")
def terms():
    with engine.connect() as connection:
        available = rows(connection, """
            SELECT t.term, t.academic_year, t.season, d.generated_at, r.cohorts_with_allocations,
                   (t.term <> :historical AND EXISTS (SELECT 1 FROM sections s WHERE s.term = t.term)) AS preview_enabled
            FROM academic_terms t
            LEFT JOIN LATERAL (
                SELECT MAX(generated_at) AS generated_at FROM timetable_drafts WHERE term = t.term
            ) d ON TRUE
            LEFT JOIN v_term_schedule_readiness r USING (term)
            ORDER BY t.academic_year, CASE t.season WHEN 'Spring' THEN 0 ELSE 1 END
        """, historical=HISTORICAL_TERM)
    return [dict(row, historical=row["term"] == HISTORICAL_TERM) for row in available]


@app.post("/api/terms")
def create_term(request: NewTerm):
    term = f"{request.season} {request.year}"
    with engine.begin() as connection:
        connection.execute(text("""
            INSERT INTO academic_terms (term, academic_year, season) VALUES (:term, :year, :season)
            ON CONFLICT (term) DO NOTHING
        """), {"term": term, "year": request.year, "season": request.season})
    return {"term": term}


@app.get("/api/timetable")
def read_timetable(
    term: str = Query(min_length=1),
    departments: Annotated[list[Literal["CS", "EE", "PHY"]] | None, Query()] = None,
):
    scope = tuple(sorted(set(departments))) if departments else None
    with engine.connect() as connection:
        timetable = load_timetable(connection, term, scope)
    if timetable is None:
        raise HTTPException(status_code=404, detail="That teaching term has not been registered.")
    return timetable


@app.post("/api/generate")
def generate_timetable(term: str = Query(min_length=1), request: GenerateRequest | None = None):
    try:
        return create_draft(term, tuple(request.departments) if request else DEPARTMENTS)
    except ScheduleError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error


@app.get("/api/rollover")
def preview_rollover(previous: str, upcoming: str):
    with engine.connect() as connection:
        valid = connection.execute(text("SELECT is_next_academic_term(:previous, :upcoming)"), {
            "previous": previous, "upcoming": upcoming,
        }).scalar_one()
        if not valid:
            raise HTTPException(status_code=422, detail="Choose consecutive registered terms.")
        return rows(connection, """
            SELECT * FROM rollover_preview(:previous, :upcoming)
        """, previous=previous, upcoming=upcoming)


@app.post("/api/rollover")
def apply_rollover(request: TermPair):
    try:
        with engine.begin() as connection:
            connection.execute(text("SELECT roll_over_term(:previous, :upcoming)"), request.model_dump())
    except DBAPIError as error:
        if getattr(error.orig, "sqlstate", None) == "P0001":
            raise HTTPException(status_code=409, detail=error.orig.diag.message_primary) from error
        raise
    return preview_rollover(request.previous, request.upcoming)


@app.get("/api/faculty")
def faculty():
    with engine.connect() as connection:
        return faculty_profiles(connection)


@app.get("/api/faculty/{teacher_id}")
def faculty_detail(teacher_id: int):
    with engine.connect() as connection:
        matches = faculty_profiles(connection, teacher_id)
    if not matches:
        raise HTTPException(status_code=404, detail="No faculty record matches that ID.")
    return matches[0]


@app.get("/api/rooms")
def room_inventory():
    with engine.connect() as connection:
        return rows(connection, """
            SELECT room_id, building_code, room_type, capacity, verified, lab_kind, working_stations FROM rooms
            ORDER BY building_code, room_type, room_id
        """)


@app.get("/api/planning")
def planning_horizon():
    with engine.connect() as connection:
        return rows(connection, """
            SELECT r.* FROM v_term_schedule_readiness r JOIN academic_terms t USING (term)
            WHERE t.academic_year BETWEEN 2027 AND 2028
            ORDER BY t.academic_year, t.season = 'Fall'
        """)


@app.get("/api/planning/programs")
def program_readiness(term: str = Query(min_length=1)):
    with engine.connect() as connection:
        if not connection.scalar(text("SELECT EXISTS (SELECT 1 FROM academic_terms WHERE term = :term)"), {"term": term}):
            raise HTTPException(status_code=404, detail="That term has not been registered.")
        return rows(connection, """
            WITH coverage AS (
                SELECT s.program, s.confirmed_count,
                       EXISTS (SELECT 1 FROM course_offerings o
                               WHERE o.section_pk = s.section_pk AND o.status = 'planned') AS planned,
                       EXISTS (SELECT 1 FROM v_schedule_inputs_with_evidence p
                               WHERE p.section_pk = s.section_pk AND p.projected) AS draft
                FROM sections s WHERE s.term = :term
            )
            SELECT p.dept_code, p.program,
                   COUNT(c.program) AS cohorts,
                   COUNT(c.confirmed_count) AS confirmed_counts,
                   COUNT(*) FILTER (WHERE c.planned) AS cohorts_with_allocations,
                   COUNT(*) FILTER (WHERE NOT c.planned AND c.draft) AS cohorts_with_draft_references,
                   COUNT(*) FILTER (WHERE c.program IS NOT NULL AND NOT c.planned AND NOT c.draft)
                       AS cohorts_without_course_reference
            FROM programs p LEFT JOIN coverage c USING (program)
            GROUP BY p.dept_code, p.program ORDER BY p.dept_code, p.program
        """, term=term)


@app.get("/api/schemes-of-studies")
def schemes_of_studies():
    """Return the primary CUOnline scheme and any intake-specific references per program."""
    return json.loads((DATABASE_DIR / "data" / "schemes_of_studies.json").read_text(encoding="utf-8"))


@app.get("/api/course-references")
def course_references(term: str, section: str):
    with engine.connect() as connection:
        return rows(connection, """
            SELECT p.target_section_code, p.source_term, p.source_section_code, c.course_code, c.title,
                   p.component, p.sessions_per_week, t.full_name AS historical_instructor
            FROM v_planning_course_candidates p JOIN courses c USING (course_id)
            LEFT JOIN teachers t USING (teacher_id)
            WHERE p.target_term = :term AND p.target_section_code = :section
            UNION ALL
            SELECT s.section_code, o.source_term, o.source_section_code, c.course_code, c.title,
                   o.component, o.sessions_per_week, NULL::TEXT
            FROM v_schedule_inputs_with_evidence o JOIN sections s USING (section_pk)
            JOIN courses c USING (course_id)
            WHERE s.term = :term AND s.section_code = :section AND o.curriculum_source IS NOT NULL
            ORDER BY 3, 4, 6
        """, term=term, section=section)


@app.get("/api/source-timetable")
def source_timetable(intake: str = "Fall 2024"):
    with engine.connect() as connection:
        return rows(connection, """
            SELECT dept_code, teaching_term, cohort_intake_label, section_code, course_code,
                   course_title, day, start_time, end_time, timing_source, room_label, room_id,
                   source_file, source_location
            FROM source_timetable_meetings WHERE cohort_intake_label = :intake
            ORDER BY dept_code, section_code, day, start_time, source_location
        """, intake=intake)


@app.api_route("/api/{path:path}", methods=["GET", "POST"], include_in_schema=False)
def unknown_api_route(path: str):
    # Keeps mistyped API calls as JSON 404s instead of falling through to the React app below.
    raise HTTPException(status_code=404, detail="No API endpoint matches that address.")


# ---- React app -----------------------------------------------------------------------------
dist = FRONTEND_DIST


class ImmutableAssets(StaticFiles):
    """Vite fingerprints every file under /assets, so browsers may cache them for a year."""

    async def get_response(self, path, scope):
        response = await super().get_response(path, scope)
        if response.status_code == 200:
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return response


if (dist / "assets").is_dir():
    app.mount("/assets", ImmutableAssets(directory=dist / "assets"), name="assets")


@app.get("/{path:path}", include_in_schema=False)
def react_app(path: str, request: Request):
    """Serve files copied from frontend/public, and index.html for every client-side route."""
    if not (dist / "index.html").is_file():
        raise HTTPException(status_code=503, detail="Build the React interface (npm run build in frontend) before starting FastAPI.")
    if path:
        candidate = (dist / path).resolve()
        if candidate.is_relative_to(dist.resolve()) and candidate.is_file():
            return FileResponse(candidate)
        if "." in path.rsplit("/", 1)[-1]:
            raise HTTPException(status_code=404, detail="File not found.")
    response = FileResponse(dist / "index.html")
    response.headers["Cache-Control"] = "no-cache"
    return response
