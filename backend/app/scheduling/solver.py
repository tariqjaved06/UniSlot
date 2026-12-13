from collections import defaultdict
from dataclasses import dataclass
from random import Random
from time import monotonic

from ..core.models import Placement, Problem, ScheduleError, Session


@dataclass
class SearchStats:
    """Search counters returned with every solve and saved with each draft.

    assignments: sessions placed. backtracks: placements undone because the search hit a dead end.
    relocations: placed sessions moved to make room for another (draft repair only).
    nodes: candidate placements examined during repair. restarts: greedy constructions tried.
    """
    assignments: int = 0
    backtracks: int = 0
    seconds: float = 0
    relocations: int = 0
    nodes: int = 0
    restarts: int = 0


def placement_cost(session: Session, placement: Placement) -> int:
    return 2 * (1 in placement.slots or 6 in placement.slots) + (
        session.component == "Lab" and 4 in placement.slots
    )


def candidates(problem: Problem, session: Session):
    lab = session.component == "Lab"
    equipment_lab = lab and session.room_kind != "lecture"
    for room in problem.rooms:
        if equipment_lab:
            if room.kind != "lab" or room.code not in problem.lab_rooms.get(session.course_id, set()):
                continue
        elif room.kind != "lecture" or room.capacity is None:
            continue
        capacity = room.effective_capacity
        if session.enrollment is not None and capacity is not None and capacity < session.enrollment:
            continue
        if lab and session.lab_groups > 1 and capacity is None:
            continue
        for day, slot_numbers in problem.slots.items():
            if day in session.blocked_days:
                continue
            for start in sorted(slot_numbers):
                if lab and start not in (1, 3, 5):
                    continue
                occupied = tuple(range(start, start + session.duration))
                if all(
                    slot in slot_numbers
                    and (session.teacher_id, day, slot) not in problem.teacher_blocks
                    and (room.code, day, slot) not in problem.room_blocks
                    for slot in occupied
                ):
                    yield Placement(day, occupied, room.code)


def conflict_keys(session: Session, placement: Placement, *, draft: bool = False):
    day = placement.day
    for section in session.sections:
        group = session.lab_group if draft and session.lab_groups > 1 else 0
        yield ("course-day", section, session.course_id, day, group)
    for slot in placement.slots:
        yield ("room", placement.room, day, slot)
        if session.teacher_id is not None:
            yield ("teacher", session.teacher_id, day, slot)
        for section in session.sections:
            yield ("section", section, day, slot)


def solve(problem: Problem, *, time_limit: float = 30) -> tuple[list[Placement], SearchStats]:
    """Backtrack with MRV, degree, forward checking and least-constraining values."""
    start = monotonic()
    stats = SearchStats()
    sessions = problem.sessions
    domains = [list(candidates(problem, session)) for session in sessions]
    for session, domain in zip(sessions, domains):
        if not domain:
            sections = ", ".join(session.section_codes)
            raise ScheduleError(f"No eligible room and time for {session.course_code} {session.component} ({sections}).")

    indexed = defaultdict(dict)
    keys_by_value = []
    for variable, (session, domain) in enumerate(zip(sessions, domains)):
        keys_by_value.append([])
        for index, placement in enumerate(domain):
            keys = tuple(conflict_keys(session, placement))
            keys_by_value[variable].append(keys)
            for key in keys:
                masks = indexed[key]
                masks[variable] = masks.get(variable, 0) | (1 << index)

    neighbors = [set() for _ in sessions]
    for key, masks in indexed.items():
        if key[0] != "room":
            for variable in masks:
                neighbors[variable].update(masks.keys() - {variable})

    def eliminations(variable: int, index: int, remaining: dict[int, int]) -> dict[int, int]:
        removed: dict[int, int] = {}
        for key in keys_by_value[variable][index]:
            for neighbor, forbidden in indexed[key].items():
                if neighbor in remaining:
                    removed[neighbor] = removed.get(neighbor, 0) | forbidden
        return removed

    def branches(remaining: dict[int, int]):
        variable = min(remaining, key=lambda v: (remaining[v].bit_count(), -len(neighbors[v] & remaining.keys())))
        rest = remaining.copy()
        values = rest.pop(variable)
        ranked = []
        while values:
            bit = values & -values
            values ^= bit
            index = bit.bit_length() - 1
            removed = eliminations(variable, index, rest)
            if any(not (rest[neighbor] & ~mask) for neighbor, mask in removed.items()):
                continue
            eliminated = sum((rest[neighbor] & mask).bit_count() for neighbor, mask in removed.items())
            cost = placement_cost(sessions[variable], domains[variable][index])
            ranked.append((eliminated, cost, index))

        for _, _, index in sorted(ranked):
            next_domains = rest.copy()
            for neighbor, mask in eliminations(variable, index, rest).items():
                next_domains[neighbor] &= ~mask
            yield variable, index, next_domains

    if not domains:
        return [], stats

    stack = [branches({v: (1 << len(domain)) - 1 for v, domain in enumerate(domains)})]
    path: list[tuple[int, int]] = []
    while stack:
        if monotonic() - start >= time_limit:
            raise ScheduleError("Search reached its time limit. No timetable was replaced.")
        branch = next(stack[-1], None)
        if branch is None:
            stack.pop()
            if path:
                path.pop()
                stats.backtracks += 1
            continue
        variable, index, next_domains = branch
        path.append((variable, index))
        stats.assignments += 1
        if not next_domains:
            break
        stack.append(branches(next_domains))
    else:
        raise ScheduleError("No feasible timetable satisfies the supplied constraints.")

    selected = dict(path)
    placements = [domains[i][selected[i]] for i in range(len(sessions))]
    # Improve edge-slot and lunch costs with feasible single-session moves.
    occupied = {key for session, placement in zip(sessions, placements) for key in conflict_keys(session, placement)}
    for i, session in enumerate(sessions):
        current = placements[i]
        if placement_cost(session, current) == 0:
            continue
        occupied.difference_update(conflict_keys(session, current))
        for alternative in sorted(domains[i], key=lambda value: placement_cost(session, value)):
            if placement_cost(session, alternative) >= placement_cost(session, current):
                break
            if occupied.isdisjoint(conflict_keys(session, alternative)):
                placements[i] = alternative
                break
        occupied.update(conflict_keys(session, placements[i]))

    stats.seconds = round(monotonic() - start, 3)
    return placements, stats


def solve_draft(problem: Problem) -> tuple[list[Placement | None], SearchStats]:
    """Build a feasible partial draft across departments and report every unplaced session."""
    start = monotonic()
    stats = SearchStats()
    sessions = problem.sessions
    room_sizes = {room.code: room.effective_capacity for room in problem.rooms}
    domains = [list(candidates(problem, session)) for session in sessions]
    by_load = defaultdict(int)
    for session in sessions:
        if session.teacher_id is not None:
            by_load[session.teacher_id] += session.duration

    def build(prefer_edge_slots, seed, priority=()):
        rng = Random(seed) if seed else None
        tie_order = [rng.random() for _ in sessions] if rng else list(range(len(sessions)))
        occupied = set()
        placements = [None] * len(sessions)
        order = sorted(range(len(sessions)), key=lambda i: (
            i not in priority, len(domains[i]), -sessions[i].duration,
            -by_load[sessions[i].teacher_id], -int(sessions[i].enrollment or 0), tie_order[i],
        ))
        for index in order:
            session = sessions[index]
            available = domains[index].copy()
            if rng:
                rng.shuffle(available)
            available.sort(key=lambda placement: (
                prefer_edge_slots * placement_cost(session, placement),
                room_sizes[placement.room] or 0,
                placement_cost(session, placement) if not rng else 0,
            ))
            for placement in available:
                keys = tuple(conflict_keys(session, placement, draft=True))
                if occupied.isdisjoint(keys):
                    occupied.update(keys)
                    placements[index] = placement
                    break
        return placements

    # Try quality-first and capacity-first orderings and keep the draft that fits most sessions.
    def score(placements):
        return (sum(placement is not None for placement in placements),
                -sum(placement_cost(session, placement) for session, placement in
                     zip(sessions, placements) if placement is not None))

    starts = ((1, 0), (0, 0), (0, 1), (1, 2), (0, 3), (1, 4))
    stats.restarts = len(starts)
    best = max((build(weight, seed) for weight, seed in starts), key=score)
    # Give sessions repeatedly left out first choice on a bounded set of restarts.
    for seed in range(5, 13):
        priority = {i for i, placement in enumerate(best) if placement is None and domains[i]}
        if not priority:
            break
        best = max(best, build(seed % 2, seed, priority), key=score)
        stats.restarts += 1
    ownership = {
        key: index
        for index, (session, placement) in enumerate(zip(sessions, best))
        if placement is not None
        for key in conflict_keys(session, placement, draft=True)
    }
    # Recover a session when moving one existing placement frees its only blocked resources.
    for index, session in enumerate(sessions):
        if best[index] is not None:
            continue
        for placement in domains[index]:
            keys = set(conflict_keys(session, placement, draft=True))
            blockers = {ownership[key] for key in keys if key in ownership}
            if not blockers:
                best[index] = placement
                ownership.update(dict.fromkeys(keys, index))
                break
            if len(blockers) != 1:
                continue
            blocker = next(iter(blockers))
            old_placement = best[blocker]
            displaced = sessions[blocker]
            old_keys = set(conflict_keys(displaced, old_placement, draft=True))
            for alternative in domains[blocker]:
                alternate_keys = set(conflict_keys(displaced, alternative, draft=True))
                if alternate_keys.isdisjoint(keys) and all(
                    key not in ownership or ownership[key] == blocker for key in alternate_keys
                ):
                    for key in old_keys:
                        del ownership[key]
                    ownership.update(dict.fromkeys(alternate_keys, blocker))
                    ownership.update(dict.fromkeys(keys, index))
                    best[blocker] = alternative
                    best[index] = placement
                    stats.relocations += 1
                    break
            if best[index] is not None:
                break

    def repair(index, depth, locked, budget):
        session = sessions[index]
        for placement in domains[index]:
            if budget[0] <= 0:
                return False
            budget[0] -= 1
            stats.nodes += 1
            keys = set(conflict_keys(session, placement, draft=True))
            blockers = {ownership[key] for key in keys if key in ownership}
            if not blockers:
                best[index] = placement
                ownership.update(dict.fromkeys(keys, index))
                return True
            if not depth or len(blockers) != 1 or not locked.isdisjoint(blockers):
                continue
            displaced = next(iter(blockers))
            original = best[displaced]
            original_keys = set(conflict_keys(sessions[displaced], original, draft=True))
            for key in original_keys:
                del ownership[key]
            best[displaced] = None
            best[index] = placement
            ownership.update(dict.fromkeys(keys, index))
            if repair(displaced, depth - 1, locked | {index}, budget):
                stats.relocations += 1
                return True
            stats.backtracks += 1
            for key in keys:
                del ownership[key]
            ownership.update(dict.fromkeys(original_keys, displaced))
            best[displaced] = original
            best[index] = None
        return False

    # Skip extra search when every possible room period is already occupied. Otherwise,
    # try a bounded chain of two relocations to free a compatible time for this session.
    for index, session in enumerate(sessions):
        if best[index] is not None or not domains[index]:
            continue
        if not any(("room", placement.room, placement.day, slot) not in ownership
                   for placement in domains[index] for slot in placement.slots):
            continue
        repair(index, 2, set(), [2500])

    stats.assignments = score(best)[0]
    stats.seconds = round(monotonic() - start, 3)
    return best, stats
