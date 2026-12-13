\set ON_ERROR_STOP on

BEGIN;

DO $$
DECLARE
    original sections%ROWTYPE;
    promoted sections%ROWTYPE;
    retried sections%ROWTYPE;
    slot_example course_offerings%ROWTYPE;
    first_room TEXT;
    second_room TEXT;
    clash_offering INT;
BEGIN
    IF (SELECT COUNT(*) FROM sections WHERE term = 'Fall 2026') <> 87
        OR (SELECT COUNT(*) FROM sections WHERE term = 'Spring 2027') <> 12
        OR (SELECT COUNT(*) FROM course_offerings WHERE status = 'history') <> 749
        OR (SELECT COUNT(*) FROM course_offerings WHERE status = 'planned') <> 85
        OR (SELECT COUNT(*) FROM sections WHERE term = 'Spring 2027'
            AND promoted_from_section_pk IS NOT NULL) <> 10 THEN
        RAISE EXCEPTION 'Seed counts or ELC cohort links do not match the supplied plan';
    END IF;

    SELECT * INTO STRICT original FROM sections WHERE term = 'Fall 2026' AND section_code = 'BCS-2B';
    SELECT * INTO promoted FROM promote_section(original.section_pk, 'Spring 2027');
    SELECT * INTO retried FROM promote_section(original.section_pk, 'Spring 2027');

    IF promoted.section_code IS DISTINCT FROM 'BCS-3B' OR promoted.semester IS DISTINCT FROM 3
        OR promoted.dept_code IS DISTINCT FROM original.dept_code
        OR promoted.section_letter IS DISTINCT FROM 'B'
        OR promoted.promoted_from_section_pk IS DISTINCT FROM original.section_pk
        OR promoted.section_pk IS NOT DISTINCT FROM original.section_pk
        OR promoted.section_pk IS DISTINCT FROM retried.section_pk
        OR (SELECT section_code FROM sections WHERE section_pk = original.section_pk) <> 'BCS-2B' THEN
        RAISE EXCEPTION 'BCS-2B did not advance to BCS-3B with its history intact';
    END IF;

    SELECT * INTO STRICT original FROM sections WHERE term = 'Fall 2026' AND section_code = 'BAI-2';
    SELECT * INTO promoted FROM promote_section(original.section_pk, 'Spring 2027');
    IF promoted.section_code IS DISTINCT FROM 'BAI-3' OR promoted.section_letter IS NOT NULL THEN
        RAISE EXCEPTION 'Unlettered section gained a letter';
    END IF;

    SELECT * INTO STRICT original FROM sections WHERE term = 'Fall 2026' AND section_code = 'ELC-5';
    SELECT * INTO promoted FROM promote_section(original.section_pk, 'Spring 2027');
    IF promoted.section_code IS DISTINCT FROM 'ELC-6A' THEN
        RAISE EXCEPTION 'Existing seed promotion should be reused';
    END IF;

    SELECT * INTO STRICT slot_example FROM course_offerings WHERE offering_id = 750;
    SELECT room_id INTO STRICT first_room FROM rooms WHERE room_type = 'lecture' ORDER BY room_id LIMIT 1;
    SELECT room_id INTO STRICT second_room FROM rooms WHERE room_type = 'lecture' ORDER BY room_id OFFSET 1 LIMIT 1;

    BEGIN
        INSERT INTO timetable_slots (term, offering_id, session_no, day, slot_no, room_id, teacher_id, section_pk)
        VALUES ('Fall 2026', slot_example.offering_id, 1, 'Mon', 1, first_room,
            slot_example.teacher_id, slot_example.section_pk);
        RAISE EXCEPTION 'A timetable slot was accepted in the wrong term';
    EXCEPTION WHEN foreign_key_violation THEN
        NULL;
    END;

    INSERT INTO timetable_slots (term, offering_id, session_no, day, slot_no, room_id, teacher_id, section_pk)
    VALUES (slot_example.term, slot_example.offering_id, 1, 'Mon', 1, first_room,
        slot_example.teacher_id, slot_example.section_pk);

    -- 752 shares the section, 756 shares the teacher, and 758 uses the same room.
    FOREACH clash_offering IN ARRAY ARRAY[752, 756, 758] LOOP
        BEGIN
            INSERT INTO timetable_slots (term, offering_id, session_no, day, slot_no, room_id, teacher_id, section_pk)
            SELECT term, offering_id, 1, 'Mon', 1,
                CASE WHEN clash_offering = 758 THEN first_room ELSE second_room END,
                teacher_id, section_pk
            FROM course_offerings WHERE offering_id = clash_offering;
            RAISE EXCEPTION 'A conflicting slot for offering % was accepted', clash_offering;
        EXCEPTION WHEN unique_violation THEN
            NULL;
        END;
    END LOOP;
END;
$$;

ROLLBACK;

SELECT term, dept_code, program, COUNT(*) AS sections, SUM(offerings) AS offerings,
       SUM(weekly_sessions) AS weekly_sessions, SUM(weekly_slots) AS weekly_slots,
       SUM(unconfirmed_teacher_offerings) AS unconfirmed_teacher_offerings,
       SUM(lab_offerings_without_room_mapping) AS missing_lab_room_mappings
FROM v_term_section_demand
GROUP BY term, dept_code, program
ORDER BY term, dept_code, program;

SELECT full_name, distinct_subjects
FROM v_term_teacher_subject_load
WHERE term = 'Spring 2027' AND over_limit
ORDER BY full_name;
