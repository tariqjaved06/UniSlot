CREATE TABLE IF NOT EXISTS draft_curriculum_courses (
    program TEXT NOT NULL REFERENCES programs(program),
    semester INT NOT NULL CHECK (semester BETWEEN 1 AND 8),
    course_id INT NOT NULL REFERENCES courses(course_id),
    component TEXT NOT NULL CHECK (component IN ('Lecture', 'Lab')),
    sessions_per_week INT NOT NULL CHECK (sessions_per_week > 0),
    slots_per_session INT NOT NULL CHECK (slots_per_session > 0),
    source_url TEXT NOT NULL,
    PRIMARY KEY (program, semester, course_id, component)
);

CREATE TABLE IF NOT EXISTS draft_instructor_candidates (
    teacher_id INT NOT NULL REFERENCES teachers(teacher_id),
    course_id INT NOT NULL REFERENCES courses(course_id),
    component TEXT NOT NULL CHECK (component IN ('Lecture', 'Lab')),
    evidence TEXT NOT NULL,
    source_url TEXT NOT NULL,
    PRIMARY KEY (teacher_id, course_id, component)
);

CREATE OR REPLACE VIEW v_schedule_inputs_with_evidence AS
SELECT original.*, NULL::TEXT AS curriculum_source FROM v_schedule_inputs original
UNION ALL
SELECT -1000000000 - ROW_NUMBER() OVER (ORDER BY s.section_pk, e.course_id, e.component),
       s.term, s.section_pk, e.course_id, e.component, e.sessions_per_week, e.slots_per_session,
       NULL::INT, TRUE, NULL::TEXT, FALSE, TRUE,
       'Published scheme of studies', s.section_code, e.source_url
FROM sections s JOIN draft_curriculum_courses e USING (program, semester)
WHERE s.term IN ('Spring 2027', 'Fall 2027', 'Spring 2028', 'Fall 2028')
  AND NOT EXISTS (SELECT 1 FROM v_schedule_inputs o WHERE o.section_pk = s.section_pk);
