"""Wrap a plain pg_dump in an atomic, fresh-project Supabase bootstrap."""

import argparse
import re
from pathlib import Path


GUARD = """BEGIN;
DO $check$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind IN ('r','p','v','m','S','f')
          AND NOT EXISTS (SELECT 1 FROM pg_depend d
                          WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype = 'e')
    ) OR EXISTS (
        SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND NOT EXISTS (SELECT 1 FROM pg_depend d
                          WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e')
    ) OR EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'workbook') THEN
        RAISE EXCEPTION 'Use a fresh Supabase project. This bootstrap never replaces existing tables.';
    END IF;
END
$check$;
"""

ACCESS = """
-- The application uses server-side PostgreSQL connections. Keep browser API roles private.
REVOKE ALL ON SCHEMA workbook FROM PUBLIC;
DO $access$
DECLARE
    rel record;
    routine record;
    role_name text;
BEGIN
    FOR rel IN
        SELECT n.nspname, c.relname, c.relkind
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname IN ('public','workbook') AND c.relkind IN ('r','p','v','m','S')
          AND NOT EXISTS (SELECT 1 FROM pg_depend d
                          WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype = 'e')
    LOOP
        IF rel.relkind IN ('r','p') THEN
            EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', rel.nspname, rel.relname);
        END IF;
        FOR role_name IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated')
        LOOP
            EXECUTE format('REVOKE ALL ON %s %I.%I FROM %I',
                CASE WHEN rel.relkind = 'S' THEN 'SEQUENCE' ELSE 'TABLE' END,
                rel.nspname, rel.relname, role_name);
        END LOOP;
        EXECUTE format('REVOKE ALL ON %s %I.%I FROM PUBLIC',
            CASE WHEN rel.relkind = 'S' THEN 'SEQUENCE' ELSE 'TABLE' END, rel.nspname, rel.relname);
    END LOOP;

    FOR routine IN
        SELECT n.nspname, p.proname, p.oid
        FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.prokind = 'f'
          AND NOT EXISTS (SELECT 1 FROM pg_depend d
                          WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e')
    LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION %I.%I(%s) FROM PUBLIC',
            routine.nspname, routine.proname, pg_get_function_identity_arguments(routine.oid));
        FOR role_name IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated')
        LOOP
            EXECUTE format('REVOKE ALL ON FUNCTION %I.%I(%s) FROM %I',
                routine.nspname, routine.proname, pg_get_function_identity_arguments(routine.oid), role_name);
        END LOOP;
    END LOOP;
END
$access$;
COMMIT;
"""


def export(dump: Path, output: Path):
    source = dump.read_text(encoding="utf-8")
    if "CREATE TABLE public.courses (" not in source or "INSERT INTO workbook.faculty_course_matches" not in source:
        raise ValueError("Dump must contain the project schema and imported faculty workbook data.")
    # These pg_dump lines are unnecessary in the SQL Editor or on a fresh Supabase project.
    skip = re.compile(r"^(?:\\(?:un)?restrict\b|SET transaction_timeout\b|CREATE SCHEMA public;|COMMENT ON SCHEMA public )")
    body = "\n".join(line for line in source.splitlines() if not skip.match(line))
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(GUARD + body + "\n" + ACCESS, encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dump", type=Path)
    parser.add_argument("output", type=Path, nargs="?", default=Path("database/supabase/bootstrap.sql"))
    args = parser.parse_args()
    export(args.dump, args.output)
