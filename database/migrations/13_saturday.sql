ALTER TABLE timeslots DROP CONSTRAINT IF EXISTS timeslots_day_check;
ALTER TABLE timeslots ADD CONSTRAINT timeslots_day_check CHECK (
    day IN ('Mon', 'Tue', 'Wed', 'Thu', 'Fri')
    OR (day = 'Sat' AND slot_no BETWEEN 1 AND 4
        AND start_time = TIME '08:30' + (slot_no - 1) * INTERVAL '90 minutes'
        AND end_time = start_time + INTERVAL '90 minutes')
);

INSERT INTO timeslots (day, slot_no, start_time, end_time)
SELECT 'Sat', slot_no, start_time, end_time
FROM timeslots WHERE day = 'Mon' AND slot_no BETWEEN 1 AND 4
ON CONFLICT (day, slot_no) DO NOTHING;

INSERT INTO scheduling_policies (policy_key, value, description)
VALUES ('saturday', '08:30-14:30', 'Saturday teaching hours')
ON CONFLICT (policy_key) DO UPDATE
SET value = EXCLUDED.value, description = EXCLUDED.description;
