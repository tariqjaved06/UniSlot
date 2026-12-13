\set ON_ERROR_STOP on

DO $$
BEGIN
    IF (SELECT COUNT(*) FROM sections WHERE term = 'Spring 2027' AND confirmed_count IS NOT NULL) <> 80
       OR (SELECT COUNT(*) FROM rooms WHERE working_stations IS NOT NULL) <> 36
       OR (SELECT COUNT(*) FROM source_timetable_meetings) <> 797
       OR (SELECT COUNT(DISTINCT dept_code) FROM source_timetable_meetings
           WHERE cohort_intake_label = 'Fall 2024' AND teaching_term = 'Fall 2026') <> 3
       OR (SELECT COUNT(*) FROM v_elc_preview_offerings WHERE instructor_confirmed) <> 4
       OR (SELECT COUNT(*) FROM academic_terms WHERE academic_year BETWEEN 2027 AND 2028) <> 4 THEN
        RAISE EXCEPTION 'The baseline planning import is incomplete';
    END IF;

    IF EXISTS (SELECT 1 FROM source_timetable_meetings WHERE teaching_term = 'Fall 2026'
               AND dept_code = 'PHY' AND section_code LIKE 'ELC-%')
       OR EXISTS (SELECT 1 FROM timetable_slots ts JOIN sections s USING (section_pk)
                  WHERE ts.term = 'Spring 2027' AND s.program = 'ELC'
       ) THEN
        RAISE EXCEPTION 'The baseline should contain ELC inputs and an empty timetable workspace';
    END IF;
END;
$$;

SELECT r.* FROM v_term_schedule_readiness r JOIN academic_terms t USING (term)
WHERE t.academic_year BETWEEN 2027 AND 2028 ORDER BY t.academic_year, t.season = 'Fall';

SELECT dept_code, COUNT(*) AS fall_2024_intake_meetings
FROM source_timetable_meetings WHERE cohort_intake_label = 'Fall 2024'
GROUP BY dept_code ORDER BY dept_code;
