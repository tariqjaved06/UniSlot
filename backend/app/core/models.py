from dataclasses import dataclass


@dataclass(frozen=True)
class Room:
    code: str
    kind: str
    capacity: int | None
    verified: bool
    stations: int | None = None

    @property
    def effective_capacity(self) -> int | None:
        available = [value for value in (self.capacity, self.stations if self.kind == "lab" else None)
                     if value is not None]
        return min(available, default=None)


@dataclass(frozen=True)
class Session:
    offering_id: int
    number: int
    course_id: int
    course_code: str
    component: str
    teacher_id: int | None
    sections: tuple[int, ...]
    section_codes: tuple[str, ...]
    enrollment: int | None
    duration: int
    lab_group: int = 1
    lab_groups: int = 1
    room_kind: str | None = None
    blocked_days: frozenset[str] = frozenset()


@dataclass(frozen=True)
class Placement:
    day: str
    slots: tuple[int, ...]
    room: str


@dataclass
class Problem:
    sessions: list[Session]
    rooms: list[Room]
    slots: dict[str, set[int]]
    lab_rooms: dict[int, set[str]]
    teacher_blocks: set[tuple[int, str, int]]
    room_blocks: set[tuple[str, str, int]]


class ScheduleError(Exception):
    pass
