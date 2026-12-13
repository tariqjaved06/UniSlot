-- The room names come from imported Islamabad timetables. The section sizes
-- are draft planning ceilings until usable seats and equipment are confirmed.
INSERT INTO buildings (building_code, name, dept_code, notes)
VALUES ('CHEM-SITE', 'Chemistry teaching lab', 'CHEM', 'Building for the CH-Lab timetable label needs confirmation.')
ON CONFLICT (building_code) DO NOTHING;

INSERT INTO rooms (room_id, building_code, floor_label, room_type, lab_kind, capacity,
                   capacity_status, verified, aliases, notes)
VALUES
    ('AB1-POWER-LAB-G15', 'AB1', 'Ground', 'lab', 'power', 45,
     'historical section estimate', FALSE, ARRAY['Power lab (G-15)'],
     'Fall 2026 BEE-7B used Power lab (G-15) for Power Transmission; its recorded section estimate was 45. Confirm usable benches and apparatus for machines and distribution practicals.'),
    ('CHM-TEACHING-LAB', 'CHEM-SITE', NULL, 'lab', 'chemistry', 45,
     'historical section estimate', FALSE, ARRAY['CH-Lab'],
     'Fall 2026 BPH-2 used CH-Lab for CHM102; its recorded section estimate was 45. Confirm the room location, equipment, and usable capacity.'),
    ('AB2-109', 'AB2', 'First', 'lecture', NULL, 45,
     'historical section estimate', FALSE, ARRAY['109 (AB-2)', '109'],
     'Fall 2026 timetables used 109 (AB-2) for BPH-7 and EEE-1 lectures with section estimates of 45. Confirm usable seating.')
ON CONFLICT (room_id) DO NOTHING;

WITH named_labs (course_code, course_title, room_id, basis) AS (
    VALUES
        ('CHM102', NULL, 'CHM-TEACHING-LAB', 'Provisional: Fall 2026 CHM102 timetable lists CH-Lab.'),
        ('EEE371', NULL, 'AB1-POWER-LAB-G15', 'Provisional: the Islamabad timetable records a power laboratory; verify available machines and test benches before use.'),
        ('EEE375', NULL, 'AB1-POWER-LAB-G15', 'Provisional: the Islamabad Power Transmission practical used this room; verify distribution practical equipment.'),
        ('CYC386', NULL, 'AB1-CL-2', 'Provisional: Fall 2026 Secure Software Design and Development timetable lists AB-1 CL-2 (G-01); confirm development environments.'),
        ('EGG498', NULL, 'AB1-ELEC-LAB-1', 'Provisional: electronics project benches; match the assigned projects to available equipment.'),
        ('EGG498', NULL, 'AB1-ELEC-LAB-2', 'Provisional: electronics project benches; match the assigned projects to available equipment.'),
        ('EGG498', NULL, 'AB1-EE-CL-01', 'Provisional: engineering computer lab for design, simulation and supervised project work.'),
        ('EGG499', NULL, 'AB1-ELEC-LAB-1', 'Provisional: electronics project benches; match the assigned projects to available equipment.'),
        ('EGG499', NULL, 'AB1-ELEC-LAB-2', 'Provisional: electronics project benches; match the assigned projects to available equipment.'),
        ('EGG499', NULL, 'AB1-EE-CL-01', 'Provisional: engineering computer lab for design, simulation and supervised project work.'),
        ('PHY498', 'Capstone Project II', 'PHY-CL-18', 'Provisional: physics computer lab for simulation and supervised project work.'),
        ('PHY498', 'Capstone Project II', 'PHY-EMBEDDED-LAB', 'Provisional: embedded project benches; confirm fit for each project.'),
        ('PHY498', 'Capstone Project II', 'PHY-MP-LAB', 'Provisional: electronics project benches; confirm fit for each project.')
), options AS (
    SELECT c.course_id, n.room_id, n.basis
    FROM named_labs n JOIN courses c ON c.course_code = n.course_code
    JOIN rooms r ON r.room_id = n.room_id AND r.room_type = 'lab'
    WHERE n.course_title IS NULL OR n.course_title = c.title
    UNION ALL
    SELECT c.course_id, r.room_id,
           'Provisional: recorded AB-2 computer workstations for supervised software work; verify software and access.'
    FROM courses c CROSS JOIN rooms r
    WHERE c.course_code IN ('AIC498','AIC499','CSC498','CSE498','CYC386','CYC498','CYC499','DSC499')
      AND r.building_code = 'AB2' AND r.room_type = 'lab'
      AND r.lab_kind = 'computer' AND r.working_stations > 0
)
INSERT INTO course_lab_rooms (course_id, room_id, basis)
SELECT course_id, room_id, basis FROM options
ON CONFLICT (course_id, room_id) DO NOTHING;
