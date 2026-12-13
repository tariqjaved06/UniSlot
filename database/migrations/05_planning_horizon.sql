ALTER TABLE sections ADD COLUMN confirmed_count INT CHECK (confirmed_count > 0);
ALTER TABLE rooms ADD COLUMN working_stations INT CHECK (working_stations > 0);
ALTER TABLE timetable_slots
    ADD COLUMN lab_group INT NOT NULL DEFAULT 1 CHECK (lab_group > 0),
    ADD COLUMN lab_groups INT NOT NULL DEFAULT 1 CHECK (lab_groups >= lab_group);

CREATE TABLE source_timetable_meetings (
    source_file TEXT NOT NULL,
    source_location TEXT NOT NULL,
    teaching_term TEXT NOT NULL REFERENCES academic_terms (term),
    dept_code TEXT NOT NULL REFERENCES departments (dept_code),
    cohort_intake_label TEXT NOT NULL,
    section_code TEXT NOT NULL,
    course_code TEXT NOT NULL,
    course_title TEXT,
    day TEXT NOT NULL CHECK (day IN ('Mon','Tue','Wed','Thu','Fri','Sat','Sun')),
    start_time TIME,
    end_time TIME,
    timing_source TEXT,
    room_label TEXT,
    room_id TEXT REFERENCES rooms (room_id),
    note TEXT,
    PRIMARY KEY (source_file, source_location),
    CHECK (start_time IS NULL OR end_time IS NULL OR start_time < end_time)
);

CREATE VIEW v_planning_course_candidates AS
WITH candidate_sections AS (
    SELECT target.section_pk AS target_section_pk, target.term AS target_term,
           target.section_code AS target_section_code, origin.section_pk AS source_section_pk,
           origin.term AS source_term, origin.section_code AS source_section_code,
           dense_rank() OVER (PARTITION BY target.section_pk ORDER BY
               (target.section_letter IS NOT DISTINCT FROM origin.section_letter) DESC,
               source_term.academic_year DESC, (source_term.season = 'Fall') DESC) AS choice
    FROM sections target
    JOIN sections origin ON target.program = origin.program AND target.semester = origin.semester
    JOIN academic_terms source_term ON origin.term = source_term.term
    WHERE target.term IN ('Spring 2027','Fall 2027','Spring 2028','Fall 2028')
      AND origin.term IN ('Fall 2026','Spring 2027')
      AND origin.section_code NOT LIKE '%/%' AND COALESCE(length(origin.section_letter), 0) <= 1
      AND EXISTS (SELECT 1 FROM course_offerings o WHERE o.section_pk = origin.section_pk)
      AND NOT EXISTS (SELECT 1 FROM course_offerings o WHERE o.section_pk = target.section_pk AND o.status = 'planned')
)
SELECT DISTINCT c.target_section_pk, c.target_term, c.target_section_code, c.source_term, c.source_section_code,
       o.course_id, o.component, o.sessions_per_week, o.slots_per_session, o.teacher_id,
       o.needs_room, o.instructor_status
FROM candidate_sections c JOIN course_offerings o ON o.section_pk = c.source_section_pk
WHERE c.choice = 1;

CREATE VIEW v_term_schedule_readiness AS
SELECT terms.term, COUNT(s.section_pk) AS cohorts,
       COUNT(s.section_pk) FILTER (WHERE s.confirmed_count IS NOT NULL) AS confirmed_counts,
       COUNT(s.section_pk) FILTER (WHERE planned.has_plan) AS cohorts_with_allocations,
       COUNT(s.section_pk) FILTER (WHERE NOT planned.has_plan AND candidates.has_candidates) AS cohorts_with_draft_references,
       COUNT(s.section_pk) FILTER (WHERE NOT planned.has_plan AND NOT candidates.has_candidates) AS cohorts_without_course_reference
FROM academic_terms terms LEFT JOIN sections s USING (term)
CROSS JOIN LATERAL (SELECT EXISTS (SELECT 1 FROM course_offerings o
    WHERE o.section_pk = s.section_pk AND o.status = 'planned') AS has_plan) planned
CROSS JOIN LATERAL (SELECT EXISTS (SELECT 1 FROM v_planning_course_candidates c
    WHERE c.target_section_pk = s.section_pk) AS has_candidates) candidates
GROUP BY terms.term;
