-- Record historical room use and campus procurement without treating either as an inventory.
WITH checks (room_id, evidence, source_url) AS (
    VALUES
        ('AB2-109', 'The Fall 2025 CS timetable also lists AB2-109 for BCS 2B classes, including Discrete Structures. The record documents classroom use.', 'https://www.scribd.com/document/916594444/4-Computer-Science-Time-Table-Fall-2025-BCS-BSE-BAI-BDS-BCT'),
        ('AB2-CL-12', 'The Fall 2025 CS timetable also lists CL-12 for Computer Organization and Assembly Language practicals.', 'https://www.scribd.com/document/916594444/4-Computer-Science-Time-Table-Fall-2025-BCS-BSE-BAI-BDS-BCT'),
        ('AB2-CL-16', 'The Fall 2025 CS timetable also lists CL-16 for Database Systems and Data Mining practicals.', 'https://www.scribd.com/document/916594444/4-Computer-Science-Time-Table-Fall-2025-BCS-BSE-BAI-BDS-BCT'),
        ('AB1-POWER-LAB-G15', 'The 19 February 2025 COMSATS tender listing records an equipment bid for the Islamabad EE department. Room allocation and working condition are unpublished there.', 'https://ww2.comsats.edu.pk/ro/advertisements.aspx')
)
UPDATE room_review_evidence AS room
SET equipment_evidence = room.equipment_evidence || ' ' || checks.evidence,
    source_urls = CASE
        WHEN checks.source_url = ANY(room.source_urls) THEN room.source_urls
        ELSE array_append(room.source_urls, checks.source_url)
    END
FROM checks
WHERE room.room_id = checks.room_id
  AND strpos(room.equipment_evidence, checks.evidence) = 0;
