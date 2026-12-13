-- CUI Registrar notification CUI-Reg/Notif-719/25/734, effective Fall 2023.
-- Enter named required courses only. The department must supply elective selections.
WITH evidence(semester, course_code, title, owner, theory, practical) AS (
    VALUES
      (2, 'HUM112', 'Islamic Studies / Ethics', 'HUM', 2, 0),
      (2, 'MTH105', 'Multivariable Calculus', 'MATH', 3, 0),
      (2, 'CSC103', 'Programming Fundamentals', 'CS', 3, 1),
      (2, 'EEE222', 'Electric Circuits Analysis II', 'EE', 3, 1),
      (2, 'EEE241', 'Digital Logic Design', 'EE', 3, 1),
      (4, 'HUM208', 'Civics and Community Engagement', 'HUM', 2, 0),
      (4, 'EEE223', 'Signal and Systems', 'EE', 3, 1),
      (4, 'EEE261', 'Electromagnetic Theory', 'EE', 3, 0),
      (4, 'EEE371', 'Electric Machines', 'EE', 3, 1),
      (4, 'CSC211', 'Data Structures', 'CS', 3, 1),
      (6, 'HUM120', 'Expository Writing', 'HUM', 3, 0),
      (6, 'MTH375', 'Numerical Computations', 'MATH', 2, 1),
      (6, 'EEE324', 'Digital Signal Processing', 'EE', 3, 1),
      (6, 'EEE375', 'Power Distribution and Utilization', 'EE', 3, 1),
      (8, 'MEE102', 'Engineering Mechanics and Thermodynamics', 'OTHER', 3, 0),
      (8, 'MGT250', 'Introduction to Entrepreneurship', 'MGT', 2, 0),
      (8, 'MGT462', 'Project Planning and Management', 'MGT', 3, 0),
      (8, 'EGG499', 'Final Year Project (Part II)', 'EE', 0, 3)
), inserted AS (
    INSERT INTO courses(course_code, title, owner_dept, theory_credits, lab_credits)
    SELECT course_code, title, owner, theory, practical FROM evidence
    ON CONFLICT (course_code, title) DO NOTHING
    RETURNING course_id, course_code, title
), catalog AS (
    SELECT course_id, course_code, title FROM courses
    UNION ALL SELECT course_id, course_code, title FROM inserted
)
INSERT INTO draft_curriculum_courses(program, semester, course_id, component, sessions_per_week, slots_per_session, source_url)
SELECT 'BEE', e.semester, c.course_id, component.name, component.sessions, component.slots,
       'https://lahore.comsats.edu.pk/ee/downloads/sos-bsee.pdf'
FROM evidence e JOIN catalog c USING (course_code, title)
CROSS JOIN LATERAL (VALUES ('Lecture', CEIL(e.theory / 1.5)::INT, 1),
                          ('Lab', CASE WHEN e.practical > 0 THEN 1 ELSE 0 END, 2)) component(name, sessions, slots)
WHERE component.sessions > 0
ON CONFLICT (program, semester, course_id, component) DO NOTHING;

INSERT INTO teachers(full_name, designation, designation_source, home_dept)
VALUES
  ('Motiya Zamaan', 'Foundational Chinese Language trainer', 'https://ww2.comsats.edu.pk/lifeskills/Trainers', 'HUM'),
  ('Muhammad Arslan', 'Foundational Chinese Language trainer', 'https://ww2.comsats.edu.pk/lifeskills/Trainers', 'HUM')
ON CONFLICT (full_name) DO NOTHING;

INSERT INTO draft_instructor_candidates(teacher_id, course_id, component, evidence, source_url)
SELECT t.teacher_id, c.course_id, 'Lecture', evidence.basis, evidence.source_url
FROM (VALUES
    ('Motiya Zamaan', 'HUM434', 'COMSATS Islamabad lists this person as an introductory Chinese trainer; confirm course appointment and availability.', 'https://ww2.comsats.edu.pk/lifeskills/Trainers'),
    ('Muhammad Arslan', 'HUM434', 'COMSATS Islamabad lists this person as an introductory Chinese trainer; confirm course appointment and availability.', 'https://ww2.comsats.edu.pk/lifeskills/Trainers'),
    ('Zahoor Shah', 'MTH092', 'The project faculty workbook links Fall 2026 Pre-Calculus II teaching and Mathematics faculty evidence.', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=26049'),
    ('Nabila Nazir', 'MGT250', 'The project has a user-confirmed Spring 2027 ELC assignment for this course; later sections require approval.', 'https://ww2.comsats.edu.pk/ms/Files/Faculty-profiles-handbook_Nov-4-2022.pdf#page=70')
) evidence(name, code, basis, source_url)
JOIN teachers t ON t.full_name = evidence.name
JOIN courses c ON c.course_code = evidence.code
WHERE evidence.code <> 'HUM434' OR EXISTS (
    SELECT 1 FROM teachers existing
    WHERE existing.teacher_id = t.teacher_id
      AND existing.designation = 'Foundational Chinese Language trainer'
      AND existing.designation_source = evidence.source_url
)
ON CONFLICT (teacher_id, course_id, component) DO NOTHING;


-- CUOnline records the two project titles under the same code. Local ELC allocations place
-- Part I in semester 7, so carry the published Part II to semester 8 as a reviewable draft.
INSERT INTO courses(course_code, title, owner_dept, theory_credits, lab_credits)
VALUES ('PHY498', 'Capstone Project II', 'PHY', 0, 3)
ON CONFLICT (course_code, title) DO NOTHING;

INSERT INTO draft_curriculum_courses(program, semester, course_id, component, sessions_per_week, slots_per_session, source_url)
SELECT 'ELC', 8, course_id, 'Lab', 1, 2,
       'https://cuonline.comsats.edu.pk/publicaccess/SearchSchemeofStudiesTentativePrintable.aspx?DepartmentID=45&ProgramID=243&SessionID=47'
FROM courses WHERE course_code = 'PHY498' AND title = 'Capstone Project II'
ON CONFLICT (program, semester, course_id, component) DO NOTHING;

UPDATE teachers
SET home_dept = 'MATH', designation = COALESCE(designation, 'Assistant Professor'),
    designation_source = COALESCE(designation_source, 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=26049')
WHERE full_name = 'Zahoor Shah' AND home_dept IS NULL;

-- Related subjects explicitly evidenced by historical allocations. These rows are suggestions.
WITH links(source_code, target_code, evidence) AS (
    VALUES
      ('EEE121', 'EEE222', 'Recorded Electric Circuits Analysis I teaching. The BSEE curriculum lists it as the prerequisite for Analysis II. Review the assignment.'),
      ('PHY324', 'EEE261', 'Recorded teaching of Electromagnetic Theory in Physics. Review suitability for the corresponding Engineering course.'),
      ('ECO484', 'MGT462', 'Recorded teaching of Project Planning and Monitoring. Review suitability for Project Planning and Management.')
)
INSERT INTO draft_instructor_candidates(teacher_id, course_id, component, evidence, source_url)
SELECT DISTINCT o.teacher_id, target.course_id, o.component, links.evidence,
       'https://lahore.comsats.edu.pk/ee/downloads/sos-bsee.pdf'
FROM links
JOIN courses prior ON prior.course_code = links.source_code
JOIN courses target ON target.course_code = links.target_code
JOIN course_offerings o ON o.course_id = prior.course_id AND o.status = 'history' AND o.needs_room
JOIN teachers t ON t.teacher_id = o.teacher_id AND NOT t.is_placeholder
WHERE o.component = 'Lecture' OR (links.target_code = 'EEE222' AND o.component = 'Lab')
ON CONFLICT (teacher_id, course_id, component) DO NOTHING;
