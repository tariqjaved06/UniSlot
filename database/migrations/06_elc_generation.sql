CREATE TABLE teacher_course_qualifications (
    teacher_id INT NOT NULL REFERENCES teachers (teacher_id),
    course_id INT NOT NULL REFERENCES courses (course_id),
    component TEXT NOT NULL CHECK (component IN ('Lecture', 'Lab')),
    evidence TEXT NOT NULL CHECK (btrim(evidence) <> ''),
    PRIMARY KEY (teacher_id, course_id, component)
);

DELETE FROM source_timetable_meetings
WHERE teaching_term = 'Fall 2026' AND dept_code = 'PHY' AND section_code LIKE 'ELC-%';

DELETE FROM timetable_slots slots USING sections
WHERE slots.section_pk = sections.section_pk AND slots.term = 'Spring 2027'
  AND sections.program = 'ELC';

DELETE FROM timetable_generation generation
WHERE generation.term = 'Spring 2027' AND NOT EXISTS (
    SELECT 1 FROM timetable_slots WHERE term = generation.term
);
