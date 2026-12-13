-- Historical Saturday use does not establish availability for the planning terms.
INSERT INTO room_unavailability (term, room_id, day, slot_no, reason)
SELECT t.term, r.room_id, s.day, s.slot_no, 'Saturday availability pending campus booking confirmation'
FROM academic_terms t
CROSS JOIN rooms r
CROSS JOIN timeslots s
WHERE t.term IN ('Spring 2027', 'Fall 2027', 'Spring 2028', 'Fall 2028')
  AND r.room_id IN ('AB2-110', 'AB2-111')
  AND s.day = 'Sat'
ON CONFLICT (term, room_id, day, slot_no) DO NOTHING;

UPDATE room_review_evidence
SET confirmation_needed = confirmation_needed
    || ' UniSlot uses other classrooms on Saturdays for Spring 2027 through Fall 2028 pending booking confirmation.'
WHERE room_id IN ('AB2-110', 'AB2-111')
  AND strpos(confirmation_needed, 'UniSlot uses other classrooms on Saturdays') = 0;
