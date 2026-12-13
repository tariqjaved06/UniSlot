-- Store the restriction by section and course so projected offering IDs may change.
CREATE TABLE IF NOT EXISTS session_day_blocks (
    section_pk INT REFERENCES sections (section_pk) ON DELETE CASCADE,
    course_id INT REFERENCES courses (course_id),
    component TEXT CHECK (component IN ('Lecture', 'Lab')),
    session_no INT CHECK (session_no > 0),
    day TEXT CHECK (day IN ('Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat')),
    PRIMARY KEY (section_pk, course_id, component, session_no, day)
);

WITH relocations(section_code, course_code, session_no) AS (
    VALUES ('ELC-5B', 'EEE351', 1), ('BCS-8B', 'ECO484', 1), ('BEE-7A', 'EEE446', 2)
)
INSERT INTO session_day_blocks (section_pk, course_id, component, session_no, day)
SELECT DISTINCT s.section_pk, o.course_id, o.component, r.session_no, 'Sat'
FROM relocations r
JOIN sections s ON s.term = 'Fall 2028' AND s.section_code = r.section_code
JOIN v_schedule_inputs_with_evidence o ON o.section_pk = s.section_pk
JOIN courses c ON c.course_id = o.course_id AND c.course_code = r.course_code
WHERE o.component = 'Lecture' AND r.session_no <= o.sessions_per_week
ON CONFLICT DO NOTHING;

-- Prevent another class from inheriting the same unconfirmed Saturday room.
INSERT INTO room_unavailability (term, room_id, day, slot_no, reason)
SELECT t.term, r.room_id, s.day, s.slot_no,
       'Saturday availability pending campus booking confirmation'
FROM academic_terms t
CROSS JOIN rooms r
CROSS JOIN timeslots s
WHERE t.term = 'Fall 2028' AND r.room_id = 'AB3-304' AND s.day = 'Sat'
ON CONFLICT DO NOTHING;
