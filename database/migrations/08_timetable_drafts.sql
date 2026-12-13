CREATE TABLE IF NOT EXISTS timetable_drafts (
    term TEXT NOT NULL REFERENCES academic_terms(term),
    departments TEXT[] NOT NULL CHECK (cardinality(departments) > 0),
    generated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    payload JSONB NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
    PRIMARY KEY (term, departments)
);

CREATE OR REPLACE VIEW v_schedule_inputs AS
WITH reference_section AS (
    SELECT DISTINCT ON (target_section_pk) target_section_pk, source_term, source_section_code
    FROM v_planning_course_candidates
    ORDER BY target_section_pk, source_term, source_section_code
), reference_offerings AS (
    SELECT DISTINCT ON (r.target_section_pk, o.course_id, o.component)
        r.target_section_pk, r.source_term, r.source_section_code, o.course_id, o.component,
        o.sessions_per_week, o.slots_per_session, o.teacher_id, o.needs_room
    FROM reference_section r
    JOIN sections s ON (s.term, s.section_code) = (r.source_term, r.source_section_code)
    JOIN course_offerings o ON o.section_pk = s.section_pk
    WHERE (r.source_term = 'Fall 2026' AND o.status = 'history')
       OR (r.source_term <> 'Fall 2026' AND o.status = 'planned')
    ORDER BY r.target_section_pk, o.course_id, o.component, o.offering_id
)
SELECT o.offering_id::BIGINT AS offering_id, o.term, o.section_pk, o.course_id, o.component,
       o.sessions_per_week, o.slots_per_session, o.teacher_id, o.needs_room, o.merge_group,
       o.instructor_confirmed, FALSE AS projected, o.term AS source_term, s.section_code AS source_section_code
FROM course_offerings o JOIN sections s USING (section_pk)
WHERE o.status = 'planned'
UNION ALL
SELECT -ROW_NUMBER() OVER (ORDER BY s.section_pk, r.course_id, r.component),
       s.term, s.section_pk, r.course_id, r.component, r.sessions_per_week, r.slots_per_session,
       r.teacher_id, r.needs_room, NULL::TEXT, FALSE, TRUE, r.source_term, r.source_section_code
FROM reference_offerings r JOIN sections s ON s.section_pk = r.target_section_pk;
