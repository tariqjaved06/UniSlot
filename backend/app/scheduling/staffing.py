from collections import Counter, defaultdict
from dataclasses import dataclass
from time import monotonic

from ..core.models import ScheduleError

SUGGESTED_INSTRUCTOR_PRIORITY = 4
SINGLE_SECTION_SUBJECT_LIMIT = 3
MULTI_SECTION_SUBJECT_LIMIT = 2


@dataclass(frozen=True)
class Instructor:
    teacher_id: int
    name: str
    subject_limit: int
    priority: int
    rank: int
    basis: str


@dataclass(frozen=True)
class TeachingLoad:
    offering_id: int
    course_id: int
    slots: int
    candidates: tuple[Instructor, ...]
    subject_limit: int = SINGLE_SECTION_SUBJECT_LIMIT


def allocate_instructors(loads: list[TeachingLoad], time_available: dict[int, int]) -> dict[int, Instructor]:
    """Search the course-specific candidates while respecting subject and time limits."""
    pending = [load for load in loads if load.candidates]
    current = {}
    subjects = defaultdict(Counter)
    used_slots = Counter()
    deadline = monotonic() + 5

    def permitted(load, candidate):
        teacher_id = candidate.teacher_id
        return (
            used_slots[teacher_id] + load.slots <= time_available[teacher_id]
            and (load.course_id in subjects[teacher_id] or len(subjects[teacher_id]) < candidate.subject_limit)
        )

    def search(remaining):
        if not remaining:
            return True
        if monotonic() >= deadline:
            raise ScheduleError("Instructor selection reached its time limit.")
        domains = [(load, [candidate for candidate in load.candidates if permitted(load, candidate)])
                   for load in remaining]
        load, domain = min(domains, key=lambda item: (len(item[1]), -item[0].slots))
        for candidate in sorted(domain, key=lambda c: (c.priority, c.rank, used_slots[c.teacher_id], c.teacher_id)):
            teacher_id = candidate.teacher_id
            current[load.offering_id] = candidate
            used_slots[teacher_id] += load.slots
            subjects[teacher_id][load.course_id] += 1
            if search([other for other in remaining if other.offering_id != load.offering_id]):
                return True
            del current[load.offering_id]
            used_slots[teacher_id] -= load.slots
            subjects[teacher_id][load.course_id] -= 1
            if not subjects[teacher_id][load.course_id]:
                del subjects[teacher_id][load.course_id]
        return False

    if not search(pending):
        raise ScheduleError("The available instructors exceed their course or weekly slot limits. Review the teaching allocations.")
    return current


def allocate_draft_instructors(loads: list[TeachingLoad], time_available: dict[int, int]) -> dict[int, Instructor]:
    """Give confirmed and preferred assignments first access to instructor capacity."""
    assigned = {}
    subjects = defaultdict(set)
    subject_limits = defaultdict(lambda: SINGLE_SECTION_SUBJECT_LIMIT)
    used_slots = Counter()

    def limit(load, candidate):
        return min(load.subject_limit, candidate.subject_limit, subject_limits[candidate.teacher_id])

    def assign(load, candidates):
        confirmed = {candidate.teacher_id for candidate in candidates if candidate.priority < 0}
        if len(confirmed) > 1:
            raise ScheduleError("A shared class has conflicting confirmed instructor assignments.")
        eligible = [
            candidate for candidate in candidates
            if (not confirmed or candidate.teacher_id in confirmed)
            and used_slots[candidate.teacher_id] + load.slots <= time_available[candidate.teacher_id]
            and len(subjects[candidate.teacher_id] | {load.course_id}) <= limit(load, candidate)
        ]
        if not eligible:
            if confirmed:
                raise ScheduleError("A confirmed instructor exceeds their course or available slot limit.")
            return
        candidate = min(eligible, key=lambda item: (
            item.priority, item.rank, used_slots[item.teacher_id], item.teacher_id,
        ))
        assigned[load.offering_id] = candidate
        subjects[candidate.teacher_id].add(load.course_id)
        subject_limits[candidate.teacher_id] = limit(load, candidate)
        used_slots[candidate.teacher_id] += load.slots

    def scarcity(item):
        load, candidates = item
        return load.subject_limit, len(candidates), -load.slots, load.offering_id

    preferred = []
    suggested = {}
    for load in loads:
        regular = tuple(candidate for candidate in load.candidates
                        if candidate.priority < SUGGESTED_INSTRUCTOR_PRIORITY)
        backups = tuple(candidate for candidate in load.candidates
                        if candidate.priority >= SUGGESTED_INSTRUCTOR_PRIORITY)
        if regular:
            preferred.append((load, regular))
        if backups:
            suggested[load.offering_id] = (load, backups)
    # Leave the only qualified instructor for a class available before using them on a flexible assignment.
    for load, candidates in sorted(preferred, key=lambda item: (
        not any(candidate.priority < 0 for candidate in item[1]),
        len(item[1]) != 1,
        item[0].subject_limit, len(item[1]), item[0].offering_id in suggested, -item[0].slots, item[0].offering_id,
    )):
        assign(load, candidates)
    for load, candidates in sorted(suggested.values(), key=scarcity):
        if load.offering_id not in assigned:
            assign(load, candidates)
    return assigned
