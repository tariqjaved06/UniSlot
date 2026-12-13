# Supabase setup

Use a fresh project. Run `bootstrap.sql` once in the Supabase SQL Editor or against the direct or session pooler connection with PostgreSQL's `psql` client.

```powershell
psql -X -v ON_ERROR_STOP=1 -f database/supabase/bootstrap.sql
psql -X -v ON_ERROR_STOP=1 -f database/supabase/verify.sql
```

For `psql`, set `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, and `PGSSLMODE` from the project's **Connect** panel. Prefer a private PostgreSQL password file or an interactive password prompt. Use the [Supabase psql connection instructions](https://supabase.com/docs/guides/database/psql) for certificate verification.

For the FastAPI server, supply the full database connection string through the private `TIMETABLE_DATABASE_URL` environment variable. Use a direct connection or the **Session pooler** and configure SSL. Keep the connection string on the backend. The bootstrap restricts access through the public API roles.

The bootstrap restores the scheduler's schema, reviewed planning data, and saved drafts. `workbook.faculty_course_matches` links structured faculty evidence to teachers, courses, and programs. `workbook.import_rows` retains the references those matches need, with empty worksheet payloads in this demo export.

To regenerate the bootstrap, restore the demo snapshot or point `TIMETABLE_DATABASE_URL` at a prepared local UniSlot database containing the public schema and structured faculty evidence. Export both schemas and wrap the result with the exporter.

```powershell
pg_dump --schema=public --schema=workbook --inserts --rows-per-insert=50 --no-owner --no-privileges --file=local-dump.sql
python database/scripts/export_supabase.py local-dump.sql
```
