"""Queries behind the Dashboard screens that used to answer with fixtures.

The main board returned invented KPIs ("1,284 students", "93.1% attendance",
"17 pending approvals"), a fixed attendance trend, class report, upcoming list
and three notices. All of that is now read from the real tables:

  * Total Students        - `Student`
  * Total Staff           - `employee` (on the roll: not left, not deactivated)
  * Today's Attendance    - `attendancerecord` (today's present / total)
  * Fees Collected        - `feetransaction`
  * Pending Fees          - students who owe more than they have paid
  * Notices               - `notification` (the signed-in user's own)

The trend / class-report / upcoming panels have no source table yet, so they
return empty lists instead of invented rows - an empty chart beats a fake one.
"""

import math
from datetime import date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import case, func
from sqlmodel import Session, select

from app.core.formatting import stamp
from app.domains.academic.classroom.academics.models import (
    ClassName,
    Classroom,
    Section,
)
from app.domains.academic.classroom.attendance.models import (
    AttendanceRecord,
    AttendanceStatus,
)
from app.domains.academic.classroom.labels import labels_by_section
from app.domains.academic.classroom.students.models import Student
from app.domains.admin.settings import year_scope
from app.domains.admin.users.models import User
from app.domains.finance.fees.models import FeeTransaction
from app.domains.main.notifications.models import Notification
from app.domains.operations.fees_structure.models import FeeStructure
from app.domains.people.staff.models import Employee
from app.domains.services.leave.models import LeaveRequest
from app.domains.services.tickets.models import SupportTicket

from .schemas import (
    AccountantSummary,
    ApprovalItem,
    ChildSummary,
    ClassAttendanceItem,
    ClassAttendanceStat,
    ClassCollectionItem,
    CourseCompletionItem,
    DashboardData,
    FeeCollectionOverview,
    FeeDueItem,
    HomeworkStatusItem,
    Kpi,
    MeetingReminderItem,
    NoticeItem,
    OperationsBoard,
    SectionToppers,
    StaffAttendanceOverview,
    StaffAttendanceSummary,
    StudentPortalData,
    SubjectLeaveItem,
    SubjectPerf,
    TeacherWorkloadItem,
    TodayClassItem,
    TopStudentItem,
    TopStudents,
    TrendItem,
    UpcomingItem,
)


def _count(session: Session, model) -> int:
    return session.exec(select(func.count()).select_from(model)).one()


def _staff_on_the_roll(session: Session) -> int:
    """Everybody currently on the school's staff roll - teaching or not.

    Somebody who has left, or whose login was deactivated, is history and not counted.
    """
    return session.exec(
        select(func.count())
        .select_from(Employee)
        .where(Employee.left_on.is_(None), Employee.deactivated_at.is_(None))
    ).one()


def _fee_dues(session: Session, today: date) -> list[FeeDueItem]:
    """Students who owe fees, the longest-overdue first.

    **What is owed so far** is read from the *published* (`Active`) fee heads of the
    student's class for the current year, counted up to today: a monthly head once for
    every month since the session began, a term head once for every four months begun,
    a yearly or one-time head once. What the student has paid is the sum of their
    recorded payments. Only students placed in a class can owe (the fee card is the
    class's); a `Draft` card is not yet a bill.

    **Months pending** is the shortfall in months of the class's fees: the amount still
    due divided by the class's monthly rate (a year of fees / 12), rounded up and never
    more than the months elapsed. It is an estimate - payments are not tied to a month.
    """
    bounds = year_scope.year_bounds(session)
    months = 1
    if bounds is not None:
        start = bounds[0]
        months = max(
            1, min(12, (today.year - start.year) * 12 + today.month - start.month + 1)
        )

    due_by_class: dict = {}
    yearly_by_class: dict = {}
    for class_id, frequency, amount in session.exec(
        year_scope.by_year_column(
            session,
            select(
                FeeStructure.class_id, FeeStructure.frequency, FeeStructure.amount
            ).where(FeeStructure.status == "Active"),
            FeeStructure.academic_year_id,
            include_null=True,
        )
    ).all():
        amount = float(amount or 0)
        if frequency == "monthly":
            due, per_year = amount * months, amount * 12
        elif frequency == "term":
            due, per_year = amount * (-(-months // 4)), amount * 3
        else:
            due, per_year = amount, amount
        due_by_class[class_id] = due_by_class.get(class_id, 0.0) + due
        yearly_by_class[class_id] = yearly_by_class.get(class_id, 0.0) + per_year
    if not due_by_class:
        return []

    paid_by_student = {
        student_id: float(amount or 0)
        for student_id, amount in session.exec(
            select(
                FeeTransaction.student_id, func.sum(FeeTransaction.amount_paid)
            ).group_by(FeeTransaction.student_id)
        ).all()
    }
    students = session.exec(
        select(Student.id, Student.full_name, Classroom.id, Classroom.class_id)
        .join(Classroom, Classroom.id == Student.classroom_id)
        .where(Student.classroom_id.is_not(None))
    ).all()
    labels = labels_by_section(session, [room_id for _, _, room_id, _ in students])

    items: list[FeeDueItem] = []
    for student_id, name, room_id, class_id in students:
        pending = due_by_class.get(class_id, 0.0) - paid_by_student.get(student_id, 0.0)
        if pending <= 0.005:
            continue
        monthly_rate = yearly_by_class.get(class_id, 0.0) / 12
        behind = (
            min(months, max(1, math.ceil(pending / monthly_rate)))
            if monthly_rate
            else 1
        )
        items.append(
            FeeDueItem(
                name=name or "Student",
                className=labels.get(room_id, ""),
                months=behind,
                amount=round(pending, 2),
            )
        )
    return sorted(items, key=lambda i: (-i.months, -i.amount, i.name.lower()))


def _fee_collection(session: Session, today: date) -> FeeCollectionOverview:
    """Fees collected per class-section, this month and this session, biggest first."""
    bounds = year_scope.year_bounds(session)
    year_start = bounds[0] if bounds is not None else date(today.year, 1, 1)

    def since(start: date) -> list[ClassCollectionItem]:
        rows = session.exec(
            select(Student.classroom_id, func.sum(FeeTransaction.amount_paid))
            .join(Student, Student.id == FeeTransaction.student_id)
            .where(
                FeeTransaction.date >= start,
                FeeTransaction.date <= today,
                Student.classroom_id.is_not(None),
            )
            .group_by(Student.classroom_id)
        ).all()
        names = labels_by_section(session, [room_id for room_id, _ in rows])
        items = [
            ClassCollectionItem(
                className=names.get(room_id, "Class"), amount=float(total or 0)
            )
            for room_id, total in rows
            if total
        ]
        return sorted(items, key=lambda i: (-i.amount, i.className))

    return FeeCollectionOverview(
        month=since(today.replace(day=1)), year=since(year_start)
    )


def _course_completion(session: Session) -> list[CourseCompletionItem]:
    """Every class-section's syllabus completion, highest first.

    The same number the Classroom card's Course line shows: the average, over the
    section's subjects that have a chapter plan, of chapters done / chapters planned.
    """
    from app.domains.academic.classroom.course import completion

    averages = completion.subject_average_by_section(session)
    names = labels_by_section(session, list(averages))
    items = [
        CourseCompletionItem(
            className=names.get(room_id, "Class"),
            percent=round(percent, 1),
            subjects=count,
        )
        for room_id, (percent, count) in averages.items()
    ]
    return sorted(items, key=lambda i: (-i.percent, i.className))


def _top_students(session: Session) -> TopStudents | None:
    """Ranks 1-3 of every class-section, in that section's latest *school exam* with marks.

    A school exam is a unit test, periodic test, mid-term, half-yearly... - not a teacher's
    class test (`exam_type = class_test`). Sections do not always sit the same exam, so
    each section is ranked in the newest school exam **it** has marks for, and its card
    row says which one.

    A student's score is their total over that exam's papers as a share of the papers'
    maximum; an absent paper is skipped (an absence is not a zero), and a student who sat
    nothing is not ranked. Ranks are competition ranks inside the section (`1, 1, 3`), so a
    tie shares the place - the same rule as the exam result sheet.
    """
    from app.domains.academic.classroom.exams.models import Exam, ExamPaper, Mark
    from app.domains.academic.classroom.exams.plan import grades

    exams = {
        exam.id: exam
        for exam in session.exec(
            select(Exam).where(
                Exam.archived_at.is_(None),
                func.coalesce(Exam.exam_type, "") != "class_test",
            )
        ).all()
    }
    if not exams:
        return None

    # {(exam, student): [obtained, out of]} over every scored, non-absent paper.
    totals: dict = {}
    for exam_id, student_id, obtained, maximum in session.exec(
        select(
            ExamPaper.exam_id, Mark.student_id, Mark.marks_obtained, ExamPaper.max_marks
        )
        .join(ExamPaper, ExamPaper.id == Mark.exam_paper_id)
        .where(
            ExamPaper.exam_id.in_(list(exams)),
            Mark.marks_obtained.is_not(None),
            Mark.is_absent.is_(False),
        )
    ).all():
        got, out_of = totals.get((exam_id, student_id), (0.0, 0.0))
        totals[(exam_id, student_id)] = (
            got + float(obtained),
            out_of + float(maximum or 0),
        )
    if not totals:
        return None

    student_ids = {student_id for _, student_id in totals}
    students = {
        row.id: row
        for row in session.exec(
            select(Student).where(Student.id.in_(list(student_ids)))
        ).all()
    }

    def recency(exam_id):
        exam = exams[exam_id]
        return (
            exam.end_date or exam.start_date or exam.created_at.date(),
            exam.created_at,
        )

    # {room: {exam: {student: percent}}}
    by_room: dict = {}
    for (exam_id, student_id), (got, out_of) in totals.items():
        student = students.get(student_id)
        if student is None or student.classroom_id is None or not out_of:
            continue
        by_room.setdefault(student.classroom_id, {}).setdefault(exam_id, {})[
            student_id
        ] = Decimal(str(round(got * 100 / out_of, 2)))
    if not by_room:
        return None
    labels = labels_by_section(session, list(by_room))

    ranked: list = []
    for room_id, per_exam in by_room.items():
        exam_id = max(per_exam, key=recency)
        scores = per_exam[exam_id]
        ranks = grades.competition_ranks(scores)
        podium = sorted(
            (sid for sid, rank in ranks.items() if rank <= 3),
            key=lambda sid: (ranks[sid], students[sid].full_name or ""),
        )
        ranked.append(
            (
                room_id,
                SectionToppers(
                    className=labels.get(room_id, "Class"),
                    examName=exams[exam_id].name,
                    students=[
                        TopStudentItem(
                            rank=ranks[sid],
                            name=students[sid].full_name
                            or students[sid].student_first_name
                            or "Student",
                            percent=float(scores[sid]),
                        )
                        for sid in podium
                    ],
                ),
            )
        )

    # Smallest class first (by the class `level`, not the name: as text "Class 10" < "Class 2").
    order = {
        room_id: (level or 0, section_name or "")
        for room_id, level, section_name in session.exec(
            select(Classroom.id, ClassName.level, Section.section_name)
            .join(ClassName, ClassName.class_id == Classroom.class_id)
            .join(Section, Section.section_id == Classroom.section_id)
            .where(Classroom.id.in_(list(by_room)))
        ).all()
    }
    ranked.sort(key=lambda pair: order.get(pair[0], (999, "")))
    return TopStudents(examName="", sections=[section for _, section in ranked])


def _fmt_day(day: date) -> str:
    return f"{day.day} {day.strftime('%b %Y')}"


def _upcoming(session: Session, today: date, limit: int = 5) -> list[UpcomingItem]:
    """School exams first, then the other events; events alone when no exam is coming.

    * **Exams** - school exams only (unit test, mid-term, half-yearly...), not a teacher's
      class test, that have not finished yet, soonest first.
    * **Events** - the school calendar's holidays and festivals, scheduled meetings and
      approved staff leaves, soonest first. They fill whatever room the exams leave in the list.
    """
    from app.domains.academic.classroom.exams.models import Exam
    from app.domains.admin.settings.models import Holiday
    from app.domains.services.meetings.models import Meeting

    exams = session.exec(
        select(Exam)
        .where(
            Exam.archived_at.is_(None),
            func.coalesce(Exam.exam_type, "") != "class_test",
            func.coalesce(Exam.end_date, Exam.start_date) >= today,
        )
        .order_by(func.coalesce(Exam.start_date, Exam.end_date), Exam.name)
        .limit(limit)
    ).all()
    class_names = dict(
        session.exec(
            select(ClassName.class_id, ClassName.classname).where(
                ClassName.class_id.in_([e.class_id for e in exams if e.class_id])
            )
        ).all()
    )
    rooms = labels_by_section(
        session, [e.classroom_id for e in exams if e.classroom_id]
    )
    items = [
        UpcomingItem(
            title=exam.name,
            when=_fmt_day(
                exam.start_date
                if exam.start_date and exam.start_date >= today
                else exam.end_date or today
            ),
            type="Exam",
            detail=(
                rooms.get(exam.classroom_id, "")
                or class_names.get(exam.class_id, "")
                or "All Classes"
            ),
        )
        for exam in exams
    ]

    events: list[tuple[date, UpcomingItem]] = []
    for holiday in session.exec(
        select(Holiday)
        .where(func.coalesce(Holiday.end_date, Holiday.on_date) >= today)
        .order_by(Holiday.on_date)
        .limit(limit)
    ).all():
        first = max(holiday.on_date, today)
        events.append(
            (
                first,
                UpcomingItem(
                    title=holiday.name,
                    when=_fmt_day(first),
                    type="Holiday",
                    detail="School Event",
                ),
            )
        )
    for meeting in session.exec(
        select(Meeting)
        .where(Meeting.meeting_date >= today, Meeting.status != "Done")
        .order_by(Meeting.meeting_date)
        .limit(limit)
    ).all():
        events.append(
            (
                meeting.meeting_date,
                UpcomingItem(
                    title=meeting.title,
                    when=_fmt_day(meeting.meeting_date),
                    type="Meeting",
                    detail=meeting.with_whom or "Meeting",
                ),
            )
        )
    for leave, name in session.exec(
        select(LeaveRequest, User.full_name)
        .join(User, User.id == LeaveRequest.requester_user_id)
        .where(
            LeaveRequest.student_id.is_(None),
            LeaveRequest.status == "Approved",
            LeaveRequest.to_date >= today,
        )
        .order_by(LeaveRequest.from_date)
        .limit(limit)
    ).all():
        first = max(leave.from_date, today)
        events.append(
            (
                first,
                UpcomingItem(
                    title=f"{name or 'Staff'} on leave",
                    when=_fmt_day(first),
                    type="Leave",
                    detail="Staff Leave"
                    if leave.from_date == leave.to_date
                    else f"Till {_fmt_day(leave.to_date)}",
                ),
            )
        )
    events.sort(key=lambda pair: pair[0])
    items.extend(item for _, item in events)
    return items[:limit]


def _attendance_by_class(session: Session, today: date) -> list[ClassAttendanceItem]:
    """Today's attendance % for every class-section that has a register today."""
    present = case(
        (
            AttendanceRecord.status.in_(
                [AttendanceStatus.present, AttendanceStatus.half_day]
            ),
            1,
        ),
        else_=0,
    )
    rows = session.exec(
        select(AttendanceRecord.classroom_id, func.count(), func.sum(present))
        .where(AttendanceRecord.date == today)
        .group_by(AttendanceRecord.classroom_id)
    ).all()
    names = labels_by_section(session, [room_id for room_id, _, _ in rows])
    items = [
        ClassAttendanceItem(
            name=names.get(room_id, "Class"),
            present=int(present_n or 0),
            total=int(total),
            percent=round(int(present_n or 0) / total * 100, 1),
        )
        for room_id, total, present_n in rows
        if total
    ]
    return sorted(items, key=lambda item: item.name)


def _staff_attendance(
    session: Session, user: User, today: date
) -> StaffAttendanceOverview:
    """Today's staff register, for everybody and for teachers only.

    Read from the staff-attendance register itself, so the card can never disagree with
    it: half-days count as present, an approved leave is "leave", and a day the school
    is closed shows nobody as absent.
    """
    from app.domains.people.teachers.staff_attendance import service as staff_register

    def summary(kind: str | None) -> StaffAttendanceSummary:
        day = staff_register.register(session, on_date=today, user=user, kind=kind)
        return StaffAttendanceSummary(
            total=day.total,
            present=day.present + day.half_day,
            absent=day.absent,
            leave=day.on_leave if day.is_open else 0,
            percent=day.percent,
        )

    return StaffAttendanceOverview(all=summary(None), teachers=summary("teacher"))


def _teacher_workload(session: Session, user: User) -> list[TeacherWorkloadItem]:
    """Every teacher's periods in the week, busiest first (the Workload tab's number)."""
    from fastapi import HTTPException

    from app.domains.academic.classroom.course import teacher_course

    try:
        rows = teacher_course.teacher_list(session, user, limit=200)
    except HTTPException:
        return []
    return [
        TeacherWorkloadItem(
            name=row.name,
            periods=row.periods_per_week,
            loadPercent=row.load_percent,
            band=row.load_band,
        )
        for row in sorted(rows, key=lambda r: (-r.periods_per_week, r.name.lower()))
    ]


def _greeting() -> str:
    hour = datetime.now().hour
    return (
        "Good morning"
        if hour < 12
        else "Good afternoon"
        if hour < 17
        else "Good evening"
    )


def _attendance_trend(session: Session, today: date, days: int = 7) -> list[TrendItem]:
    """% present for each of the last `days` days that have a register (empty days skipped)."""
    since = today - timedelta(days=days - 1)
    rows = session.exec(
        select(AttendanceRecord.date, AttendanceRecord.status).where(
            AttendanceRecord.date >= since, AttendanceRecord.date <= today
        )
    ).all()
    counted: dict[date, list[int]] = {}
    for day, status in rows:
        total_present = counted.setdefault(day, [0, 0])
        total_present[0] += 1
        if status in (AttendanceStatus.present, AttendanceStatus.half_day):
            total_present[1] += 1
    return [
        TrendItem(label=day.strftime("%a"), value=round(present / total * 100, 1))
        for day, (total, present) in sorted(counted.items())
    ]


def dashboard_data(session: Session, user: User) -> DashboardData:
    total_students = _count(session, Student)

    today = date.today()
    total_today = session.exec(
        select(func.count())
        .select_from(AttendanceRecord)
        .where(AttendanceRecord.date == today)
    ).one()
    present_today = session.exec(
        select(func.count())
        .select_from(AttendanceRecord)
        .where(
            AttendanceRecord.date == today,
            AttendanceRecord.status.in_(
                [AttendanceStatus.present, AttendanceStatus.half_day]
            ),
        )
    ).one()
    attendance_pct = (present_today / total_today * 100) if total_today else 0.0

    fees_collected = session.exec(
        select(func.coalesce(func.sum(FeeTransaction.amount_paid), 0.0))
    ).one()

    total_staff = _staff_on_the_roll(session)
    fee_dues = _fee_dues(session, today)
    pending_fees = len(fee_dues)

    trend = _attendance_trend(session, today)

    notices = [
        NoticeItem(title=n.title, body=n.body, time=stamp(n.created_at))
        for n in session.exec(
            select(Notification)
            .where(Notification.user_id == user.id)
            .order_by(Notification.created_at.desc())
        ).all()
    ]

    return DashboardData(
        greeting=_greeting(),
        kpis=[
            Kpi(
                label="Total Students",
                value=str(total_students),
                delta=0.0,
                icon="students",
                hint="Students on the roll",
            ),
            Kpi(
                label="Total Staff",
                value=str(total_staff),
                delta=0.0,
                icon="staff",
                hint="Active staff members",
            ),
            Kpi(
                label="Today's Attendance",
                value=f"{attendance_pct:.1f}%",
                delta=0.0,
                icon="attendance",
                hint="Present today",
            ),
            Kpi(
                label="Fees Collected",
                value=f"₹{fees_collected:,.0f}",
                delta=0.0,
                icon="fees",
                hint="Collected so far",
            ),
            Kpi(
                label="Pending Fees",
                value=str(pending_fees),
                delta=0.0,
                icon="fees",
                hint="Students with dues",
            ),
        ],
        attendanceTrend=trend,
        classReport=[],
        attendanceByClass=_attendance_by_class(session, today),
        staffAttendance=_staff_attendance(session, user, today),
        teacherWorkload=_teacher_workload(session, user),
        feeDues=fee_dues,
        feeCollection=_fee_collection(session, today),
        courseCompletion=_course_completion(session),
        topStudents=_top_students(session),
        upcoming=_upcoming(session, today),
        notices=notices,
    )


def approvals(session: Session) -> list[ApprovalItem]:
    """Pending leave requests + open tickets become the approvals feed."""
    items: list[ApprovalItem] = []
    for request in session.exec(
        select(LeaveRequest)
        .where(LeaveRequest.status == "Pending", LeaveRequest.student_id != None)
        .order_by(LeaveRequest.created_at.desc())
    ).all():
        requester = session.get(User, request.requester_user_id)
        name = requester.full_name if requester else "—"
        items.append(
            ApprovalItem(
                id=request.id,
                kind="Leave",
                summary=f"{name} - {request.leave_type} leave",
                requester=name,
                time=stamp(request.created_at),
            )
        )
    for ticket in session.exec(
        select(SupportTicket)
        .where(SupportTicket.status == "Open")
        .order_by(SupportTicket.created_at.desc())
    ).all():
        reporter = session.get(User, ticket.reporter_user_id)
        name = reporter.full_name if reporter else "—"
        items.append(
            ApprovalItem(
                id=ticket.id,
                kind="Ticket",
                summary=ticket.subject,
                requester=name,
                time=stamp(ticket.created_at),
            )
        )
    return items


def subject_leaves(session: Session) -> list[SubjectLeaveItem]:
    """Student leaves shown against the subject/class leave board."""
    items: list[SubjectLeaveItem] = []
    for request in session.exec(
        select(LeaveRequest)
        .where(LeaveRequest.student_id != None)
        .order_by(LeaveRequest.from_date.desc())
    ).all():
        student = session.get(Student, request.student_id)
        user = (
            session.get(User, student.user_id)
            if (student and student.user_id)
            else None
        )
        items.append(
            SubjectLeaveItem(
                id=request.id,
                student=user.full_name if user else "—",
                type=request.leave_type,
                range=f"{request.from_date.strftime('%d %b')} - {request.to_date.strftime('%d %b')}",
            )
        )
    return items


def accountant_summary(session: Session) -> AccountantSummary:
    """Fees and payroll figures for the accountant's board."""
    today = date.today()
    month_start = today.replace(day=1)
    next_month = (month_start + timedelta(days=32)).replace(day=1)

    collected_today = session.exec(
        select(func.coalesce(func.sum(FeeTransaction.amount_paid), 0.0)).where(
            FeeTransaction.date == today
        )
    ).one()
    collected_month = session.exec(
        select(func.coalesce(func.sum(FeeTransaction.amount_paid), 0.0)).where(
            FeeTransaction.date >= month_start, FeeTransaction.date < next_month
        )
    ).one()

    pending_dues = session.exec(
        select(func.count())
        .select_from(SupportTicket)
        .where(SupportTicket.category == "Accounts")
    ).one()

    from app.domains.operations.salary.models import SalaryPayment

    payroll_processing = session.exec(
        select(func.count())
        .select_from(SalaryPayment)
        .where(SalaryPayment.status == "Processing")
    ).one()

    return AccountantSummary(
        collectedToday=f"₹{collected_today:,.0f}",
        collectedMonth=f"₹{collected_month:,.0f}",
        pendingDues=pending_dues,
        payrollRun=f"Processing ({payroll_processing})"
        if payroll_processing
        else "None in progress",
    )


def operations_board(session: Session) -> OperationsBoard:
    """Live operations counts + upcoming meetings."""
    from app.domains.academic.classroom.academics.models import SubjectTeacher
    from app.domains.academic.classroom.course.models import ClassroomSubject
    from app.domains.people.staff.models import Employee
    from app.domains.services.meetings.models import Meeting

    from .schemas import OperationsBoard

    teachers_total = session.exec(select(func.count()).select_from(Employee)).one()
    running_classes = session.exec(
        select(func.count(func.distinct(ClassroomSubject.classroom_id))).join(
            SubjectTeacher, SubjectTeacher.classroom_subject_id == ClassroomSubject.id
        )
    ).one()
    upcoming = [
        {
            "title": m.title,
            "when": f"{m.meeting_date.strftime('%d %b')} {m.meeting_time}",
        }
        for m in session.exec(select(Meeting).order_by(Meeting.meeting_date)).all()
    ]
    return OperationsBoard(
        runningClasses=int(running_classes),
        presentTeachers=0,  # no staff-attendance table yet
        teachersTotal=int(teachers_total),
        substitutes=0,  # no substitution table yet
        upcomingEvents=upcoming,
    )


def class_attendance(session: Session) -> list[ClassAttendanceStat]:
    """Today's present/total per class-section, from real attendance rows."""
    from app.domains.academic.classroom.academics.models import (
        ClassName,
        Classroom,
        Section,
    )

    from .schemas import ClassAttendanceStat

    today = date.today()
    totals = session.exec(
        select(AttendanceRecord.classroom_id, func.count())
        .where(AttendanceRecord.date == today)
        .group_by(AttendanceRecord.classroom_id)
    ).all()
    presents = {
        row[0]: int(row[1])
        for row in session.exec(
            select(AttendanceRecord.classroom_id, func.count())
            .where(
                AttendanceRecord.date == today,
                AttendanceRecord.status.in_(
                    [AttendanceStatus.present, AttendanceStatus.half_day]
                ),
            )
            .group_by(AttendanceRecord.classroom_id)
        ).all()
    }

    result: list[ClassAttendanceStat] = []
    for index, (section_id, total) in enumerate(totals, start=1):
        section = session.get(Classroom, section_id) if section_id else None
        classroom = session.get(ClassName, section.class_id) if section else None
        letter = session.get(Section, section.section_id) if section else None
        name = classroom.classname if classroom else ""
        if letter:
            name = f"{name}-{letter.section_name}"
        result.append(
            ClassAttendanceStat(
                id=str(section_id or index),
                name=name,
                present=presents.get(section_id, 0),
                total=int(total),
            )
        )
    return result


def subject_perf(session: Session) -> list[SubjectPerf]:
    """Subject performance is read per section subject, never rolled up by name across the
    school - and there is no school-wide subject any more to roll up. Until a screen asks
    for one section's figures this stays empty rather than inventing a school-wide number."""
    return []


def today_classes(session: Session) -> list[TodayClassItem]:
    """Today's periods, from the timetable."""
    from app.domains.academic.classroom.academics.models import (
        ClassName,
        Classroom,
        Section,
    )
    from app.domains.academic.classroom.course.models import ClassroomSubject
    from app.domains.academic.classroom.timetable.models import TimetablePeriod

    from .schemas import TodayClassItem

    today_name = date.today().strftime("%A").lower()
    periods = session.exec(
        select(TimetablePeriod).order_by(TimetablePeriod.start_time)
    ).all()

    items: list[TodayClassItem] = []
    for period in periods:
        if period.day_of_week.value != today_name:
            continue
        section = (
            session.get(Classroom, period.classroom_id) if period.classroom_id else None
        )
        classroom = session.get(ClassName, section.class_id) if section else None
        letter = session.get(Section, section.section_id) if section else None
        subject = session.get(ClassroomSubject, period.classroom_subject_id)
        class_name = classroom.classname if classroom else ""
        if letter:
            class_name = f"{class_name}-{letter.section_name}"
        items.append(
            TodayClassItem(
                id=period.id,
                subject=subject.name if subject else "",
                className=class_name,
                period=f"{period.start_time.strftime('%H:%M')}",
                room=period.room or "",
            )
        )
    return items


def homework_status(session: Session) -> list[HomeworkStatusItem]:
    """Assigned vs submitted per class+subject, from homework tables."""
    from app.domains.academic.classroom.academics.models import (
        ClassName,
        Classroom,
        Section,
    )
    from app.domains.academic.classroom.course.models import ClassroomSubject
    from app.domains.academic.classroom.homework.models import (
        HomeworkAssignment,
        HomeworkSubmission,
    )
    from app.domains.academic.classroom.students.models import Student

    from .schemas import HomeworkStatusItem

    items: list[HomeworkStatusItem] = []
    for homework in session.exec(select(HomeworkAssignment)).all():
        section = (
            session.get(Classroom, homework.classroom_id)
            if homework.classroom_id
            else None
        )
        classroom = session.get(ClassName, section.class_id) if section else None
        letter = session.get(Section, section.section_id) if section else None
        subject = session.get(ClassroomSubject, homework.classroom_subject_id)
        class_name = classroom.classname if classroom else ""
        if letter:
            class_name = f"{class_name}-{letter.section_name}"
        assigned = session.exec(
            select(func.count())
            .select_from(Student)
            .where(Student.classroom_id == homework.classroom_id)
        ).one()
        submitted = session.exec(
            select(func.count())
            .select_from(HomeworkSubmission)
            .where(HomeworkSubmission.homework_id == homework.id)
        ).one()
        items.append(
            HomeworkStatusItem(
                className=class_name,
                subject=subject.name if subject else "",
                assigned=int(assigned),
                submitted=int(submitted),
            )
        )
    return items


def meeting_reminders(session: Session) -> list[MeetingReminderItem]:
    """Meetings shown as reminders (the person + time)."""
    from app.domains.services.meetings.models import Meeting

    from .schemas import MeetingReminderItem

    return [
        MeetingReminderItem(
            id=m.id,
            parent=m.with_whom,
            time=f"{m.meeting_date.strftime('%d %b')} {m.meeting_time}",
        )
        for m in session.exec(select(Meeting).order_by(Meeting.meeting_date)).all()
    ]


def student_portal(session: Session, user: User) -> StudentPortalData:
    """The signed-in student's own portal, from their real rows."""
    from app.domains.academic.classroom.academics.models import (
        ClassName,
        Classroom,
        Section,
    )
    from app.domains.academic.classroom.course.models import ClassroomSubject
    from app.domains.academic.classroom.homework.models import (
        HomeworkAssignment,
        HomeworkSubmission,
    )
    from app.domains.academic.classroom.timetable.models import TimetablePeriod
    from app.domains.services.leave.models import LeaveRequest
    from app.domains.services.tickets.models import SupportTicket

    from .schemas import StudentHomeworkItem, StudentPortalData, TodayClassItem

    student = session.exec(select(Student).where(Student.user_id == user.id)).first()
    if student is None:
        return StudentPortalData(
            name="",
            className="",
            section="",
            attendancePct=0,
            avgMarks=0,
            rank=0,
            todaySchedule=[],
            homework=[],
            recentGrades=[],
            leaves=[],
            tickets=[],
        )

    section = (
        session.get(Classroom, student.classroom_id) if student.classroom_id else None
    )
    classroom = session.get(ClassName, section.class_id) if section else None
    letter = session.get(Section, section.section_id) if section else None

    total_att = session.exec(
        select(func.count())
        .select_from(AttendanceRecord)
        .where(AttendanceRecord.student_id == student.id)
    ).one()
    present_att = session.exec(
        select(func.count())
        .select_from(AttendanceRecord)
        .where(
            AttendanceRecord.student_id == student.id,
            AttendanceRecord.status.in_(
                [AttendanceStatus.present, AttendanceStatus.half_day]
            ),
        )
    ).one()
    attendance_pct = (present_att / total_att * 100) if total_att else 0.0

    today_name = date.today().strftime("%A").lower()
    schedule: list[TodayClassItem] = []
    for period in session.exec(
        select(TimetablePeriod).order_by(TimetablePeriod.start_time)
    ).all():
        if (
            period.day_of_week.value != today_name
            or period.classroom_id != student.classroom_id
        ):
            continue
        subject = session.get(ClassroomSubject, period.classroom_subject_id)
        class_name = (classroom.classname if classroom else "") + (
            f"-{letter.section_name}" if letter else ""
        )
        schedule.append(
            TodayClassItem(
                id=period.id,
                subject=subject.name if subject else "",
                className=class_name,
                period=f"{period.start_time.strftime('%H:%M')}",
                room=period.room or "",
            )
        )

    homework: list[StudentHomeworkItem] = []
    for hw in session.exec(
        select(HomeworkAssignment).where(
            HomeworkAssignment.classroom_id == student.classroom_id,
        )
    ).all():
        subject = session.get(ClassroomSubject, hw.classroom_subject_id)
        done = (
            session.exec(
                select(HomeworkSubmission).where(
                    HomeworkSubmission.homework_id == hw.id,
                    HomeworkSubmission.student_id == student.id,
                )
            ).first()
            is not None
        )
        homework.append(
            StudentHomeworkItem(
                id=hw.id,
                title=hw.title,
                subject=subject.name if subject else "",
                due=hw.due_date.strftime("%d %b"),
                done=done,
            )
        )

    leaves = [
        {
            "id": r.id,
            "type": r.leave_type,
            "range": f"{r.from_date.strftime('%d %b')} - {r.to_date.strftime('%d %b')}",
            "status": r.status,
        }
        for r in session.exec(
            select(LeaveRequest).where(LeaveRequest.student_id == student.id)
        ).all()
    ]
    tickets = [
        {"id": t.id, "title": t.subject, "status": t.status}
        for t in session.exec(
            select(SupportTicket).where(SupportTicket.reporter_user_id == user.id)
        ).all()
    ]

    return StudentPortalData(
        name=user.full_name,
        className=classroom.classname if classroom else "",
        section=letter.section_name if letter else "",
        attendancePct=round(attendance_pct, 1),
        avgMarks=0,  # no exam-marks table yet
        rank=0,  # no exam-marks table yet
        todaySchedule=schedule,
        homework=homework,
        recentGrades=[],  # no exam-marks table yet
        leaves=leaves,
        tickets=tickets,
    )


def parent_data(session: Session, user: User) -> list[ChildSummary]:
    """The signed-in parent's children, from their real student rows."""
    from app.domains.academic.classroom.academics.models import (
        ClassName,
        Classroom,
        Section,
    )
    from app.domains.academic.classroom.homework.models import (
        HomeworkAssignment,
        HomeworkSubmission,
    )
    from app.domains.academic.classroom.students.models import (
        Guardian,
        StudentGuardianRelationship,
    )

    from .schemas import ChildSummary

    # The parent is a **person** (`guardian`), joined to each child through
    # `student_guardian_relationship`; their login is what says "this is me", so
    # a sibling's second link needs no second parent row.
    relationships = session.exec(
        select(StudentGuardianRelationship)
        .join(Guardian, Guardian.id == StudentGuardianRelationship.guardian_id)
        .where(Guardian.user_id == user.id)
    ).all()

    result: list[ChildSummary] = []
    for relationship in relationships:
        student = session.get(Student, relationship.student_id)
        if student is None:
            continue
        child_user = session.get(User, student.user_id)
        section = (
            session.get(Classroom, student.classroom_id)
            if student.classroom_id
            else None
        )
        classroom = session.get(ClassName, section.class_id) if section else None
        letter = session.get(Section, section.section_id) if section else None

        total_att = session.exec(
            select(func.count())
            .select_from(AttendanceRecord)
            .where(AttendanceRecord.student_id == student.id)
        ).one()
        present_att = session.exec(
            select(func.count())
            .select_from(AttendanceRecord)
            .where(
                AttendanceRecord.student_id == student.id,
                AttendanceRecord.status.in_(
                    [AttendanceStatus.present, AttendanceStatus.half_day]
                ),
            )
        ).one()
        attendance_pct = (present_att / total_att * 100) if total_att else 0.0

        assigned = session.exec(
            select(HomeworkAssignment.id).where(
                HomeworkAssignment.classroom_id == student.classroom_id,
            )
        ).all()
        submitted = session.exec(
            select(HomeworkSubmission.homework_id).where(
                HomeworkSubmission.student_id == student.id,
                HomeworkSubmission.homework_id.in_(assigned),
            )
        ).all()
        pending_hw = max(0, len(assigned) - len(set(submitted)))

        result.append(
            ChildSummary(
                id=student.id,
                name=child_user.full_name if child_user else "",
                className=classroom.classname if classroom else "",
                section=letter.section_name if letter else "",
                attendancePct=round(attendance_pct, 1),
                avgMarks=0,  # no exam-marks table yet
                feeStatus="",  # no fee-default mapping yet
                pendingHw=pending_hw,
            )
        )
    return result
