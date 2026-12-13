-- Keep weekday use and other terms available in the planning model.
INSERT INTO room_unavailability (term, room_id, day, slot_no, reason)
SELECT t.term, r.room_id, s.day, s.slot_no,
       'Saturday availability pending campus booking confirmation'
FROM academic_terms t
CROSS JOIN rooms r
CROSS JOIN timeslots s
WHERE t.term = 'Fall 2028' AND r.room_id = 'AB2-212' AND s.day = 'Sat'
ON CONFLICT (term, room_id, day, slot_no) DO NOTHING;

UPDATE room_review_evidence
SET confirmation_needed = confirmation_needed
    || ' UniSlot excludes AB2-212 on Saturdays in Fall 2028 pending campus booking confirmation.'
WHERE room_id = 'AB2-212'
  AND strpos(confirmation_needed, 'UniSlot excludes AB2-212 on Saturdays in Fall 2028') = 0;
