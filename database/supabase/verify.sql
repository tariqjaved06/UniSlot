DO $verify$
BEGIN
    IF (SELECT count(*) FROM workbook.faculty_course_matches) <> 1003
        OR (SELECT count(*) FROM workbook.import_rows) <> 1802 THEN
        RAISE EXCEPTION 'The Excel import is incomplete.';
    END IF;
    IF (SELECT count(*) FROM workbook.faculty_course_matches WHERE left(match_basis, 12) = 'Math faculty') <> 156
        OR EXISTS (SELECT 1 FROM workbook.faculty_course_matches m JOIN public.courses c USING (course_id)
                   WHERE c.owner_dept = 'MATH' AND m.faculty_home_department IS DISTINCT FROM 'Mathematics') THEN
        RAISE EXCEPTION 'The Mathematics faculty evidence is incomplete.';
    END IF;
    IF (SELECT dept_code FROM public.programs WHERE program = 'ELC') IS DISTINCT FROM 'PHY'
        OR (SELECT count(*) FROM public.sections WHERE term = 'Spring 2027' AND confirmed_count IS NOT NULL) <> 80
        OR (SELECT count(*) FROM public.course_offerings WHERE instructor_confirmed) <> 4
        OR EXISTS (SELECT 1 FROM public.timetable_slots) THEN
        RAISE EXCEPTION 'The timetable baseline differs from the verified inputs.';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
               WHERE n.nspname IN ('public','workbook') AND c.relkind IN ('r','p') AND NOT c.relrowsecurity
                 AND NOT EXISTS (SELECT 1 FROM pg_depend d
                                 WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype = 'e')) THEN
        RAISE EXCEPTION 'A timetable table lacks row-level security.';
    END IF;
END
$verify$;

SELECT workbook_name, worksheet, count(*) AS rows
FROM workbook.import_rows
GROUP BY workbook_name, worksheet
ORDER BY workbook_name, worksheet;

SELECT * FROM public.v_term_schedule_readiness ORDER BY term;
