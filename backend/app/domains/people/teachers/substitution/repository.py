"""Reads and writes behind the cover board.

Every query here is **set-shaped**: a day's timetable, a day's assignments, the
teachers of one subject, the names of the people involved. The board asks about
forty periods at once, and a query per period is how a screen that felt instant on
a laptop takes seconds against a hosted database.

The writes are deliberately small: `ensure_request` upserts the absence, and the
assignment itself is inserted by the service so the unique key can answer `409`.
"""

from datetime import date
from uuid import UUID

from sqlmodel import Session, select

from app.domains.academic.classroom.course.models import ClassroomSubject
from app.domains.academic.classroom.students.promotion.class_teacher import (
    class_teacher_rooms_for,
)
from app.domains.academic.classroom.timetable.models import DayOfWeek, TimetablePeriod
from app.domains.admin.settings import year_scope
from app.domains.auth.models import Role, UserRole
from app.domains.people.staff.models import Employee
from app.domains.people.teachers import labels
from app.domains.people.teachers.staff_attendance.models import StaffAttendanceRecord

from .models import ClassAttendanceAccess, SubstitutionAssignment, SubstitutionRequest


def weekday_key(on_date: date) -> DayOfWeek:
    """The timetable's own word for `on_date`'s weekday (`monday` ... `sunday`)."""
    return DayOfWeek(on_date.strftime("%A").lower())


# --- the timetable ----------------------------------------------------------


def periods_on_weekday(
    session: Session, day: DayOfWeek, employee_ids: list[UUID] | None = None
) -> list[TimetablePeriod]:
    """Every period on that weekday, oldest first - one query for the whole board.

    Narrowing to some teachers is what the board asks for; the clash check wants the
    whole school's day, because a candidate's clash is their own period in another
    room.
    """
    statement = year_scope.by_year_column(
        session,
        select(TimetablePeriod).where(TimetablePeriod.day_of_week == day),
        TimetablePeriod.academic_year_id,
        include_null=True,
    )
    if employee_ids is not None:
        if not employee_ids:
            return []
        statement = statement.where(TimetablePeriod.teacher_id.in_(employee_ids))
    return list(
        session.exec(
            statement.order_by(TimetablePeriod.start_time)  # type: ignore[arg-type]
        ).all()
    )


def period(session: Session, period_id: UUID) -> TimetablePeriod | None:
    """One slot by its own id."""
    return session.get(TimetablePeriod, period_id)


def teacher_pool(session: Session) -> list[UUID]:
    """Everyone who may be offered a cover: the active staff who hold a teaching role.

    Not "who is qualified" - any active teacher can take any subject, so the pool is
    the school's teachers and the engine's availability rules (leave, clashes, load)
    narrow it. What a teacher lists as able to teach (`employee.subject_tags`) only
    ranks them; it never removes them from the list.
    """
    return list(
        session.exec(
            select(Employee.id)
            .join(UserRole, UserRole.user_id == Employee.user_id)
            .join(Role, Role.id == UserRole.role_id)
            .where(
                Employee.left_on.is_(None),
                Employee.deactivated_at.is_(None),
                Role.codename.in_(list(labels.TEACHING_ROLES)),
            )
            .distinct()
        ).all()
    )


def subject_names(
    session: Session, classroom_subject_ids: list[UUID | None]
) -> dict[UUID, str]:
    """`{classroom_subject_id: name}` in one query."""
    wanted = [item for item in dict.fromkeys(classroom_subject_ids) if item]
    if not wanted:
        return {}
    rows = session.exec(
        select(ClassroomSubject.id, ClassroomSubject.name).where(
            ClassroomSubject.id.in_(wanted)
        )
    ).all()
    return dict(rows)


# --- people -----------------------------------------------------------------


def employees(session: Session, employee_ids: list[UUID]) -> dict[UUID, Employee]:
    """`{employee_id: Employee}` in one query."""
    wanted = [employee_id for employee_id in dict.fromkeys(employee_ids) if employee_id]
    if not wanted:
        return {}
    rows = session.exec(select(Employee).where(Employee.id.in_(wanted))).all()
    return {employee.id: employee for employee in rows}


def employees_by_user_ids(
    session: Session, user_ids: list[UUID]
) -> dict[UUID, Employee]:
    """`{user_id: Employee}` - leave is keyed by user, the timetable by employee."""
    wanted = [user_id for user_id in dict.fromkeys(user_ids) if user_id]
    if not wanted:
        return {}
    rows = session.exec(select(Employee).where(Employee.user_id.in_(wanted))).all()
    return {employee.user_id: employee for employee in rows if employee.user_id}


def register_absent(session: Session, on_date: date) -> set[UUID]:
    """Who the staff register marks **Absent** that day - away with no leave filed.

    The register is where an absence is first noticed (a call at 07:30, nobody at the
    gate), long before - or instead of - a leave request, so the cover board reads it too.
    One query for the whole school.
    """
    return set(
        session.exec(
            select(StaffAttendanceRecord.employee_id).where(
                StaffAttendanceRecord.date == on_date,
                StaffAttendanceRecord.status == labels.ABSENT,
            )
        ).all()
    )


# --- the two tables ---------------------------------------------------------


def assignments_on(session: Session, on_date: date) -> list[SubstitutionAssignment]:
    """Every cover arranged for one date."""
    return list(
        session.exec(
            select(SubstitutionAssignment).where(
                SubstitutionAssignment.on_date == on_date
            )
        ).all()
    )


def assignment(session: Session, assignment_id: UUID) -> SubstitutionAssignment | None:
    """One cover by its own id (`404` handled by the caller)."""
    return session.get(SubstitutionAssignment, assignment_id)


def assignments_for_employee(
    session: Session, employee_id: UUID, on_date: date
) -> list[SubstitutionAssignment]:
    """The covers *this* person is walking into that day (their own extra load)."""
    return list(
        session.exec(
            select(SubstitutionAssignment).where(
                SubstitutionAssignment.substitute_employee_id == employee_id,
                SubstitutionAssignment.on_date == on_date,
            )
        ).all()
    )


def request_on(
    session: Session, *, employee_id: UUID, on_date: date
) -> SubstitutionRequest | None:
    """The absence row for this person on this day, if one has been written."""
    return session.exec(
        select(SubstitutionRequest).where(
            SubstitutionRequest.employee_id == employee_id,
            SubstitutionRequest.on_date == on_date,
        )
    ).first()


def requests_on(session: Session, on_date: date) -> list[SubstitutionRequest]:
    """Every written absence for one date."""
    return list(
        session.exec(
            select(SubstitutionRequest).where(SubstitutionRequest.on_date == on_date)
        ).all()
    )


def ensure_request(
    session: Session,
    *,
    employee_id: UUID,
    on_date: date,
    reason: str,
    note: str | None,
    leave_request_id: UUID | None,
    user_id: UUID | None,
) -> SubstitutionRequest:
    """The absence row, created on the first cover arranged for it.

    Created here rather than on the board's `GET`: a read must not write, and the
    board can say everything it needs from the leave itself. The row appears when
    somebody actually arranges cover, which is the moment "why" stops being derivable
    (a leave can later be edited; a training day never had a leave row).
    """
    row = request_on(session, employee_id=employee_id, on_date=on_date)
    if row is None:
        row = SubstitutionRequest(
            employee_id=employee_id,
            on_date=on_date,
            reason=reason,
            note=note,
            leave_request_id=leave_request_id,
            created_by_user_id=user_id,
        )
    else:
        # The reason may have been a placeholder ("Leave") before the leave was
        # approved; the latest statement of it wins.
        row.reason = reason or row.reason
        row.note = note if note is not None else row.note
        row.leave_request_id = leave_request_id or row.leave_request_id
    session.add(row)
    return row


# --- class attendance access -------------------------------------------------


def rooms_of_class_teachers(
    session: Session, employee_ids: list[UUID]
) -> dict[UUID, list[UUID]]:
    """`{class teacher employee id: [class-section ids]}` - the rooms each one runs this year."""
    if not employee_ids:
        return {}
    return class_teacher_rooms_for(session, employee_ids)


def class_teacher_ids(session: Session) -> set[UUID]:
    """Everybody who is the class teacher of at least one class-section this year."""
    return set(class_teacher_rooms_for(session))


def accesses_on(session: Session, on_date: date) -> list[ClassAttendanceAccess]:
    """Every class-attendance hand-over arranged for one date."""
    return list(
        session.exec(
            select(ClassAttendanceAccess).where(
                ClassAttendanceAccess.on_date == on_date
            )
        ).all()
    )


def access(session: Session, access_id: UUID) -> ClassAttendanceAccess | None:
    """One hand-over by its own id."""
    return session.get(ClassAttendanceAccess, access_id)


def access_for(
    session: Session, classroom_id: UUID, on_date: date
) -> ClassAttendanceAccess | None:
    """The hand-over for this class-section on this day, if there is one."""
    return session.exec(
        select(ClassAttendanceAccess).where(
            ClassAttendanceAccess.classroom_id == classroom_id,
            ClassAttendanceAccess.on_date == on_date,
        )
    ).first()
