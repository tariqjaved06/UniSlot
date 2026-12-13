# UniSlot

UniSlot is a university timetable planner built for COMSATS University Islamabad. It uses course offerings, student sections, faculty assignments, and room availability to generate weekly drafts for Computer Science, Electrical Engineering, and Physics, including Electronics and Computing.

## Features

- Generate draft timetables with room capacity, lab eligibility, instructor workload, and availability constraints.
- View the week by student section, instructor, or room and export the filtered schedule to CSV.
- Review elective slots, faculty teaching history, future assignments, and courses that still need coverage.
- Explore the included historical timetable and four saved planning drafts from Spring 2027 through Fall 2028.

## Project layout

| Folder | Contents |
| --- | --- |
| [backend](backend) | FastAPI service, constraint solver, faculty evidence, and Python tests |
| [frontend](frontend) | React and Vite application |
| [database](database) | PostgreSQL schema, migrations, seed inputs, and a restorable demo snapshot |
| [docs](docs) | Timetable, classroom, and curriculum audits |
| [scripts](scripts) | Windows helpers for starting and stopping the app |

## Run locally

You need Python 3.11 or later, Node.js 22.12 or later, and PostgreSQL 17. Start PostgreSQL and run the commands below from the repository root. Use a database name that does not already exist.

### 1. Restore the demo database

~~~powershell
createdb -h 127.0.0.1 -U postgres unislot
pg_restore --no-owner --no-privileges --exit-on-error -h 127.0.0.1 -U postgres -d unislot database/snapshots/unislot.dump
~~~

The snapshot contains the application data and saved drafts. The original planning and faculty workbooks are optional inputs for maintainers. Their raw worksheet contents are omitted from the demo export. For a schema build, migration workflow, and workbook import details, see the [database guide](database/README.md).

### 2. Build the frontend

~~~powershell
npm --prefix frontend ci
npm --prefix frontend run build
~~~

### 3. Start the API and web app

~~~powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
$env:TIMETABLE_DATABASE_URL = 'postgresql+psycopg://postgres@127.0.0.1:5432/unislot'
.\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
~~~

On macOS or Linux, use `.venv/bin/python` and set the connection string with `export TIMETABLE_DATABASE_URL=...`. Change the user, port, or database in the URL to match your installation. Use a local PostgreSQL passfile or a private environment variable for credentials. See [the environment example](.env.example).

Open [UniSlot](http://127.0.0.1:8000/) or the [interactive API documentation](http://127.0.0.1:8000/docs).

For frontend development, run `npm --prefix frontend run dev` in another terminal. Vite proxies requests to the backend on port 8000 by default.

## How scheduling works

The [backend](backend/app/scheduling) builds a constraint problem from course allocations, instructor evidence, available slots, and suitable rooms. The draft solver places sessions while checking for overlapping sections, instructors, and rooms. Its generation report lists unplaced sessions and coverage warnings. Saved placements are stored by teaching term and department scope.

The scheduling audit records the difference between the current 90-minute grid and the two-hour requirement for a course with one weekly lecture. See the [weekly class duration audit](docs/reports/weekly-class-duration-audit.md) for affected sections, including ELC lab-frequency findings.

## Verify changes

~~~powershell
.\.venv\Scripts\python.exe -m pip install -r backend/requirements-dev.txt
Push-Location backend
& ..\.venv\Scripts\python.exe -m pytest -q
Pop-Location
npm --prefix frontend run build
~~~

The Python unit and API tests can run without PostgreSQL. The [database smoke checks](database/checks) cover loaded schema and planning data.

## Documentation

- [Database setup, migrations, and source imports](database/README.md)
- [Semesters 6–8 course and room review](docs/reports/semester-6-8-course-and-room-review.md)
- [Weekly class duration audit](docs/reports/weekly-class-duration-audit.md)
- [Optional Supabase setup](database/supabase/README.md)
