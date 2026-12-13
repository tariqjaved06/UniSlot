-- Semester Wise Breakout BE&C_HYBRIDSPLIT_270724, pages 2–3 of the supplied PDF.
-- Semester 8 has three major electives, Digital Design, and Capstone Project II.
-- The draft choices have documented instructors for each required component.
ALTER TABLE draft_curriculum_courses
    ADD COLUMN IF NOT EXISTS needs_room BOOLEAN NOT NULL DEFAULT TRUE;

WITH requirements(semester, code, title, component, meetings, slots, needs_room) AS (
    VALUES
      (6, 'PHY398', 'Internship', 'Lab', 1, 2, FALSE),
      (7, 'PHY498', 'Capstone Project-I', 'Lab', 1, 2, TRUE),
      (8, 'PHY498', 'Capstone Project II', 'Lab', 1, 2, TRUE),
      (8, 'PHY344', 'Digital Design', 'Lecture', 2, 1, TRUE),
      (8, 'PHY344', 'Digital Design', 'Lab', 1, 2, TRUE),
      (8, 'CSC336', 'Web Technologies', 'Lecture', 2, 1, TRUE),
      (8, 'CSC336', 'Web Technologies', 'Lab', 1, 2, TRUE),
      (8, 'PHY346', 'Data Communication Networks', 'Lecture', 2, 1, TRUE),
      (8, 'PHY348', 'Control System Design', 'Lecture', 2, 1, TRUE)
)
INSERT INTO draft_curriculum_courses
    (program, semester, course_id, component, sessions_per_week, slots_per_session, source_url, needs_room)
SELECT 'ELC', r.semester, c.course_id, r.component, r.meetings, r.slots,
       'https://cuonline.comsats.edu.pk/publicaccess/SearchSchemeofStudiesTentativePrintable.aspx?DepartmentID=45&ProgramID=243&SessionID=47',
       r.needs_room
FROM requirements r JOIN courses c ON (c.course_code, c.title) = (r.code, r.title)
ON CONFLICT (program, semester, course_id, component) DO UPDATE
SET sessions_per_week = EXCLUDED.sessions_per_week, slots_per_session = EXCLUDED.slots_per_session,
    source_url = EXCLUDED.source_url, needs_room = EXCLUDED.needs_room;

UPDATE proposed_final_electives e SET add_to_draft = FALSE
FROM courses c WHERE e.course_id = c.course_id AND e.program = 'ELC' AND c.course_code = 'PHY347';

INSERT INTO course_lab_rooms (course_id, room_id, basis)
SELECT c.course_id, r.room_id, 'Provisional: imported Fall 2026 Digital Design lab meets in PHY-MP-VLSI-LAB.'
FROM courses c CROSS JOIN rooms r
WHERE (c.course_code, c.title) = ('PHY344', 'Digital Design') AND r.room_id = 'PHY-MP-VLSI-LAB'
ON CONFLICT (course_id, room_id) DO NOTHING;

-- Both stages use electronics-project workspaces and the same supervision pool.
INSERT INTO course_lab_rooms (course_id, room_id, basis)
SELECT part_one.course_id, r.room_id, r.basis
FROM course_lab_rooms r JOIN courses part_two ON part_two.course_id = r.course_id
CROSS JOIN courses part_one
WHERE (part_two.course_code, part_two.title) = ('PHY498', 'Capstone Project II')
  AND (part_one.course_code, part_one.title) = ('PHY498', 'Capstone Project-I')
ON CONFLICT (course_id, room_id) DO NOTHING;

INSERT INTO draft_instructor_candidates (teacher_id, course_id, component, evidence, source_url)
SELECT d.teacher_id, part_one.course_id, d.component, d.evidence, d.source_url
FROM draft_instructor_candidates d JOIN courses part_two USING (course_id)
CROSS JOIN courses part_one
WHERE (part_two.course_code, part_two.title) = ('PHY498', 'Capstone Project II')
  AND (part_one.course_code, part_one.title) = ('PHY498', 'Capstone Project-I')
ON CONFLICT (teacher_id, course_id, component) DO NOTHING;

CREATE OR REPLACE VIEW v_schedule_inputs_with_evidence AS
WITH original AS (
    SELECT regular.*, NULL::TEXT AS curriculum_source FROM v_schedule_inputs regular
    UNION ALL
    SELECT -1000000000 - ROW_NUMBER() OVER (ORDER BY s.section_pk, e.course_id, e.component),
           s.term, s.section_pk, e.course_id, e.component, e.sessions_per_week, e.slots_per_session,
           NULL::INT, e.needs_room, NULL::TEXT, FALSE, TRUE,
           'Published scheme of studies', s.section_code, e.source_url
    FROM sections s JOIN draft_curriculum_courses e USING (program, semester)
    WHERE s.term <> 'Fall 2026'
      AND (s.program = 'ELC' OR s.term IN ('Spring 2027', 'Fall 2027', 'Spring 2028', 'Fall 2028'))
      AND NOT EXISTS (
          SELECT 1 FROM v_schedule_inputs o WHERE o.section_pk = s.section_pk
            AND (s.program <> 'ELC' OR (o.course_id, o.component) = (e.course_id, e.component))
      )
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
