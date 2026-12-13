-- Cohort-specific EEE placements are draft references to the matching intake scheme.
-- CUOnline lists degree requirements. Semester sequencing here is a planning inference.
CREATE TABLE IF NOT EXISTS draft_section_curriculum_courses (
    term TEXT NOT NULL REFERENCES academic_terms(term),
    section_code TEXT NOT NULL,
    course_id INT NOT NULL REFERENCES courses(course_id),
    component TEXT NOT NULL CHECK (component IN ('Lecture', 'Lab')),
    sessions_per_week INT NOT NULL CHECK (sessions_per_week > 0),
    slots_per_session INT NOT NULL CHECK (slots_per_session > 0),
    source_url TEXT NOT NULL,
    PRIMARY KEY (term, section_code, course_id, component)
);

INSERT INTO courses (course_code, title, owner_dept, credit_hours, theory_credits, lab_credits)
VALUES
    ('EEE338', 'Power Electronics', 'EE', 4, 3, 1),
    ('EEE374', 'Electrical Measurements and Instrumentation', 'EE', 4, 3, 1),
    ('EEE434', 'VLSI Design', 'EE', 4, 3, 1)
ON CONFLICT (course_code, title) DO NOTHING;

WITH plans(term, section_code, intake_session, course_codes) AS (
    VALUES
      ('Spring 2027', 'EEE-2', 53, ARRAY['CSC103','EEE222','EEE241','MTH104','MTH105']),
      ('Spring 2027', 'EEE-4', 51, ARRAY['EEE223','EEE232','EEE261','EEE374','HUM208']),
      ('Spring 2027', 'EEE-6', 49, ARRAY['EEE325','EEE338','EEE371','EEE434','MTH375']),
      ('Spring 2027', 'EEE-8', 46, ARRAY['EGG499','MGT250','MGT462']),
      ('Spring 2028', 'EEE-4', 53, ARRAY['CSC211','EEE223','EEE232','EEE261','HUM208']),
      ('Spring 2028', 'EEE-6', 51, ARRAY['EEE325','EEE338','EEE371','EEE375','HUM120']),
      ('Spring 2028', 'EEE-8', 49, ARRAY['EGG499','MGT250','MGT462'])
), catalog AS (
    SELECT DISTINCT ON (course_code) course_code, course_id, theory_credits, lab_credits
    FROM courses
    WHERE course_code <> 'MTH104' OR title = 'Calculus and Analytic Geometry'
    ORDER BY course_code, course_id
)
INSERT INTO draft_section_curriculum_courses
    (term, section_code, course_id, component, sessions_per_week, slots_per_session, source_url)
SELECT p.term, p.section_code, c.course_id, component.name, component.sessions, component.slots,
       format('https://cuonline.comsats.edu.pk/publicaccess/SearchSchemeofStudiesTentativePrintable.aspx?ProgramID=68&SessionID=%s&DepartmentID=58',
              p.intake_session)
FROM plans p
JOIN academic_terms t ON t.term = p.term
JOIN catalog c ON c.course_code = ANY(p.course_codes)
CROSS JOIN LATERAL (
    VALUES ('Lecture', CEIL(c.theory_credits / 1.5)::INT, 1),
           -- Fall 2026 EEE lists CSC211 as 3(3,0). Other programs retain their practical.
           ('Lab', CASE WHEN c.lab_credits > 0 AND NOT (p.intake_session = 53 AND c.course_code = 'CSC211')
                        THEN 1 ELSE 0 END,
                   (SELECT value::INT FROM scheduling_policies WHERE policy_key = 'lab_slots'))
) AS component(name, sessions, slots)
WHERE component.sessions > 0
ON CONFLICT (term, section_code, course_id, component) DO UPDATE
SET sessions_per_week = EXCLUDED.sessions_per_week, slots_per_session = EXCLUDED.slots_per_session,
    source_url = EXCLUDED.source_url;

WITH labs(course_code, room_id, basis) AS (
    VALUES
      ('EEE338','AB1-POWER-LAB-G15','Provisional: power lab. Confirm isolated power electronics trainers, meters, and bench availability.'),
      ('EEE338','AB1-ELEC-LAB-1','Provisional: electronics teaching lab. Confirm suitable low-voltage power electronics kits and supervised benches.'),
      ('EEE374','AB1-CONTROL-LAB','Provisional: controls teaching lab. Confirm calibration, test equipment, and instrumentation kits.'),
      ('EEE374','AB1-ELEC-LAB-2','Provisional: electronics teaching lab. Confirm meters, sensors, calibration and bench availability.'),
      ('EEE434','AB1-EE-CL-01','Provisional: engineering computing lab. Confirm working VLSI design software and seats.')
)
INSERT INTO course_lab_rooms (course_id, room_id, basis)
SELECT c.course_id, r.room_id, l.basis
FROM labs l JOIN courses c USING (course_code) JOIN rooms r USING (room_id)
ON CONFLICT (course_id, room_id) DO NOTHING;

WITH related(course_code, teaching_code) AS (
    VALUES ('EEE338','EEE231'), ('EEE338','EEE232'), ('EEE338','EEE381'), ('EEE338','EEE121'),
           ('EEE374','EEE121'), ('EEE374','EEE232'), ('EEE374','EEE325'),
           ('EEE434','EEE241'), ('EEE434','EEE342'), ('EEE434','EEE344')
)
INSERT INTO draft_instructor_candidates (teacher_id, course_id, component, evidence, source_url)
SELECT DISTINCT ON (t.teacher_id, target.course_id, history.component)
       t.teacher_id, target.course_id, history.component,
       'Related teaching in the imported Fall 2026 timetable: ' || known.course_code || ' ' || known.title,
       'https://ww2.comsats.edu.pk/ee/bseee.aspx'
FROM related
JOIN courses target ON target.course_code = related.course_code
JOIN courses known ON known.course_code = related.teaching_code
JOIN course_offerings history ON history.course_id = known.course_id AND history.term = 'Fall 2026'
JOIN teachers t ON t.teacher_id = history.teacher_id
WHERE history.component IN ('Lecture', 'Lab') AND NOT t.is_placeholder
ORDER BY t.teacher_id, target.course_id, history.component, known.course_code
ON CONFLICT (teacher_id, course_id, component) DO NOTHING;

INSERT INTO teachers (full_name, title, qualification, qualification_source, home_dept)
VALUES ('Khurram Shehzad', 'Dr.', 'PhD in Electrical Engineering, Capital University of Science and Technology (2021)',
        'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=831', 'EE')
ON CONFLICT (full_name) DO NOTHING;

WITH education(sort_order, degree, institution, completion_year, specialization) AS (
    VALUES
      (1, 'PhD', 'Capital University of Science and Technology, Islamabad', 2021, 'Electrical Engineering'),
      (2, 'MS', 'University of Engineering and Technology, Taxila', 2012, 'Computer Engineering'),
      (3, 'BE', 'COMSATS Institute of Information Technology, Islamabad', 2009, 'Telecommunication Engineering')
)
INSERT INTO teacher_education (teacher_id, sort_order, degree, institution, completion_year, specialization, source_url)
SELECT t.teacher_id, e.sort_order, e.degree, e.institution, e.completion_year, e.specialization,
       'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=831'
FROM teachers t CROSS JOIN education e
WHERE t.full_name = 'Khurram Shehzad'
ON CONFLICT (teacher_id, sort_order) DO NOTHING;

WITH verified_history(course_code, teacher, component, evidence, source_url) AS (
    VALUES
      ('EEE223', 'Bilal Tariq Malik', 'Lecture', 'COMSATS Islamabad faculty profile documents teaching EEE223.',
       'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=1744'),
      ('EEE223', 'Bilal Tariq Malik', 'Lab', 'The Islamabad EEE timetable lists this instructor for Signals and Systems lab.',
       'https://www.scribd.com/doc/256600183/EE-Time-Table-Spring-15'),
      ('EEE223', 'Shahzad Mustafa', 'Lab', 'The Fall 2025 Islamabad timetable lists this instructor for Signals and Systems lab.',
       'https://www.scribd.com/document/930427222/11-Physics-Time-Table-Fall-2025n-ELC-BPH-BEL'),
      ('EEE223', 'Ali Khaqan', 'Lecture', 'COMSATS Islamabad faculty profile documents teaching EEE223.',
       'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=306'),
      ('EEE223', 'Khurram Shehzad', 'Lecture', 'COMSATS Islamabad faculty profile documents teaching EEE223.',
       'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=831'),
      ('EEE374', 'Waheed ur Rehman', 'Lecture', 'The Spring 2023 Islamabad timetable lists this instructor for EEE374.',
       'https://www.studocu.com/row/document/comsats-university-islamabad/signals-and-systems/time-table-ece-sp2023/50205549'),
      ('EEE374', 'Waheed ur Rehman', 'Lab', 'The Spring 2023 Islamabad timetable lists this lab instructor for EEE374.',
       'https://www.studocu.com/row/document/comsats-university-islamabad/signals-and-systems/time-table-ece-sp2023/50205549')
)
INSERT INTO draft_instructor_candidates (teacher_id, course_id, component, evidence, source_url)
SELECT t.teacher_id, c.course_id, h.component, h.evidence, h.source_url
FROM verified_history h
JOIN teachers t ON t.full_name = h.teacher AND NOT t.is_placeholder
JOIN courses c USING (course_code)
ON CONFLICT (teacher_id, course_id, component) DO UPDATE
SET evidence = EXCLUDED.evidence, source_url = EXCLUDED.source_url;

-- Fall 2026 records show classroom use for sections with a 45-person planning estimate.
INSERT INTO rooms (room_id, building_code, wing, floor_label, room_type, capacity, capacity_status, verified, aliases)
VALUES
    ('AB2-110', 'AB2', 'classroom wing', 'First', 'lecture', 45, 'historical section estimate', FALSE, ARRAY['110 (AB-2)']),
    ('AB2-111', 'AB2', 'classroom wing', 'First', 'lecture', 45, 'historical section estimate', FALSE, ARRAY['111 (AB-2)'])
ON CONFLICT (room_id) DO NOTHING;

INSERT INTO room_review_evidence (room_id, equipment_scope, capacity_evidence, equipment_evidence, confirmation_needed, source_urls)
SELECT room_id, 'unconfirmed',
       '45 is the planning headcount for sections using this classroom in the imported Fall 2026 timetable.',
       'The published Fall 2025 timetable corroborates classroom use. An equipment inventory was unavailable.',
       'Confirm usable seats, AV equipment, and Saturday room access.',
       ARRAY['https://www.scribd.com/document/916594444/4-Computer-Science-Time-Table-Fall-2025-BCS-BSE-BAI-BDS-BCT']
FROM rooms WHERE room_id IN ('AB2-110', 'AB2-111')
ON CONFLICT (room_id) DO NOTHING;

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
    UNION ALL
    SELECT -3000000000 - ROW_NUMBER() OVER (ORDER BY s.section_pk, e.course_id, e.component),
           s.term, s.section_pk, e.course_id, e.component, e.sessions_per_week, e.slots_per_session,
           NULL::INT, TRUE, NULL::TEXT, FALSE, TRUE,
           'Published scheme of studies', s.section_code, e.source_url
    FROM sections s JOIN draft_section_curriculum_courses e USING (term, section_code)
    WHERE s.program = 'EEE'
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
