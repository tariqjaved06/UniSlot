\set ON_ERROR_STOP on

-- Run against a new database. Roll back the entire build if any input fails.
BEGIN;
\ir migrations/01_schema.sql
\ir migrations/02_seed.sql
\ir migrations/03_term_planning.sql
\ir migrations/04_timetable_app.sql
\ir migrations/05_planning_horizon.sql
\ir migrations/06_elc_generation.sql
\ir migrations/07_elc_term_previews.sql
\ir migrations/08_timetable_drafts.sql
\ir migrations/09_draft_evidence.sql
\ir migrations/10_seed_planning_evidence.sql
\ir migrations/11_faculty_qualifications.sql
\ir migrations/12_faculty_education.sql
\ir migrations/13_saturday.sql
\ir migrations/14_staffing_candidates.sql
\ir migrations/15_lab_assignments.sql
\ir migrations/16_room_review_evidence.sql
\ir migrations/17_room_cross_checks.sql
\ir migrations/18_proposed_final_electives.sql
\ir migrations/19_eee_cohort_curricula.sql
\ir migrations/20_ab2_classroom_review.sql
\ir migrations/21_ab2_saturday_booking_blocks.sql
\ir migrations/22_ab2_replacement_room_evidence.sql
\ir migrations/23_fa28_ab2_212_saturday_block.sql
\ir migrations/24_fa28_ab3_304_weekday_relocations.sql
\ir migrations/25_elc_upper_semester_curriculum.sql
COMMIT;
