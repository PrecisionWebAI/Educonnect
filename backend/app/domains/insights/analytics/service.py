"""Reads the school's real records into the Analytics roster.

Everything is aggregated in SQL down to student x month; Python only reshapes. Counting
rules match the Dashboard so the two screens never disagree: attendance is
(present + half day) / marked rows, a fee head counts only when `Active`.
"""

from calendar import month_abbr
from collections import defaultdict
from datetime import date

from sqlalchemy import case, extract, func
from sqlmodel import Session, select

from app.domains.academic.classroom.academics.models import (
    ClassName,
    Classroom,
    Section,
    SubjectTeacher,
)
from app.domains.academic.classroom.attendance.models import (
    AttendanceRecord,
    AttendanceStatus,
)
from app.domains.academic.classroom.course.models import ClassroomSubject
from app.domains.academic.classroom.exams.models import Exam, ExamPaper, Mark
from app.domains.academic.classroom.students.models import (
    PROMOTION_NEW_ADMISSION,
    Enrollment,
    Student,
)
from app.domains.admin.settings.models import AcademicYear
from app.domains.admin.users.models import User
from app.domains.finance.fees.models import FeeTransaction
from app.domains.operations.fees_structure.models import FeeStructure
from app.domains.operations.salary.models import EmployeeSalary
from app.domains.people.staff.models import Employee
from app.domains.people.teachers.staff_attendance.models import StaffAttendanceRecord

from .schemas import (
    AssignmentInfo,
    ClassInfo,
    FeeHead,
    LiveParts,
    PaidEntry,
    RosterRead,
    StaffFacts,
    StudentFacts,
    TeacherInfo,
)


def _month_index(day: date, start: date) -> int:
    return (day.year - start.year) * 12 + day.month - start.month


def _elapsed(start: date, end: date, today: date) -> int:
    if today > end:
        return 12
    return max(0, min(12, _month_index(today, start) + 1))


def _gender(raw: str | None) -> str:
    text = (raw or "").strip().lower()
    if text[:1] in ("m", "b"):
        return "Boys"
    if text[:1] in ("f", "g"):
        return "Girls"
    return "Other"


def _status(raw: str | None) -> str:
    text = (raw or "active").strip().lower()
    if text == "left":
        return "Left"
    if text == "transferred":
        return "Transferred"
    return "Active"


def pick_year(
    session: Session, name: str | None
) -> tuple[AcademicYear | None, list[str]]:
    years = list(
        session.exec(
            select(AcademicYear).order_by(AcademicYear.start_date.desc())
        ).all()
    )
    names = [year.name for year in years]
    if not years:
        return None, names
    if name:
        for year in years:
            if year.name == name:
                return year, names
    current = next((year for year in years if year.is_current), None)
    return current or years[0], names


def roster(
    session: Session, year_name: str | None, today: date | None = None
) -> RosterRead:
    today = today or date.today()
    year, names = pick_year(session, year_name)
    if year is None:
        return _empty(names)

    start, end = year.start_date, year.end_date
    months = [month_abbr[((start.month - 1 + i) % 12) + 1] for i in range(12)]
    elapsed = _elapsed(start, end, today)

    # ---- classes (class-sections) -------------------------------------------------------
    classes = [
        ClassInfo(
            id=str(room_id),
            className=class_name,
            section=section_name,
            level=level or 0,
            classId=str(class_id),
        )
        for room_id, class_name, section_name, level, class_id in session.exec(
            select(
                Classroom.id,
                ClassName.classname,
                Section.section_name,
                ClassName.level,
                Classroom.class_id,
            )
            .join(ClassName, ClassName.class_id == Classroom.class_id)
            .join(Section, Section.section_id == Classroom.section_id)
        ).all()
    ]

    # ---- students: this year's enrollments, else today's placement -----------------------
    facts: dict = {}
    enrolled = session.exec(
        select(Enrollment, Student)
        .join(Student, Student.id == Enrollment.student_id)
        .where(Enrollment.academic_year_id == year.id)
    ).all()
    for enrollment, student in enrolled:
        status = _status(enrollment.status)
        joined = None
        if (
            enrollment.promotion_status == PROMOTION_NEW_ADMISSION
            and enrollment.joined_on
        ):
            idx = _month_index(enrollment.joined_on, start)
            joined = idx if 0 <= idx < 12 else None
        left = None
        if status != "Active":
            idx = (
                _month_index(enrollment.left_on, start)
                if enrollment.left_on
                else elapsed - 1
            )
            left = max(1, min(11, idx))
        facts[student.id] = {
            "id": str(student.id),
            "name": student.full_name or student.student_first_name or "Student",
            "admissionNo": student.admission_number or "",
            "room": str(enrollment.classroom_id),
            "gender": _gender(student.gender),
            "status": status,
            "joinedMonth": joined,
            "leftMonth": left,
        }
    if not facts:
        for student in session.exec(
            select(Student).where(Student.classroom_id.is_not(None))
        ).all():
            left = None
            status = "Active"
            if student.left_on:
                status = "Left"
                idx = _month_index(student.left_on, start)
                left = max(1, min(11, idx)) if 0 <= idx < 12 else None
            facts[student.id] = {
                "id": str(student.id),
                "name": student.full_name or student.student_first_name or "Student",
                "admissionNo": student.admission_number or "",
                "room": str(student.classroom_id),
                "gender": _gender(student.gender),
                "status": status,
                "joinedMonth": None,
                "leftMonth": left,
            }

    # ---- attendance per student per month ------------------------------------------------
    attendance: dict = defaultdict(lambda: [None] * 12)
    present = case(
        (
            AttendanceRecord.status.in_(
                [AttendanceStatus.present, AttendanceStatus.half_day]
            ),
            1,
        ),
        else_=0,
    )
    for student_id, y, m, total, got in session.exec(
        select(
            AttendanceRecord.student_id,
            extract("year", AttendanceRecord.date),
            extract("month", AttendanceRecord.date),
            func.count(),
            func.sum(present),
        )
        .where(AttendanceRecord.date >= start, AttendanceRecord.date <= end)
        .group_by(
            AttendanceRecord.student_id,
            extract("year", AttendanceRecord.date),
            extract("month", AttendanceRecord.date),
        )
    ).all():
        idx = (int(y) - start.year) * 12 + int(m) - start.month
        if 0 <= idx < 12 and total:
            attendance[student_id][idx] = round(int(got or 0) / int(total) * 100, 1)
    has_attendance = bool(attendance)

    # ---- marks: share of marks scored, over this year's exams ----------------------------
    marks: dict = {}
    for student_id, got, out_of in session.exec(
        select(
            Mark.student_id,
            func.sum(Mark.marks_obtained),
            func.sum(ExamPaper.max_marks),
        )
        .join(ExamPaper, ExamPaper.id == Mark.exam_paper_id)
        .join(Exam, Exam.id == ExamPaper.exam_id)
        .where(
            Mark.marks_obtained.is_not(None),
            Mark.is_absent.is_(False),
            (Exam.academic_year_id == year.id) | Exam.academic_year_id.is_(None),
        )
        .group_by(Mark.student_id)
    ).all():
        if out_of:
            marks[student_id] = round(float(got) / float(out_of) * 100, 1)

    # ---- fees: what each class owes per month, what each student paid ---------------------
    heads: dict = defaultdict(lambda: [0.0] * 12)
    for class_id, name, frequency, amount in session.exec(
        select(
            FeeStructure.class_id,
            FeeStructure.name,
            FeeStructure.frequency,
            FeeStructure.amount,
        ).where(
            FeeStructure.status == "Active",
            (FeeStructure.academic_year_id == year.id)
            | FeeStructure.academic_year_id.is_(None),
        )
    ).all():
        slot = heads[(str(class_id), name)]
        amount = float(amount or 0)
        for month in range(elapsed):
            if (
                frequency == "monthly"
                or (frequency == "term" and month % 4 == 0)
                or (frequency in ("yearly", "one_time") and month == 0)
            ):
                slot[month] += amount
    fee_heads = [
        FeeHead(classId=class_id, feeType=name, monthly=[round(v, 2) for v in monthly])
        for (class_id, name), monthly in heads.items()
    ]

    paid: dict = defaultdict(list)
    for student_id, name, y, m, mode, amount in session.exec(
        select(
            FeeTransaction.student_id,
            FeeStructure.name,
            extract("year", FeeTransaction.date),
            extract("month", FeeTransaction.date),
            FeeTransaction.payment_mode,
            func.sum(FeeTransaction.amount_paid),
        )
        .join(FeeStructure, FeeStructure.id == FeeTransaction.fee_structure_id)
        .where(FeeTransaction.date >= start, FeeTransaction.date <= end)
        .group_by(
            FeeTransaction.student_id,
            FeeStructure.name,
            extract("year", FeeTransaction.date),
            extract("month", FeeTransaction.date),
            FeeTransaction.payment_mode,
        )
    ).all():
        idx = (int(y) - start.year) * 12 + int(m) - start.month
        if 0 <= idx < 12 and amount:
            paid[student_id].append(
                PaidEntry(
                    type=name,
                    month=idx,
                    amount=float(amount),
                    mode=getattr(mode, "value", str(mode)),
                )
            )
    has_fees = bool(fee_heads) or bool(paid)

    students = [
        StudentFacts(
            **fact,
            attendance=list(attendance[student_id])
            if student_id in attendance
            else [None] * 12,
            marks=marks.get(student_id),
            paid=paid.get(student_id, []),
        )
        for student_id, fact in facts.items()
    ]

    # ---- teachers and who teaches which section subject ----------------------------------
    teachers: dict = {}
    assignments: list[AssignmentInfo] = []
    for teacher_id, name, room_id, subject in session.exec(
        select(
            SubjectTeacher.teacher_id,
            User.full_name,
            ClassroomSubject.classroom_id,
            ClassroomSubject.name,
        )
        .join(
            ClassroomSubject, ClassroomSubject.id == SubjectTeacher.classroom_subject_id
        )
        .join(Employee, Employee.id == SubjectTeacher.teacher_id)
        .join(User, User.id == Employee.user_id)
        .where(
            SubjectTeacher.effective_to.is_(None),
            ClassroomSubject.academic_year_id == year.id,
        )
    ).all():
        teachers[str(teacher_id)] = name or "Teacher"
        assignments.append(
            AssignmentInfo(
                room=str(room_id), subject=subject, teacherId=str(teacher_id)
            )
        )

    # ---- staff: attendance per month and the monthly payroll -----------------------------
    staff_present: list[float | None] = [None] * 12
    staff_got = case(
        (StaffAttendanceRecord.status.in_(["present", "half_day"]), 1), else_=0
    )
    for y, m, total, got in session.exec(
        select(
            extract("year", StaffAttendanceRecord.date),
            extract("month", StaffAttendanceRecord.date),
            func.count(),
            func.sum(staff_got),
        )
        .where(StaffAttendanceRecord.date >= start, StaffAttendanceRecord.date <= end)
        .group_by(
            extract("year", StaffAttendanceRecord.date),
            extract("month", StaffAttendanceRecord.date),
        )
    ).all():
        idx = (int(y) - start.year) * 12 + int(m) - start.month
        if 0 <= idx < 12 and total:
            staff_present[idx] = round(int(got or 0) / int(total) * 100, 1)
    payroll = float(
        session.exec(
            select(func.coalesce(func.sum(EmployeeSalary.salary_monthly), 0))
            .join(Employee, Employee.id == EmployeeSalary.employee_id)
            .where(Employee.left_on.is_(None), Employee.deactivated_at.is_(None))
        ).one()
        or 0
    )

    return RosterRead(
        year=year.name,
        years=names,
        months=months,
        elapsed=elapsed,
        classes=classes,
        students=students,
        teachers=[TeacherInfo(id=key, name=value) for key, value in teachers.items()],
        assignments=assignments,
        feeHeads=fee_heads,
        staff=StaffFacts(presentPct=staff_present, payrollMonthly=payroll),
        live=LiveParts(
            students=bool(students),
            attendance=has_attendance,
            marks=bool(marks),
            fees=has_fees,
            staffAttendance=any(v is not None for v in staff_present),
            payroll=payroll > 0,
            teachers=bool(assignments),
        ),
    )


def _empty(names: list[str]) -> RosterRead:
    return RosterRead(
        year="",
        years=names,
        months=[month_abbr[((3 + i) % 12) + 1] for i in range(12)],
        elapsed=0,
        classes=[],
        students=[],
        teachers=[],
        assignments=[],
        feeHeads=[],
        staff=StaffFacts(presentPct=[None] * 12, payrollMonthly=0),
        live=LiveParts(
            students=False,
            attendance=False,
            marks=False,
            fees=False,
            staffAttendance=False,
            payroll=False,
            teachers=False,
        ),
    )
