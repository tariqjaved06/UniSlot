-- The exam register documents room capacity and prior Saturday use.
-- Keep current physical capacity and future Saturday access pending confirmation.
UPDATE rooms
SET capacity = 50,
    capacity_status = '50 listed in Spring 2025 and Spring 2026 exam room registers'
WHERE room_id IN ('AB2-110', 'AB2-111') AND NOT verified AND capacity_status = 'historical section estimate';

UPDATE room_review_evidence AS e
SET capacity_evidence = 'The Spring 2025 and Spring 2026 Islamabad Computer Science final exam sheets list this AB-II classroom at 50 seats. The exam records list assigned occupancy separately. Use 50 for draft planning pending a current facilities count.',
    equipment_evidence = 'The Fall 2025 and Fall 2026 teaching records document classroom use. An AV inventory was unavailable.',
    confirmation_needed = 'Both rooms were booked for Saturday exams on 6 June 2026. The imported Fall 2026 timetable also lists Saturday classes from 11:30 to 14:30. Confirm usable seats, AV equipment, and Saturday availability for the target term.',
    source_urls = ARRAY[
        'https://www.scribd.com/document/1075697213/Computer-Science-undergraduate-v-1-2',
        'https://www.scribd.com/document/871319303/CS-Terminal-Date-Sheet',
        'https://www.studocu.com/row/document/comsats-university-islamabad/natural-language-processing/comsats-university-islamabad-computer-science-time-table-fall-2026/173275868',
        'https://www.scribd.com/document/916594444/4-Computer-Science-Time-Table-Fall-2025-BCS-BSE-BAI-BDS-BCT'
    ]
FROM rooms r
WHERE e.room_id = r.room_id AND r.room_id IN ('AB2-110', 'AB2-111')
  AND NOT r.verified
  AND r.capacity_status = '50 listed in Spring 2025 and Spring 2026 exam room registers';
