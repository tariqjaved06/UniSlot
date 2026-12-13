# Database

The repository includes ordered migrations in `migrations/`, smoke checks in `checks/`, normalized inputs in `data/`, import and export utilities in `scripts/`, and optional hosted setup in `supabase/`. Restore `snapshots/unislot.dump` to work with the saved drafts immediately. Run `build.sql` to build the schema and seed records from SQL.

## COMSATS timetable data

The supplied seed contains 87 historical sections and 749 historical offerings labeled Fall 2026. It contains 12 Spring 2027 ELC sections and 85 planned offerings. A fresh import starts with empty timetable slots. Historical offering rows describe course allocations and do not contain the published day, time, and room for each class.

## Connect to the project database

The project-local Windows instance lives in `%LOCALAPPDATA%\UniSlot\postgresql` (override with `UNISLOT_PG_HOME`). It runs on `127.0.0.1:55432` with database `unislot` and user `postgres`. Connect using the local credential file.

```powershell
$pg = "$env:LOCALAPPDATA\UniSlot\postgresql"
$env:PGPASSFILE = "$pg\pgpass.conf"
& "$pg\pgsql\bin\psql.exe" -h 127.0.0.1 -p 55432 -U postgres -d unislot
```

If the server is stopped, start it from the project directory with `.\scripts\restart-postgres.ps1 -StartOnly`.

## Build and verify

From the project directory, with PostgreSQL command-line tools on your path, run these commands against a new local database. If your server uses a custom port, pass the same `-h` and `-p` to each command.

```powershell
createdb -U postgres timetable
psql -X -U postgres -d timetable -f database/build.sql
psql -X -U postgres -d timetable -f database/checks/verify.sql
```

Build loads the supplied seed inside one transaction. Verify is a smoke test for a fresh import before applying a term-wide rollover. It exercises promotions with a rollback and reports weekly demand, unconfirmed instructors, unmapped labs, and teachers over the subject limit.

## Section promotion

Register the next academic term in `academic_terms`, then promote an active section by its previous-term ID. For example, the test uses this query for `BCS-2B`.

```sql
SELECT p.section_code
FROM sections s
CROSS JOIN LATERAL promote_section(s.section_pk, 'Spring 2027') p
WHERE s.term = 'Fall 2026' AND s.section_code = 'BCS-2B';
```

The term-wide operation is `SELECT roll_over_term('Fall 2026', 'Spring 2027');`. Use `rollover_preview` with the same terms to inspect the cohort outcomes. A continuing `BCS-2B` becomes `BCS-3B` in Spring 2027. Semester 8 cohorts are recorded in `cohort_graduations`. The operation keeps the source sections and can be run again. Register confirmed new intakes as semester 1 and load the new semester's allocations separately. The seed already includes Spring 2027 ELC's new intake and carryovers, including the planned `ELC-6A` and `ELC-7A` labels. The combined labels `BPH-7/8` and `BEE-7AB` require review before rollover.

## Inputs needed for the real timetable

- The confirmed Spring 2027 section list by program, semester, section letter, and expected headcount. Include new intakes and any splits or merges.
- The confirmed courses for each section. Include electives, lecture and lab hours, and every shared class with its participating sections.
- The assigned lecturer and lab instructor for each course component, plus unavailable periods. Resolve any placeholder instructor and any workload over the configured limit.
- Usable rooms with verified capacities, room type, lab equipment or course eligibility, and blocked periods or fixed bookings.

Start with the ELC plan and supply the equivalent data for the other programs when their Spring 2027 schedules are in scope. Enter shared-class membership with the same `merge_group` code on each participating offering. Its entries must agree on the course, lecture or lab component, teacher, and session duration and frequency.

The ELC seed has 130 weekly sessions consuming 163 grid slots across all 12 sections. Its placeholder assignments are Introduction to Entrepreneurship for `ELC-3A` and `ELC-3B`, plus Digital Image Processing lecture and lab for `ELC-7A`.

## Two-year planning data

After a fresh build and seed check, load the reviewed inputs for the Spring 2027 ELC workspace.

```powershell
Push-Location backend
& ..\.venv\Scripts\python.exe -m app.cli.import_plan
Pop-Location
psql -X -U postgres -d timetable -f database/checks/verify_horizon.sql
```

The import updates Spring 2027 student counts and lab stations and creates the continuing cohorts through Fall 2028. Future counts are carried as planning estimates. Add each future intake and its actual counts separately. The verification file checks the delivered baseline.

`source_timetable_meetings` stores recoverable meeting cells from the Fall 2026 CS, EE, BPH and BEL timetables. It keeps the intake label and the teaching term in separate columns. For example, the Fall 2024 intake has records for classes that met in Fall 2026. Source rooms are retained as printed. Room aliases link to campus inventory only when the alias identifies one room. Explicit class times and fallback row times are marked separately. Some cells have no recoverable time.

`v_planning_course_candidates` shows same-program, same-semester course references for cohorts awaiting allocations. Its rows support curriculum review and remain outside the solver's planned offerings until the allocations are confirmed. `v_term_schedule_readiness` shows coverage by term.

To rebuild the normalized input from the originals, install `database/requirements-source.txt` and run `python database/scripts/import_sources.py --help`. The extracted input file contains the user-approved headcounts, room capacity inputs, and historical timetable evidence.

## ELC instructor evidence

The generation preview reads enrollments, course components, room limits and availability. It keeps the user-confirmed Spring 2027 assignments for Nabila Nazir (MGT250 lecture) and Aadil Raza (EEE415 lecture and lab). For other assignments, it ranks a verified row in `teacher_course_qualifications` ahead of nominations and historical evidence for the same course and component. The preview marks unsupported assignments as vacancies.

`v_elc_preview_offerings` supplies existing allocations and read-only same-semester projections for the four selectable ELC terms. The generator returns placements to the browser. The source allocations and timetable tables serve separate purposes.
