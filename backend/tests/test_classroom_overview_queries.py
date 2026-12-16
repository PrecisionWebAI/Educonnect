"""The Classroom grid reads the school with a fixed number of queries.

It used to ask the database once per class-section for the class teacher (and the current
academic year each time): 60 sections cost ~200 round trips, 28 seconds against a hosted
database. These tests pin the shape - the cost must not grow with the number of rooms - and
that the bulk class-teacher read answers exactly like the per-room helper it replaced.
"""

import importlib
from datetime import date
from uuid import uuid4

from sqlalchemy import event
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

from app.core.schema import MODEL_MODULES
from app.domains.academic.classroom import repository
from app.domains.academic.classroom import service as classroom_service
from app.domains.academic.classroom.academics.models import (
    ClassName,
    Classroom,
    Section,
)
from app.domains.academic.classroom.students.promotion.class_teacher import (
    current_class_teacher_id,
)
from app.domains.admin.platform.models import School
from app.domains.admin.settings.models import AcademicYear
from app.domains.admin.users.models import User
from app.domains.people.staff.models import Employee


def _session() -> Session:
    for domain in MODEL_MODULES:
        importlib.import_module(f"app.domains.{domain}.models")
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    SQLModel.metadata.create_all(engine)
    session = Session(engine, expire_on_commit=False)
    school = School(name="Budget School", code="QB-0001", email="qb@test")
    session.add(school)
    session.commit()
    session.refresh(school)
    session.info["school_id"] = school.id
    session.add(
        AcademicYear(
            name="2026-27",
            start_date=date(2026, 4, 1),
            end_date=date(2027, 3, 31),
            is_current=True,
        )
    )
    session.commit()
    return session


def _teacher(session: Session, code: str) -> Employee:
    user = User(
        email=f"{uuid4().hex[:10]}@qb.test",
        full_name=f"Teacher {code}",
        hashed_password="x",
        is_active=True,
    )
    session.add(user)
    session.commit()
    session.refresh(user)
    employee = Employee(
        user_id=user.id,
        employee_code=code,
        department="Science",
        joining_date=date(2024, 6, 1),
    )
    session.add(employee)
    session.commit()
    session.refresh(employee)
    return employee


def _rooms(session: Session, count: int) -> list[Classroom]:
    klass = ClassName(classname=f"class {uuid4().hex[:4]}", level=5)
    session.add(klass)
    session.commit()
    session.refresh(klass)
    rooms: list[Classroom] = []
    for index in range(count):
        section = Section(section_name=chr(ord("A") + index))
        session.add(section)
        session.commit()
        session.refresh(section)
        teacher = _teacher(session, f"QB-{index:03d}")
        room = Classroom(
            class_id=klass.class_id,
            section_id=section.section_id,
            class_teacher_id=teacher.id,
        )
        session.add(room)
        session.commit()
        session.refresh(room)
        rooms.append(room)
    return rooms


def _count_queries(session: Session, work) -> int:
    counted = {"n": 0}

    def tick(*_args, **_kwargs) -> None:
        counted["n"] += 1

    engine = session.get_bind()
    event.listen(engine, "before_cursor_execute", tick)
    try:
        work()
    finally:
        event.remove(engine, "before_cursor_execute", tick)
    return counted["n"]


def test_the_grid_costs_the_same_for_two_rooms_and_for_twenty():
    small = _session()
    _rooms(small, 2)
    small_cost = _count_queries(small, lambda: classroom_service.overview(small))

    large = _session()
    _rooms(large, 20)
    large_cost = _count_queries(large, lambda: classroom_service.overview(large))

    assert large_cost == small_cost
    assert large_cost <= 40


def test_every_class_teacher_is_read_in_a_fixed_number_of_queries():
    session = _session()
    rooms = _rooms(session, 12)

    cost = _count_queries(
        session, lambda: repository.get_class_teachers_by_section(session)
    )

    assert cost <= 4
    assert len(repository.get_class_teachers_by_section(session)) == len(rooms)


def test_the_bulk_class_teacher_read_agrees_with_the_per_room_helper():
    session = _session()
    rooms = _rooms(session, 5)

    bulk = repository.get_class_teachers_by_section(session)

    for room in rooms:
        teacher_id = current_class_teacher_id(session, room.id)
        employee = session.get(Employee, teacher_id)
        user = session.get(User, employee.user_id)
        assert bulk[room.id] == user.full_name


def test_the_academic_year_is_read_once_per_request():
    from app.domains.admin.settings.academic_year_context import (
        current_academic_year,
    )

    session = _session()

    cost = _count_queries(
        session, lambda: [current_academic_year(session) for _ in range(25)]
    )

    assert cost == 1


def test_the_remembered_year_is_dropped_when_the_year_changes():
    from app.domains.admin.settings.academic_year_context import (
        current_academic_year,
    )

    session = _session()
    first = current_academic_year(session)
    assert first is not None

    first.is_current = False
    next_year = AcademicYear(
        name="2027-28",
        start_date=date(2027, 4, 1),
        end_date=date(2028, 3, 31),
        is_current=True,
    )
    session.add_all([first, next_year])
    session.commit()

    assert current_academic_year(session).name == "2027-28"
