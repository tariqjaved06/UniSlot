-- Draft-only final-semester choices. Each record cites the scheme applicable to the cohort.
CREATE TABLE IF NOT EXISTS proposed_final_electives (
    term TEXT NOT NULL REFERENCES academic_terms(term),
    program TEXT NOT NULL REFERENCES programs(program),
    course_id INT NOT NULL REFERENCES courses(course_id),
    intake TEXT NOT NULL,
    source_url TEXT NOT NULL,
    add_to_draft BOOLEAN NOT NULL,
    PRIMARY KEY (term, program, course_id)
);

INSERT INTO courses (course_code, title, owner_dept, credit_hours, theory_credits, lab_credits)
VALUES
    ('AIC329', 'Multi-Agent Systems', 'CS', 3, 3, 0),
    ('CYC312', 'Cyber Threat Intelligence', 'CS', 3, 3, 0),
    ('DSC403', 'Social Media Mining', 'CS', 3, 3, 0),
    ('CSE343', 'Agile Software Development', 'CS', 3, 3, 0),
    ('EEE483', 'Power System Operation and Control', 'EE', 3, 3, 0),
    ('CPE445', 'Internet of Things', 'EE', 3, 3, 0),
    ('PHY347', 'Signal Processing Applications', 'PHY', 3, 3, 0)
ON CONFLICT (course_code, title) DO NOTHING;

WITH intakes(term, intake, session_id) AS (
    VALUES ('Spring 2027', 'Fall 2023', 46), ('Fall 2027', 'Spring 2024', 47),
           ('Spring 2028', 'Fall 2024', 49), ('Fall 2028', 'Spring 2025', 50)
), choices(program, course_code, program_id, department_id, session_ids, add_to_draft) AS (
    VALUES
      ('BAI', 'AIC329', 217, 1, ARRAY[46,47,49,50], TRUE),
      ('BAI', 'AIC378', 217, 1, ARRAY[46,47,49,50], FALSE),
      ('BCS', 'CSC418', 62, 1, ARRAY[46,47,49,50], TRUE),
      ('BCT', 'CYC312', 216, 1, ARRAY[46,47,49,50], TRUE),
      ('BDS', 'DSC403', 218, 1, ARRAY[46,47,49,50], TRUE),
      ('BSE', 'CSE343', 149, 1, ARRAY[46,47,49,50], TRUE),
      ('BEE', 'EEE483', 38, 58, ARRAY[46,49], TRUE),
      ('EEE', 'CPE445', 68, 58, ARRAY[46,49], TRUE),
      ('BEL', 'EEE463', 16, 45, ARRAY[46], FALSE),
      ('BEL', 'PHY348', 16, 45, ARRAY[46], FALSE),
      ('BEL', 'PHY347', 16, 45, ARRAY[46], TRUE),
      ('BPH', 'PHY451', 17, 45, ARRAY[46,47,49,50], FALSE),
      ('BPH', 'PHY456', 17, 45, ARRAY[46,47,49,50], FALSE),
      ('BPH', 'PHY465', 17, 45, ARRAY[46,47,49,50], FALSE),
      ('BPH', 'PHY476', 17, 45, ARRAY[46,47,49,50], FALSE),
      ('ELC', 'PHY347', 243, 45, ARRAY[47,49,50], TRUE)
), catalog AS (
    SELECT DISTINCT ON (course_code) course_code, course_id
    FROM courses
    WHERE course_code IN (SELECT course_code FROM choices)
    ORDER BY course_code, course_id
)
INSERT INTO proposed_final_electives (term, program, course_id, intake, source_url, add_to_draft)
SELECT i.term, choice.program, course.course_id, i.intake,
       CASE WHEN choice.program = 'BEE' AND i.session_id = 46
            THEN 'https://lahore.comsats.edu.pk/ee/downloads/sos-bsee.pdf'
            ELSE format('https://cuonline.comsats.edu.pk/publicaccess/SearchSchemeofStudiesTentativePrintable.aspx?ProgramID=%s&SessionID=%s&DepartmentID=%s',
                        choice.program_id, i.session_id, choice.department_id)
       END,
       choice.add_to_draft
FROM choices choice
JOIN intakes i ON i.session_id = ANY(choice.session_ids)
JOIN catalog course USING (course_code)
JOIN programs USING (program)
JOIN academic_terms USING (term)
ON CONFLICT (term, program, course_id) DO UPDATE
SET intake = EXCLUDED.intake, source_url = EXCLUDED.source_url, add_to_draft = EXCLUDED.add_to_draft;

-- Related teaching supports a suggested instructor, subject to the same workload constraints.
WITH related(course_code, teaching_code) AS (
    VALUES ('AIC329', 'AIC372'), ('AIC329', 'CSC262'), ('AIC329', 'AIC456'),
           ('CYC312', 'CYC365'), ('CYC312', 'CYC307'), ('CYC312', 'CSC232'),
           ('DSC403', 'DSC306'), ('DSC403', 'DSC327'), ('DSC403', 'DSC354'),
           ('DSC403', 'DSC300'), ('DSC403', 'AIC365'), ('DSC403', 'DSC415'),
           ('CSE343', 'CSC291'), ('CSE343', 'CSE305'), ('CSE343', 'CSE325'),
           ('EEE483', 'EEE381'), ('EEE483', 'EEE486'), ('EEE483', 'EEE375'),
           ('CPE445', 'EEE342'), ('CPE445', 'CSC275'), ('CPE445', 'EEE446'),
           ('PHY347', 'EEE324'), ('PHY347', 'EEE223'), ('PHY347', 'PHY348')
)
INSERT INTO draft_instructor_candidates (teacher_id, course_id, component, evidence, source_url)
SELECT DISTINCT ON (t.teacher_id, target.course_id)
       t.teacher_id, target.course_id, 'Lecture',
       'Related teaching in the imported Fall 2026 timetable: ' || known.course_code || ' ' || known.title,
       'https://cuonline.comsats.edu.pk/publicaccess/'
FROM related
JOIN courses target ON target.course_code = related.course_code
JOIN courses known ON known.course_code = related.teaching_code
JOIN course_offerings history ON history.course_id = known.course_id AND history.term = 'Fall 2026'
JOIN teachers t ON t.teacher_id = history.teacher_id
WHERE history.component = 'Lecture' AND NOT t.is_placeholder
ORDER BY t.teacher_id, target.course_id, known.course_code
ON CONFLICT (teacher_id, course_id, component) DO NOTHING;

CREATE OR REPLACE VIEW v_schedule_inputs_with_evidence AS
WITH original AS (
    SELECT regular.*, NULL::TEXT AS curriculum_source FROM v_schedule_inputs regular
    UNION ALL
    SELECT -1000000000 - ROW_NUMBER() OVER (ORDER BY s.section_pk, e.course_id, e.component),
           s.term, s.section_pk, e.course_id, e.component, e.sessions_per_week, e.slots_per_session,
           NULL::INT, TRUE, NULL::TEXT, FALSE, TRUE,
           'Published scheme of studies', s.section_code, e.source_url
    FROM sections s JOIN draft_curriculum_courses e USING (program, semester)
    WHERE s.term IN ('Spring 2027', 'Fall 2027', 'Spring 2028', 'Fall 2028')
      AND NOT EXISTS (SELECT 1 FROM v_schedule_inputs o WHERE o.section_pk = s.section_pk)
), choices AS (
    SELECT s.section_pk, s.section_code, e.*
    FROM sections s JOIN proposed_final_electives e USING (term, program)
    WHERE s.semester = 8
)
SELECT o.offering_id, o.term, o.section_pk, o.course_id, o.component, o.sessions_per_week,
       o.slots_per_session, o.teacher_id, o.needs_room, o.merge_group, o.instructor_confirmed,
       o.projected OR e.intake IS NOT NULL AS projected, o.source_term, o.source_section_code,
       COALESCE(e.source_url, o.curriculum_source) AS curriculum_source,
       e.intake AS proposed_elective_intake
FROM original o
LEFT JOIN choices e USING (section_pk, course_id)
UNION ALL
SELECT -2000000000 - ROW_NUMBER() OVER (ORDER BY e.section_pk, e.course_id, component.name),
       e.term, e.section_pk, e.course_id, component.name, component.sessions, component.slots,
       NULL::INT, TRUE, NULL::TEXT, FALSE, TRUE, 'Proposed elective', e.section_code,
       e.source_url, e.intake
FROM choices e
JOIN courses c USING (course_id)
CROSS JOIN LATERAL (
    VALUES ('Lecture', (c.theory_credits * 2 + 2) / 3, 1),
           ('Lab', c.lab_credits, (SELECT value::INT FROM scheduling_policies WHERE policy_key = 'lab_slots'))
) AS component(name, sessions, slots)
WHERE e.add_to_draft AND component.sessions > 0
  AND NOT EXISTS (SELECT 1 FROM original o WHERE o.section_pk = e.section_pk AND o.course_id = e.course_id
                   AND o.component = component.name);
