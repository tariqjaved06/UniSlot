ALTER TABLE course_offerings ADD COLUMN instructor_confirmed BOOLEAN NOT NULL DEFAULT FALSE;

INSERT INTO teachers (full_name, title, notes)
VALUES ('Nabila Nazir', 'Ms.', 'Spring 2027 ELC Entrepreneurship assignment confirmed by the user')
ON CONFLICT (full_name) DO NOTHING;

UPDATE course_offerings o
SET teacher_id = t.teacher_id, instructor_raw = t.full_name,
    instructor_status = 'assigned', instructor_confirmed = TRUE
FROM sections s, courses c, teachers t
WHERE o.section_pk = s.section_pk AND o.course_id = c.course_id
  AND o.term = 'Spring 2027' AND o.status = 'planned' AND s.program = 'ELC'
  AND (
       (c.course_code = 'MGT250' AND s.section_code IN ('ELC-3A', 'ELC-3B')
        AND o.component = 'Lecture' AND t.full_name = 'Nabila Nazir')
    OR (c.course_code = 'EEE415' AND s.section_code = 'ELC-7A'
        AND o.component IN ('Lecture', 'Lab') AND t.full_name = 'Aadil Raza')
  );

CREATE VIEW v_elc_preview_offerings AS
WITH chosen_reference AS (
    SELECT DISTINCT ON (p.target_section_pk) p.target_section_pk, p.source_term, p.source_section_code
    FROM v_planning_course_candidates p JOIN sections target ON target.section_pk = p.target_section_pk
    WHERE target.program = 'ELC' AND p.target_term IN ('Fall 2027', 'Spring 2028', 'Fall 2028')
    ORDER BY p.target_section_pk, p.source_section_code
), reference_offerings AS (
    SELECT DISTINCT ON (r.target_section_pk, o.course_id, o.component)
           r.target_section_pk, o.course_id, o.component, o.sessions_per_week, o.slots_per_session,
           o.teacher_id, o.needs_room, r.source_term, r.source_section_code
    FROM chosen_reference r
    JOIN sections origin ON (origin.term, origin.section_code) = (r.source_term, r.source_section_code)
    JOIN course_offerings o ON o.section_pk = origin.section_pk
    WHERE (r.source_term = 'Spring 2027' AND o.status = 'planned')
       OR (r.source_term = 'Fall 2026' AND o.status = 'history')
    ORDER BY r.target_section_pk, o.course_id, o.component, o.offering_id
)
SELECT o.offering_id::BIGINT AS offering_id, o.term, o.section_pk, o.course_id, o.component,
       o.sessions_per_week, o.slots_per_session, o.teacher_id, o.needs_room, o.merge_group,
       o.instructor_confirmed, FALSE AS projected, o.term AS source_term, s.section_code AS source_section_code
FROM course_offerings o JOIN sections s USING (section_pk)
WHERE s.program = 'ELC' AND o.status = 'planned' AND o.term IN ('Spring 2027', 'Fall 2027', 'Spring 2028', 'Fall 2028')
UNION ALL
SELECT -ROW_NUMBER() OVER (ORDER BY s.section_pk, r.course_id, r.component),
       s.term, s.section_pk, r.course_id, r.component, r.sessions_per_week, r.slots_per_session,
       r.teacher_id, r.needs_room, NULL::TEXT, FALSE, TRUE, r.source_term, r.source_section_code
FROM reference_offerings r JOIN sections s ON s.section_pk = r.target_section_pk;
