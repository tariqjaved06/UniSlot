CREATE TABLE academic_terms (
    term TEXT PRIMARY KEY,
    academic_year INT NOT NULL CHECK (academic_year BETWEEN 1 AND 9999),
    season TEXT NOT NULL CHECK (season IN ('Spring', 'Fall')),
    UNIQUE (academic_year, season)
);

INSERT INTO academic_terms (term, academic_year, season) VALUES
    ('Fall 2026', 2026, 'Fall'), ('Spring 2027', 2027, 'Spring');

CREATE TABLE programs (
    program TEXT PRIMARY KEY,
    dept_code TEXT NOT NULL REFERENCES departments (dept_code),
    UNIQUE (program, dept_code)
);

INSERT INTO programs (program, dept_code)
SELECT DISTINCT program, dept_code FROM sections;

ALTER TABLE sections
    ADD CONSTRAINT sections_term_fk FOREIGN KEY (term) REFERENCES academic_terms (term),
    ADD CONSTRAINT sections_program_dept_fk FOREIGN KEY (program, dept_code) REFERENCES programs (program, dept_code),
    ADD CONSTRAINT sections_term_pk_key UNIQUE (term, section_pk),
    ADD CONSTRAINT sections_positive_semester CHECK (semester > 0),
    ADD COLUMN promoted_from_section_pk INT UNIQUE REFERENCES sections (section_pk);

ALTER TABLE course_offerings
    ADD CONSTRAINT offerings_section_term_fk
        FOREIGN KEY (term, section_pk) REFERENCES sections (term, section_pk),
    ADD CONSTRAINT offerings_term_section_key UNIQUE (term, section_pk, offering_id),
    ADD CONSTRAINT offerings_weekly_sessions_check CHECK (sessions_per_week >= 0),
    ADD CONSTRAINT offerings_session_slots_check CHECK (slots_per_session > 0);

-- The historical seed contains a repeated component. Keep it for source review.
CREATE UNIQUE INDEX ix_planned_offering_component ON course_offerings
    (term, section_pk, course_id, component) WHERE status = 'planned';

ALTER TABLE timetable_slots
    ADD CONSTRAINT timetable_offering_section_term_fk FOREIGN KEY (term, section_pk, offering_id)
        REFERENCES course_offerings (term, section_pk, offering_id),
    ADD CONSTRAINT timetable_positive_session CHECK (session_no > 0);

ALTER TABLE teacher_unavailability
    ADD COLUMN term TEXT NOT NULL REFERENCES academic_terms (term),
    DROP CONSTRAINT teacher_unavailability_pkey,
    ADD PRIMARY KEY (term, teacher_id, day, slot_no),
    ADD FOREIGN KEY (day, slot_no) REFERENCES timeslots (day, slot_no);

CREATE TABLE room_unavailability (
    term TEXT REFERENCES academic_terms (term),
    room_id TEXT REFERENCES rooms (room_id),
    day TEXT,
    slot_no INT,
    reason TEXT,
    PRIMARY KEY (term, room_id, day, slot_no),
    FOREIGN KEY (day, slot_no) REFERENCES timeslots (day, slot_no)
);

-- Group codes are scoped to a term. Each member keeps its own offering and section.
CREATE TABLE merge_groups (
    term TEXT REFERENCES academic_terms (term),
    group_code TEXT,
    notes TEXT,
    PRIMARY KEY (term, group_code)
);

ALTER TABLE course_offerings
    ADD COLUMN merge_group TEXT,
    ADD FOREIGN KEY (term, merge_group) REFERENCES merge_groups (term, group_code);

-- Link the continuing ELC sections in the supplied Spring 2027 plan.
-- Its two unlettered cohorts were explicitly relabeled 6A and 7A in the seed.
UPDATE sections AS next_section
SET promoted_from_section_pk = prior.section_pk
FROM sections AS prior
WHERE next_section.term = 'Spring 2027' AND prior.term = 'Fall 2026'
  AND next_section.program = 'ELC' AND prior.program = next_section.program
  AND next_section.semester = prior.semester + 1
  AND next_section.section_letter IS NOT DISTINCT FROM COALESCE(prior.section_letter, 'A');

CREATE FUNCTION promote_section(source_section_pk INT, target_term TEXT)
RETURNS sections
LANGUAGE plpgsql
AS $$
DECLARE
    source_section sections%ROWTYPE;
    promoted sections%ROWTYPE;
    is_next_term BOOLEAN;
    next_code TEXT;
BEGIN
    SELECT * INTO STRICT source_section FROM sections
    WHERE section_pk = source_section_pk FOR UPDATE;

    SELECT CASE old.season
        WHEN 'Spring' THEN upcoming.season = 'Fall' AND upcoming.academic_year = old.academic_year
        WHEN 'Fall' THEN upcoming.season = 'Spring' AND upcoming.academic_year = old.academic_year + 1
    END INTO is_next_term
    FROM academic_terms AS old CROSS JOIN academic_terms AS upcoming
    WHERE old.term = source_section.term AND upcoming.term = target_term;

    IF is_next_term IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION '% is not the next registered term after %', target_term, source_section.term;
    END IF;

    SELECT * INTO promoted FROM sections WHERE promoted_from_section_pk = source_section_pk;
    IF FOUND THEN
        IF promoted.term <> target_term THEN
            RAISE EXCEPTION 'Section % is already linked to a promotion in %', source_section_pk, promoted.term;
        END IF;
        RETURN promoted;
    END IF;

    IF source_section.section_code <> format('%s-%s%s', source_section.program,
        source_section.semester, COALESCE(source_section.section_letter, '')) THEN
        RAISE EXCEPTION 'Section % requires manual review before promotion', source_section.section_code;
    END IF;

    next_code := format('%s-%s%s', source_section.program, source_section.semester + 1,
        COALESCE(source_section.section_letter, ''));

    INSERT INTO sections AS s (term, section_code, dept_code, program, semester, section_letter,
        size_est, size_source, promoted_from_section_pk)
    VALUES (target_term, next_code, source_section.dept_code, source_section.program,
        source_section.semester + 1, source_section.section_letter, source_section.size_est,
        CASE WHEN source_section.size_est IS NOT NULL THEN 'Prior term estimate; verify for target term' END,
        source_section_pk)
    ON CONFLICT (term, section_code) DO NOTHING
    RETURNING s.* INTO promoted;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Section % already exists in %. Verify its cohort before linking it.', next_code, target_term;
    END IF;

    RETURN promoted;
END;
$$;

CREATE VIEW v_term_teacher_subject_load AS
SELECT o.term, o.teacher_id, t.full_name, COUNT(DISTINCT o.course_id) AS distinct_subjects,
       COUNT(DISTINCT o.course_id) > p.value::INT AS over_limit
FROM course_offerings o
JOIN teachers t ON t.teacher_id = o.teacher_id
JOIN scheduling_policies p ON p.policy_key = 'max_subjects_per_teacher'
WHERE o.needs_room AND o.sessions_per_week > 0
GROUP BY o.term, o.teacher_id, t.full_name, p.value;

CREATE VIEW v_term_section_demand AS
SELECT s.term, s.dept_code, s.program, s.section_code,
       COUNT(o.offering_id) AS offerings,
       COALESCE(SUM(o.sessions_per_week) FILTER (WHERE o.needs_room), 0) AS weekly_sessions,
       COALESCE(SUM(o.sessions_per_week * o.slots_per_session) FILTER (WHERE o.needs_room), 0) AS weekly_slots,
       COUNT(*) FILTER (WHERE o.needs_room AND o.sessions_per_week > 0
           AND (o.teacher_id IS NULL OR t.is_placeholder)) AS unconfirmed_teacher_offerings,
       COUNT(*) FILTER (WHERE o.needs_room AND o.sessions_per_week > 0 AND o.component = 'Lab'
           AND NOT EXISTS (SELECT 1 FROM course_lab_rooms r WHERE r.course_id = o.course_id))
           AS lab_offerings_without_room_mapping
FROM sections s
LEFT JOIN course_offerings o ON o.section_pk = s.section_pk
LEFT JOIN teachers t ON t.teacher_id = o.teacher_id
GROUP BY s.section_pk;
