-- Base tables and source views for the COMSATS timetable project.
CREATE TABLE departments (
    dept_code    TEXT PRIMARY KEY,
    name         TEXT NOT NULL,
    is_scheduled BOOLEAN NOT NULL DEFAULT FALSE   -- TRUE = we generate its timetable
);

CREATE TABLE buildings (
    building_code TEXT PRIMARY KEY,
    name          TEXT NOT NULL,
    dept_code     TEXT REFERENCES departments(dept_code),
    notes         TEXT
);

CREATE TABLE rooms (
    room_id         TEXT PRIMARY KEY,
    building_code   TEXT NOT NULL REFERENCES buildings(building_code),
    wing            TEXT,                         -- 'classroom wing' / 'lab wing' (CS)
    floor_label     TEXT,                         -- Ground / First / Second / Third / Fourth / NULL = unknown
    room_type       TEXT NOT NULL CHECK (room_type IN ('lecture','lab','seminar')),
    lab_kind        TEXT,                         -- computer / electronics / physics / comm / control / embedded / ...
    capacity        INT  CHECK (capacity IS NULL OR capacity > 0),   -- NULL = unknown (not zero, not unlimited)
    capacity_status TEXT NOT NULL,                -- e.g. 'user estimate', 'unknown'
    verified        BOOLEAN NOT NULL DEFAULT FALSE,
    aliases         TEXT[],                       -- names used in the published timetables
    notes           TEXT
);

CREATE TABLE timeslots (
    slot_id    SERIAL PRIMARY KEY,
    day        TEXT NOT NULL CHECK (day IN ('Mon','Tue','Wed','Thu','Fri')),
    slot_no    INT  NOT NULL CHECK (slot_no BETWEEN 1 AND 6),
    start_time TIME NOT NULL,
    end_time   TIME NOT NULL,
    UNIQUE (day, slot_no)
);

CREATE TABLE scheduling_policies (
    policy_key  TEXT PRIMARY KEY,
    value       TEXT NOT NULL,
    description TEXT
);

CREATE TABLE courses (
    course_id    SERIAL PRIMARY KEY,
    course_code  TEXT NOT NULL,
    title        TEXT NOT NULL,
    owner_dept   TEXT NOT NULL,                   -- from the code prefix (CSC->CS, EEE->EE, PHY->PHY, MTH->MATH ...)
    credit_hours INT,
    theory_credits INT,
    lab_credits  INT,
    notes        TEXT,
    UNIQUE (course_code, title)                   -- the same code can carry different titles (e.g. MTH114)
);

CREATE TABLE teachers (
    teacher_id           SERIAL PRIMARY KEY,
    full_name            TEXT NOT NULL UNIQUE,
    title                TEXT,                    -- Dr. / Mr. / Ms. / Prof. as printed in the timetable
    designation          TEXT,                    -- from the COMSATS faculty A-Z page when matched
    designation_source   TEXT,
    qualification        TEXT,                    -- NOT FILLED: not on the A-Z page, never guessed
    qualification_source TEXT,
    home_dept            TEXT REFERENCES departments(dept_code),
    dept_guess           TEXT REFERENCES departments(dept_code),   -- majority department of the courses taught
    is_visiting          BOOLEAN NOT NULL DEFAULT FALSE,           -- marked (VF) in the timetable
    is_placeholder       BOOLEAN NOT NULL DEFAULT FALSE,           -- 'TBA' teacher stand-in
    max_subjects         INT NOT NULL DEFAULT 3,
    notes                TEXT
);

CREATE TABLE sections (
    section_pk     SERIAL PRIMARY KEY,
    term           TEXT NOT NULL,
    section_code   TEXT NOT NULL,                 -- ELC-5A, BCS-3B, BEE-1C ...
    dept_code      TEXT NOT NULL REFERENCES departments(dept_code),
    program        TEXT NOT NULL,
    semester       INT  NOT NULL,
    section_letter TEXT,
    size_est       INT,
    size_source    TEXT,
    UNIQUE (term, section_code)
);

CREATE TABLE course_offerings (
    offering_id       SERIAL PRIMARY KEY,
    term              TEXT NOT NULL,
    section_pk        INT  NOT NULL REFERENCES sections(section_pk),
    course_id         INT  NOT NULL REFERENCES courses(course_id),
    component         TEXT NOT NULL CHECK (component IN ('Lecture','Lab')),
    sessions_per_week INT  NOT NULL,
    slots_per_session INT  NOT NULL,              -- 1 slot = 90 min; a lab = 2 slots
    teacher_id        INT  REFERENCES teachers(teacher_id),
    instructor_raw    TEXT,
    instructor_status TEXT NOT NULL CHECK (instructor_status IN ('assigned','TA','HYBRID','SEMINAR','TBA','NONE')),
    needs_room        BOOLEAN NOT NULL DEFAULT TRUE,
    status            TEXT NOT NULL CHECK (status IN ('history','planned')),
    source            TEXT
);
CREATE INDEX ix_off_term    ON course_offerings(term);
CREATE INDEX ix_off_teacher ON course_offerings(teacher_id);

CREATE TABLE teacher_subjects (                   -- what each teacher mostly teaches (inferred from timetables)
    teacher_id      INT NOT NULL REFERENCES teachers(teacher_id),
    course_id       INT NOT NULL REFERENCES courses(course_id),
    lecture_sections INT NOT NULL DEFAULT 0,
    lab_sections    INT NOT NULL DEFAULT 0,
    rank_in_teacher INT NOT NULL,
    is_primary      BOOLEAN NOT NULL,             -- top 3 by sections taught
    basis           TEXT NOT NULL DEFAULT 'Fall 2026 timetables + planned ELC Spring 2027',
    PRIMARY KEY (teacher_id, course_id)
);

CREATE TABLE course_lab_rooms (                   -- which lab rooms a course's lab may use
    course_id INT  NOT NULL REFERENCES courses(course_id),
    room_id   TEXT NOT NULL REFERENCES rooms(room_id),
    basis     TEXT NOT NULL,
    PRIMARY KEY (course_id, room_id)
);

CREATE TABLE teacher_unavailability (
    teacher_id INT  NOT NULL REFERENCES teachers(teacher_id),
    day        TEXT NOT NULL,
    slot_no    INT  NOT NULL,
    reason     TEXT,
    PRIMARY KEY (teacher_id, day, slot_no)
);

-- Solver OUTPUT: one row per occupied 90-minute slot, so the three UNIQUE
-- constraints make the database itself reject any room/teacher/section clash.
CREATE TABLE timetable_slots (
    term        TEXT NOT NULL,
    offering_id INT  NOT NULL REFERENCES course_offerings(offering_id),
    session_no  INT  NOT NULL,
    day         TEXT NOT NULL,
    slot_no     INT  NOT NULL,
    room_id     TEXT NOT NULL REFERENCES rooms(room_id),
    teacher_id  INT  REFERENCES teachers(teacher_id),
    section_pk  INT  NOT NULL REFERENCES sections(section_pk),
    FOREIGN KEY (day, slot_no) REFERENCES timeslots(day, slot_no),
    UNIQUE (term, room_id,    day, slot_no),
    UNIQUE (term, teacher_id, day, slot_no),
    UNIQUE (term, section_pk, day, slot_no)
);

CREATE TABLE data_quality_notes (
    note_id SERIAL PRIMARY KEY,
    topic   TEXT NOT NULL,
    note    TEXT NOT NULL,
    status  TEXT NOT NULL DEFAULT 'open'
);

-- ------------------------------------------------------------ views
CREATE VIEW v_teacher_subject_load AS
SELECT t.teacher_id, t.full_name, t.dept_guess,
       COUNT(ts.course_id) AS distinct_subjects,
       STRING_AGG(c.course_code || ' ' || c.title, '; ' ORDER BY ts.rank_in_teacher) AS subjects,
       COUNT(ts.course_id) > t.max_subjects AS over_limit
FROM teachers t
JOIN teacher_subjects ts ON ts.teacher_id = t.teacher_id
JOIN courses c ON c.course_id = ts.course_id
GROUP BY t.teacher_id, t.full_name, t.dept_guess, t.max_subjects;

CREATE VIEW v_teacher_subjects_ranked AS
SELECT t.full_name, t.dept_guess, c.course_code, c.title, ts.lecture_sections, ts.lab_sections,
       ts.rank_in_teacher, ts.is_primary
FROM teacher_subjects ts
JOIN teachers t ON t.teacher_id = ts.teacher_id
JOIN courses  c ON c.course_id  = ts.course_id
ORDER BY t.full_name, ts.rank_in_teacher;

CREATE VIEW v_room_inventory AS
SELECT b.building_code, COALESCE(r.wing,'-') AS wing, COALESCE(r.floor_label,'unknown') AS floor_label,
       r.room_type, COUNT(*) AS rooms, SUM((NOT r.verified)::int) AS unverified
FROM rooms r JOIN buildings b ON b.building_code = r.building_code
GROUP BY 1,2,3,4 ORDER BY 1,2,3,4;

CREATE VIEW v_offering_demand AS
SELECT o.term, s.section_code, c.course_code, o.component, o.sessions_per_week, o.slots_per_session,
       t.full_name AS teacher, o.instructor_status
FROM course_offerings o
JOIN sections s ON s.section_pk = o.section_pk
JOIN courses  c ON c.course_id  = o.course_id
LEFT JOIN teachers t ON t.teacher_id = o.teacher_id;
