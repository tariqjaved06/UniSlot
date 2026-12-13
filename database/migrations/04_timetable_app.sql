CREATE TABLE cohort_graduations (
    section_pk INT PRIMARY KEY,
    completed_term TEXT NOT NULL,
    recorded_for_term TEXT NOT NULL REFERENCES academic_terms (term),
    FOREIGN KEY (completed_term, section_pk) REFERENCES sections (term, section_pk)
);

CREATE OR REPLACE FUNCTION check_promotion_source() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM sections
               WHERE section_pk = NEW.promoted_from_section_pk AND semester >= 8) THEN
        RAISE EXCEPTION 'Final-semester sections graduate at rollover';
    END IF;
    IF EXISTS (SELECT 1 FROM sections
               WHERE section_pk = NEW.promoted_from_section_pk AND length(section_letter) > 1) THEN
        RAISE EXCEPTION 'Combined section labels need review before promotion';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER sections_promotion_source
BEFORE INSERT OR UPDATE OF promoted_from_section_pk ON sections
FOR EACH ROW WHEN (NEW.promoted_from_section_pk IS NOT NULL)
EXECUTE FUNCTION check_promotion_source();

CREATE OR REPLACE FUNCTION is_next_academic_term(previous_term TEXT, next_term TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
    SELECT EXISTS (
        SELECT 1 FROM academic_terms p CROSS JOIN academic_terms n
        WHERE p.term = previous_term AND n.term = next_term AND
              ((p.season = 'Spring' AND n.season = 'Fall' AND n.academic_year = p.academic_year)
                OR (p.season = 'Fall' AND n.season = 'Spring' AND n.academic_year = p.academic_year + 1))
    );
$$;

CREATE OR REPLACE FUNCTION rollover_preview(previous_term TEXT, next_term TEXT)
RETURNS TABLE (section_pk INT, program TEXT, section_code TEXT, next_code TEXT, action TEXT)
LANGUAGE sql STABLE AS $$
    WITH cohorts AS (
        SELECT prior.*, format('%s-%s%s', prior.program, prior.semester + 1,
            COALESCE(prior.section_letter, '')) AS proposed_code
        FROM sections prior WHERE prior.term = previous_term AND is_next_academic_term(previous_term, next_term)
    )
    SELECT prior.section_pk, prior.program, prior.section_code,
           CASE WHEN promoted.section_pk IS NOT NULL THEN promoted.section_code
                WHEN prior.semester < 8 THEN prior.proposed_code END,
           CASE
               WHEN graduated.section_pk IS NOT NULL THEN 'graduated'
               WHEN promoted.section_pk IS NOT NULL THEN 'promoted'
               WHEN prior.section_code <> format('%s-%s%s', prior.program, prior.semester,
                   COALESCE(prior.section_letter, '')) OR prior.semester > 8
                   OR length(prior.section_letter) > 1 THEN 'review'
               WHEN prior.semester = 8 THEN 'graduate'
               WHEN EXISTS (SELECT 1 FROM sections s
                            WHERE s.term = next_term AND s.section_code = prior.proposed_code) THEN 'review'
               ELSE 'promote'
           END
    FROM cohorts prior
    LEFT JOIN sections promoted ON promoted.promoted_from_section_pk = prior.section_pk AND promoted.term = next_term
    LEFT JOIN cohort_graduations graduated ON graduated.section_pk = prior.section_pk AND graduated.recorded_for_term = next_term
    ORDER BY prior.program, prior.semester, prior.section_letter;
$$;

CREATE OR REPLACE FUNCTION roll_over_term(previous_term TEXT, next_term TEXT) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
    cohort RECORD;
BEGIN
    IF NOT is_next_academic_term(previous_term, next_term) THEN
        RAISE EXCEPTION 'Choose consecutive registered terms';
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext('timetable'), hashtext(next_term));
    FOR cohort IN SELECT * FROM rollover_preview(previous_term, next_term) LOOP
        CASE cohort.action
            WHEN 'promote' THEN PERFORM promote_section(cohort.section_pk, next_term);
            WHEN 'graduate' THEN
                INSERT INTO cohort_graduations VALUES (cohort.section_pk, previous_term, next_term)
                ON CONFLICT (section_pk) DO NOTHING;
            ELSE NULL;
        END CASE;
    END LOOP;
END;
$$;

ALTER TABLE timetable_slots ADD UNIQUE (term, offering_id, session_no, day, slot_no);

CREATE TABLE timetable_attendance (
    term TEXT NOT NULL,
    offering_id INT NOT NULL,
    session_no INT NOT NULL,
    day TEXT NOT NULL,
    slot_no INT NOT NULL,
    section_pk INT NOT NULL,
    PRIMARY KEY (term, section_pk, day, slot_no),
    FOREIGN KEY (term, section_pk) REFERENCES sections (term, section_pk),
    FOREIGN KEY (term, offering_id, session_no, day, slot_no)
        REFERENCES timetable_slots (term, offering_id, session_no, day, slot_no)
        ON DELETE CASCADE
);

INSERT INTO timetable_attendance
SELECT term, offering_id, session_no, day, slot_no, section_pk FROM timetable_slots;

CREATE FUNCTION reserve_timetable_attendance() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO timetable_attendance (term, offering_id, session_no, day, slot_no, section_pk)
    SELECT DISTINCT NEW.term, NEW.offering_id, NEW.session_no, NEW.day, NEW.slot_no, member.section_pk
    FROM course_offerings base
    JOIN course_offerings member ON member.term = base.term AND
        (member.offering_id = base.offering_id OR
         (member.status = 'planned' AND member.needs_room AND member.sessions_per_week > 0
           AND member.merge_group = base.merge_group))
    WHERE base.offering_id = NEW.offering_id;
    RETURN NEW;
END;
$$;

CREATE TRIGGER timetable_reserve_attendance
AFTER INSERT ON timetable_slots
FOR EACH ROW EXECUTE FUNCTION reserve_timetable_attendance();

CREATE TABLE timetable_generation (
    term TEXT PRIMARY KEY REFERENCES academic_terms (term),
    generated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    session_count INT NOT NULL CHECK (session_count > 0),
    search_stats JSONB NOT NULL,
    warnings JSONB NOT NULL
);
