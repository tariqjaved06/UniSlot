-- Exam planning capacities corroborate the existing limits. Physical counts and
-- future reservations still need confirmation from the Islamabad campus.
WITH evidence(room_id, historical_use) AS (
    VALUES
        ('AB2-107', 'Used for Saturday exams on 6 June 2026 and listed for Saturday classes in the Fall 2026 campus timetable.'),
        ('AB2-208', 'Listed for Saturday classes in the Fall 2026 campus timetable.'),
        ('AB2-212', 'Weekday classroom and examination use is documented. Saturday use was not found in the reviewed records.')
)
INSERT INTO room_review_evidence
    (room_id, equipment_scope, capacity_evidence, equipment_evidence, confirmation_needed, source_urls)
SELECT room_id, 'unconfirmed',
       'The Spring 2025 and Spring 2026 terminal exam sheets list 50 seats. A current physical count is pending.',
       historical_use || ' The records do not provide a current equipment inventory.',
       'Campus bookings for Spring 2027, Fall 2027, Spring 2028 and Fall 2028 remain unconfirmed. Confirm the allocated slots, usable seats and AV equipment.',
       ARRAY[
           'https://www.scribd.com/document/871319303/CS-Terminal-Date-Sheet',
           'https://www.scribd.com/document/1075697213/Computer-Science-undergraduate-v-1-2',
           'https://www.studocu.com/row/document/comsats-university-islamabad/natural-language-processing/comsats-university-islamabad-computer-science-time-table-fall-2026/173275868'
       ]
FROM evidence
ON CONFLICT (room_id) DO UPDATE
SET equipment_scope = EXCLUDED.equipment_scope,
    capacity_evidence = EXCLUDED.capacity_evidence,
    equipment_evidence = EXCLUDED.equipment_evidence,
    confirmation_needed = EXCLUDED.confirmation_needed,
    source_urls = EXCLUDED.source_urls;

UPDATE rooms
SET capacity_status = 'historical exam sheet capacity'
WHERE room_id IN ('AB2-107', 'AB2-208', 'AB2-212')
  AND capacity = 50 AND NOT verified;
