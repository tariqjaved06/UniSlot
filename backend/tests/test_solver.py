"""Solver tests on small synthetic problems. No database is required."""

import pytest

from app.core.models import Problem, Room, ScheduleError, Session
from app.scheduling.solver import conflict_keys, solve, solve_draft

DAYS = ("Mon", "Tue", "Wed")


def session(number, *, course=1, teacher=1, sections=(1,), component="Lecture", duration=1, enrollment=30):
    return Session(
        offering_id=number, number=1, course_id=course, course_code=f"CSC{100 + course}",
        component=component, teacher_id=teacher, sections=sections,
        section_codes=tuple(f"BCS-{s}A" for s in sections), enrollment=enrollment, duration=duration,
        room_kind="lab" if component == "Lab" else "lecture",
    )


def problem(sessions, *, rooms=None, days=DAYS, slots=range(1, 7), lab_rooms=None):
    return Problem(
        sessions=sessions,
        rooms=rooms or [Room("AB1-101", "lecture", 40, True), Room("AB1-102", "lecture", 60, True)],
        slots={day: set(slots) for day in days},
        lab_rooms=lab_rooms or {},
        teacher_blocks=set(),
        room_blocks=set(),
    )


def assert_conflict_free(sessions, placements):
    seen = set()
    for item, placement in zip(sessions, placements):
        if placement is None:
            continue
        for key in conflict_keys(item, placement):
            assert key not in seen, f"clash on {key}"
            seen.add(key)


def test_backtracking_solver_places_every_session_without_clashes():
    sessions = [session(i, course=i % 4, teacher=i % 3, sections=(i % 2,)) for i in range(12)]
    placements, stats = solve(problem(sessions))
    assert len(placements) == len(sessions)
    assert_conflict_free(sessions, placements)
    assert stats.assignments >= len(sessions)


def test_labs_use_consecutive_slots_in_an_eligible_lab():
    lab = session(1, course=7, component="Lab", duration=3, enrollment=20)
    rooms = [Room("AB1-101", "lecture", 40, True), Room("CS-LAB-1", "lab", 30, True, stations=25)]
    placements, _ = solve(problem([lab], rooms=rooms, lab_rooms={7: {"CS-LAB-1"}}))
    placement = placements[0]
    assert placement.room == "CS-LAB-1"
    assert placement.slots[0] in (1, 3, 5)
    assert list(placement.slots) == list(range(placement.slots[0], placement.slots[0] + 3))


def test_room_capacity_is_respected():
    big = session(1, enrollment=55)
    placements, _ = solve(problem([big]))
    assert placements[0].room == "AB1-102"


def test_infeasible_problem_raises():
    # One teacher, one day, one slot, two sessions: no feasible timetable exists.
    sessions = [session(1), session(2, course=2)]
    with pytest.raises(ScheduleError):
        solve(problem(sessions, days=("Mon",), slots=[2]), time_limit=5)


def test_draft_solver_reports_unplaced_sessions_instead_of_failing():
    sessions = [session(i, course=i, teacher=1) for i in range(1, 4)]
    placements, stats = solve_draft(problem(sessions, days=("Mon",), slots=[2, 3]))
    assert stats.assignments == 2
    assert placements.count(None) == 1
    assert_conflict_free(sessions, placements)
    # Every greedy start is tried, and the repair search reports the work it did.
    assert stats.restarts == 6
    assert stats.nodes >= 0 and stats.backtracks >= 0 and stats.relocations >= 0
