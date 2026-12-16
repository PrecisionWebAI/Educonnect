"""Assembles the Classroom grid from the repository's per-section roll-ups."""

from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from typing import Any
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, or_
from sqlmodel import Session, select

from app.domains.academic.classroom.academics.models import (
    ClassName,
    Classroom,
    Section,
    SubjectTeacher,
)
from app.domains.academic.classroom.course.models import COURSE_ACTIVE, ClassroomSubject
from app.domains.academic.classroom.exams.models import ExamSource, SourceType
from app.domains.academic.classroom.homework.models import HomeworkAssignment
from app.domains.academic.classroom.students import repository as student_repository
from app.domains.academic.classroom.timetable.models import TimetablePeriod
from app.domains.admin.settings import year_scope
from app.domains.admin.users.models import User
from app.domains.auth.roles import has_role
from app.domains.people.staff.models import Employee

from . import repository
from .schemas import (
    AttendanceDay,
    ClassGroup,
    ClassroomItem,
    ClassTeacherInfo,
    DiaryRow,
    ExamRow,
    HomeworkRow,
    LessonDetail,
    LessonResource,
    SectionCard,
    SectionDetail,
    SectionMarkRead,
    SectionMarksSave,
    SectionMarkSubjectRead,
    SectionStudent,
    SubjectMarkRow,
    SubjectTeacherRow,
    TeacherOption,
    TimetableSlot,
)


def _percent(collected: float, expected: float) -> float | None:
    """Collected / expected as a percentage, or None when nothing is expected."""
    if expected <= 0:
        return None
    return round(100.0 * collected / expected, 1)


#: Reads run side by side at most this wide (each takes a connection of its own).
_PARALLEL_READS = 4

#: What a worker session must know to see the same school and year as the request's.
_SESSION_CONTEXT = ("school_id", "academic_year_id", "_academic_year_cache")


def _read_together(
    session: Session, jobs: dict[str, Callable[[Session], Any]]
) -> dict[str, Any]:
    """Run independent read-only jobs side by side, one pooled connection each.

    Only on the application's own engine: a session bound anywhere else (a test database
    held on a single connection) reads one after another, exactly as before. Every worker
    session is bound to the request's school and academic year, so the tenant filter and
    "the year on screen" mean the same thing there as here. Nothing is written.
    """
    from app.core.db import engine

    if len(jobs) < 2 or session.get_bind() is not engine:
        return {name: job(session) for name, job in jobs.items()}

    # Resolve the year once, here, so the workers start with the answer instead of each asking.
    from app.domains.admin.settings.academic_year_context import current_academic_year

    current_academic_year(session)
    context = {
        key: session.info[key] for key in _SESSION_CONTEXT if key in session.info
    }

    def run(job: Callable[[Session], Any]) -> Any:
        with Session(engine) as worker:
            worker.info.update(context)
            return job(worker)

    with ThreadPoolExecutor(max_workers=_PARALLEL_READS) as pool:
        futures = {name: pool.submit(run, job) for name, job in jobs.items()}
        return {name: future.result() for name, future in futures.items()}


def overview(session: Session) -> list[ClassGroup]:
    """One group per class the school actually uses, each with its section cards.

    A class appears when it has a student, a class teacher, a timetable period or
    a teacher assignment; a section appears when it has any of the first three.
    Everything else is left out, so the grid is the school's real classrooms.
    """
    today = date.today()

    # The roll-ups do not depend on each other, so they are read side by side: against a
    # database a network hop away, twenty-odd sequential round trips were most of the wait.
    got = _read_together(
        session,
        {
            "students": repository.get_students_per_section,
            "teachers": repository.get_class_teachers_by_section,
            "attendance": repository.get_attendance_per_section,
            "fees": repository.get_fees_per_section,
            "syllabus": repository.get_syllabus_per_section,
            "pending_approvals": repository.get_pending_approvals_per_section,
            "homework": lambda s: repository.get_open_homework_per_section(s, today),
            "periods": repository.get_periods_per_section,
            "marks": repository.get_marks_per_section,
            "diaries": repository.get_last_diary_per_section,
            **{
                f"active_{i}": source
                for i, source in enumerate(repository.ACTIVE_SECTION_SOURCES)
            },
            "teacher_classes": repository.get_teacher_assignment_classroom_ids,
            "sections": repository.get_sections,
            "classrooms": repository.get_classrooms,
        },
    )
    students = got["students"]
    teachers = got["teachers"]
    attendance = got["attendance"]
    fees = got["fees"]
    syllabus = got["syllabus"]
    pending_approvals = got["pending_approvals"]
    homework = got["homework"]
    periods = got["periods"]
    marks = got["marks"]
    diaries = got["diaries"]
    active_sections: set[UUID] = set().union(
        *(got[f"active_{i}"] for i in range(len(repository.ACTIVE_SECTION_SOURCES)))
    )
    teacher_classes = got["teacher_classes"]

    sections_by_class: dict[UUID, list] = {}
    for section in got["sections"]:
        sections_by_class.setdefault(section.class_id, []).append(section)

    groups: list[ClassGroup] = []
    for classroom in got["classrooms"]:
        candidates = sections_by_class.get(classroom.class_id, [])
        # Only the sections the school actually uses. A class that has *no* such
        # section appears only when a teacher assignment was filed against the
        # class without a section - then every section is worth showing.
        shown = [s for s in candidates if s.id in active_sections]
        if not shown:
            if classroom.class_id not in teacher_classes:
                continue
            shown = candidates

        cards: list[SectionCard] = []
        for section in shown:
            strength, boys, girls = students.get(section.id, (0, 0, 0))
            day, present, attendance_percent = attendance.get(
                section.id, (None, 0, 0.0)
            )
            collected, expected = fees.get(section.id, (0.0, 0.0))
            syllabus_percent, subjects_tracked = syllabus.get(section.id, (None, 0))
            avg_marks, exams = marks.get(section.id, (None, 0))
            cards.append(
                SectionCard(
                    sectionId=section.id,
                    sectionName=section.section_name,
                    classTeacher=teachers.get(section.id),
                    strength=strength,
                    boys=boys,
                    girls=girls,
                    presentToday=present,
                    attendanceDate=day,
                    attendancePercent=(attendance_percent if day is not None else None),
                    feesExpected=expected or None,
                    feesCollected=collected,
                    feesPercent=_percent(collected, expected),
                    syllabusPercent=syllabus_percent,
                    subjectsTracked=subjects_tracked,
                    pendingApprovals=pending_approvals.get(section.id, 0),
                    homeworkOpen=homework.get(section.id, 0),
                    timetablePeriods=periods.get(section.id, 0),
                    avgMarksPercent=avg_marks,
                    examsCount=exams,
                    lastDiaryDate=diaries.get(section.id),
                )
            )

        if not cards:
            continue
        groups.append(
            ClassGroup(
                classroomId=classroom.class_id,
                className=classroom.classname,
                level=classroom.level,
                stage=classroom.stage,
                strength=sum(card.strength for card in cards),
                sectionCount=len(cards),
                sections=cards,
            )
        )
    return groups


# ---------------------------------------------------------------------------
# Phase 2 - one class-section in full
# ---------------------------------------------------------------------------


#: Roles that look after the whole school, so they may open any class-section.
SCHOOL_WIDE_ROLES = (
    "system_admin",
    "school_admin",
    "principal",
    "vice_principal",
    "hod",
)


def can_open_section(session: Session, user, section_id: UUID) -> bool:
    """May this person open that class-section?

    School-wide roles may open any of them. A teacher may open the ones they
    actually run - the section they are the class teacher of, or one they take a
    subject in. Attendance and the student list live on this page, so a teacher
    who could not open their own section could not take the register at all.
    """
    if has_role(user, *SCHOOL_WIDE_ROLES):
        return True

    # A teacher the office has handed this class's attendance to for today may open it (and
    # only for that: the grant is one class-section, one day, nothing wider).
    from app.domains.people.teachers.substitution.attendance_access import has_access

    if has_access(session, user, section_id, date.today()):
        return True

    section = repository.get_section(session, section_id)
    if section is None:
        return False
    employee = session.exec(select(Employee).where(Employee.user_id == user.id)).first()
    if employee is None:
        return False
    from app.domains.academic.classroom.students.promotion.class_teacher import (
        current_class_teacher_id,
    )

    if current_class_teacher_id(session, section_id) == employee.id:
        return True
    return (
        session.exec(
            select(SubjectTeacher)
            .join(
                ClassroomSubject,
                ClassroomSubject.id == SubjectTeacher.classroom_subject_id,
            )
            .where(
                ClassroomSubject.classroom_id == section_id,
                SubjectTeacher.teacher_id == employee.id,
            )
        ).first()
        is not None
    )


def section_detail(session: Session, section_id: UUID) -> SectionDetail:
    """Everything the drill-down shows for one class-section.

    Every list is read straight from its table; a section with no rows yet comes
    back with an empty list rather than a placeholder row.
    """
    section = repository.get_section(session, section_id)
    if section is None:
        raise HTTPException(status_code=404, detail="Section not found")
    classroom = repository.get_classroom(session, section.class_id)
    if classroom is None:
        raise HTTPException(status_code=404, detail="Class not found")

    teacher = repository.get_class_teacher_info(session, section_id)
    students = repository.get_students_in_section(session, section_id)
    # The guardian is a row of its own now, so the section's list reads the names
    # through the student-guardian link in one extra query.
    guardian_names = student_repository.guardian_names(
        session, [profile.id for profile, _ in students]
    )
    attendance_by_student = repository.get_student_attendance(session, section_id)
    fees_by_student = repository.get_student_fees(session)
    per_student_fee = repository.get_fee_total_for_class(session, classroom.class_id)

    student_rows: list[SectionStudent] = []
    boys = girls = 0
    for profile, user in students:
        # Gender is stored lower-case (`app.core.text`), so it is compared that way.
        gender = (profile.gender or "").strip().lower()
        if gender == "male":
            boys += 1
        elif gender == "female":
            girls += 1
        paid = fees_by_student.get(profile.id, 0.0)
        student_rows.append(
            SectionStudent(
                studentId=profile.id,
                name=profile.full_name or (user.full_name if user else ""),
                admissionNumber=profile.admission_number,
                guardian=guardian_names.get(profile.id, ""),
                gender=profile.gender,
                attendancePercent=attendance_by_student.get(profile.id),
                feesPaid=paid,
                feesDue=max(0.0, per_student_fee - paid),
            )
        )

    strength = len(student_rows)
    # Local import: `attendance.register` reads this package, so importing it at module
    # level would close a cycle. The header measures the same month, over the same
    # calendar and with the same formula as the rows inside the Attendance tab.
    from .attendance.register import section_month

    overall_attendance, open_days_this_month = section_month(session, section_id)

    attendance_rows = [
        AttendanceDay(
            date=day,
            present=int(present or 0),
            absent=int(absent or 0),
            leave=int(leave or 0),
            late=int(late or 0),
            total=int(total or 0),
            percent=(
                round(100.0 * (int(present or 0) + int(late or 0)) / int(total), 1)
                if total
                else 0.0
            ),
        )
        for day, present, absent, leave, late, total in repository.get_attendance_days(
            session, section_id
        )
    ]

    timetable_rows = [
        TimetableSlot(
            day=str(day),
            startTime=start.strftime("%H:%M"),
            endTime=end.strftime("%H:%M"),
            subject=subject,
            teacher=teacher_name,
            room=room,
        )
        for day, start, end, subject, teacher_name, room in repository.get_timetable_rows(
            session, section_id
        )
    ]

    submissions = repository.get_submission_counts(session)
    homework_rows = [
        HomeworkRow(
            id=homework_id,
            title=title,
            subject=subject,
            teacher=teacher_name,
            dueDate=due_date,
            submitted=submissions.get(homework_id, 0),
            total=strength,
        )
        for homework_id, title, subject, teacher_name, due_date in repository.get_homework_rows(
            session, section_id
        )
    ]

    diary_rows = [
        DiaryRow(id=row_id, date=day, note=note, teacher=teacher_name)
        for row_id, day, note, teacher_name in repository.get_diary_rows(
            session, section_id
        )
    ]

    exam_rows = [
        ExamRow(
            id=exam.id,
            name=exam.name,
            term=exam.term,
            status=exam.status,
            averagePercent=round(float(average or 0), 1),
            marksEntered=int(count or 0),
        )
        for exam, average, count in repository.get_exam_rows(session, section_id)
    ]

    mark_rows = [
        SubjectMarkRow(
            subject=subject,
            averagePercent=round(float(average or 0), 1),
            highest=round(float(highest or 0), 1),
            lowest=round(float(lowest or 0), 1),
            entries=int(entries or 0),
        )
        for subject, average, highest, lowest, entries in repository.get_subject_mark_rows(
            session, section_id
        )
    ]

    subject_rows = [
        SubjectTeacherRow(
            classroomSubjectId=subject_id,
            name=name,
            code=code,
            teacherId=teacher_id,
            teacherName=teacher_name,
        )
        for subject_id, name, code, teacher_id, teacher_name in repository.get_subject_rows(
            session, section_id
        )
    ]

    collected = sum(row.feesPaid for row in student_rows)
    expected = per_student_fee * strength
    return SectionDetail(
        sectionId=section.id,
        classLabel=f"{classroom.classname}-{section.section_name}",
        className=classroom.classname,
        classroomId=classroom.class_id,
        #: The section letter on its own ("J"). The Students and Attendance views
        #: inside this page scope themselves by class **and** section, so they need
        #: the two names apart, not just the joined label.
        sectionName=section.section_name,
        stage=classroom.stage,
        classTeacher=(
            ClassTeacherInfo(
                employeeId=teacher[0],
                name=teacher[1],
                email=teacher[2],
                phone=teacher[3],
            )
            if teacher
            else None
        ),
        strength=strength,
        boys=boys,
        girls=girls,
        attendancePercent=overall_attendance,
        #: The open days that percentage divides by (month to date) - the card prints
        #: "N open days this month" instead of a bare percentage.
        attendanceOpenDays=open_days_this_month,
        syllabusPercent=repository.get_syllabus_percent(session, section_id),
        feesExpected=expected or None,
        feesCollected=collected,
        feesPercent=_percent(collected, expected),
        students=student_rows,
        attendance=attendance_rows,
        timetable=timetable_rows,
        homework=homework_rows,
        diary=diary_rows,
        exams=exam_rows,
        marks=mark_rows,
        subjects=subject_rows,
    )


# ---------------------------------------------------------------------------
# Marks of one class-section - the Academics tab
# ---------------------------------------------------------------------------


def section_marks(session: Session, section_id: UUID) -> list[SectionMarkRead]:
    """The class-section's marks: one entry per student per exam.

    Grouped here rather than in the client, so a screen renders rows it can trust.
    Each subject row carries its own `max`, straight from the exam - the score and
    the "out of" number can never disagree.
    """
    section = repository.get_section(session, section_id)
    if section is None:
        raise HTTPException(status_code=404, detail="Section not found")
    classroom = repository.get_classroom(session, section.class_id)
    label = (
        f"{classroom.classname}-{section.section_name}"
        if classroom
        else section.section_name
    )

    people = {
        profile.id: (
            profile.full_name or (user.full_name if user else ""),
            profile.admission_number,
        )
        for profile, user in repository.get_students_in_section(session, section_id)
    }

    grouped: dict[tuple[UUID, UUID], SectionMarkRead] = {}
    for (
        exam_id,
        exam_name,
        student_id,
        subject_id,
        subject_name,
        obtained,
        max_marks,
    ) in repository.get_section_marks(session, section_id):
        key = (exam_id, student_id)
        entry = grouped.get(key)
        if entry is None:
            name, admission = people.get(student_id, ("", ""))
            entry = SectionMarkRead(
                studentId=student_id,
                studentName=name,
                admissionNumber=admission,
                className=label,
                examId=exam_id,
                exam=exam_name,
                rows=[],
            )
            grouped[key] = entry
        entry.rows.append(
            SectionMarkSubjectRead(
                classroomSubjectId=subject_id,
                subject=subject_name,
                obtained=float(obtained),
                max=float(max_marks),
            )
        )
    return list(grouped.values())


def all_marks(session: Session) -> list[SectionMarkRead]:
    """Every mark in the school, grouped per student per exam.

    The school-wide twin of `section_marks`: the Academics screen and the director's
    dashboard read it, so both group the rows exactly the same way - one entry per
    (student, exam), each subject carrying the maximum its exam declared.
    """
    grouped: dict[tuple[UUID, UUID], SectionMarkRead] = {}
    for (
        exam_id,
        exam_name,
        student_id,
        student_name,
        admission_number,
        class_name,
        section_name,
        subject_id,
        subject_name,
        obtained,
        max_marks,
    ) in repository.get_all_marks(session):
        key = (exam_id, student_id)
        entry = grouped.get(key)
        if entry is None:
            label = (
                f"{class_name}-{section_name}" if class_name and section_name else ""
            )
            entry = SectionMarkRead(
                studentId=student_id,
                studentName=student_name or "",
                admissionNumber=admission_number or "",
                className=label,
                examId=exam_id,
                exam=exam_name,
                rows=[],
            )
            grouped[key] = entry
        entry.rows.append(
            SectionMarkSubjectRead(
                classroomSubjectId=subject_id,
                subject=subject_name,
                obtained=float(obtained or 0),
                # An exam that never declared a maximum shows "out of 0" rather
                # than dropping the mark off the screen.
                max=float(max_marks or 0),
            )
        )
    return list(grouped.values())


def save_section_marks(
    session: Session, section_id: UUID, payload: SectionMarksSave, user
) -> int:
    """Write the scores entered for this class-section. Returns the rows written.

    Phase 7 made the **paper** the authority for what a mark is out of, so this older
    screen writes through the same single writer (`exams.plan.service.save_marks`)
    instead of touching `marks` itself. A subject the exam has not scheduled a paper for
    is a `422` - there is nothing to be marked against, and inventing a maximum is how
    two numbers start disagreeing.
    """
    from app.domains.academic.classroom.exams.models import ExamPaper
    from app.domains.academic.classroom.exams.plan import service as plan_service
    from app.domains.academic.classroom.exams.plan.schemas import (
        MarkEntryIn,
        MarksSaveIn,
    )

    room = session.get(Classroom, section_id)
    if room is None:
        raise HTTPException(status_code=404, detail="Section not found")

    allowed = {
        profile.id
        for profile, _ in repository.get_students_in_section(session, section_id)
    }
    grouped: dict[UUID, list[MarkEntryIn]] = {}
    for entry in payload.entries:
        if entry.student_id not in allowed:
            raise HTTPException(
                status_code=422,
                detail="That student is not in this class-section.",
            )
        # The paper is this section's own: (exam, the section's subject).
        paper = session.exec(
            select(ExamPaper)
            .join(
                ClassroomSubject,
                ClassroomSubject.id == ExamPaper.classroom_subject_id,
            )
            .where(
                ExamPaper.exam_id == payload.exam_id,
                ExamPaper.classroom_subject_id == entry.classroom_subject_id,
                ClassroomSubject.classroom_id == room.id,
            )
        ).first()
        if paper is None:
            raise HTTPException(
                status_code=422,
                detail="That exam has no paper for this subject yet - schedule it first.",
            )
        grouped.setdefault(paper.id, []).append(
            MarkEntryIn(
                student_id=entry.student_id, marks_obtained=entry.marks_obtained
            )
        )

    written = 0
    for paper_id, entries in grouped.items():
        result = plan_service.save_marks(
            session, paper_id, MarksSaveIn(entries=entries), user
        )
        written += result.written
    return written


# ---------------------------------------------------------------------------
# Assignments - the two things a class-section needs from a teacher
# ---------------------------------------------------------------------------


def _require_employee(session: Session, employee_id: UUID) -> Employee:
    """The teacher must exist in this school.

    `session.get` runs through the tenant filter, so another school's employee id
    reads as missing rather than being assignable.
    """
    employee = session.get(Employee, employee_id)
    if employee is None:
        raise HTTPException(status_code=404, detail="Teacher not found")
    return employee


def assign_class_teacher(
    session: Session, section_id: UUID, teacher_id: UUID | None
) -> None:
    """Set (or clear, with `None`) the section's class teacher.

    One column, so "at most one class teacher per section" is the schema's rule
    rather than something this function has to enforce.

    The row is loaded as the **model**, not through `repository.get_section`: that
    helper returns a read-only `SectionContext` projection (the wording from the
    catalogs), and writing to it raised `FrozenInstanceError` - so assigning a class
    teacher from the Classroom screen answered 500.
    """
    room = session.get(Classroom, section_id)
    if room is None:
        raise HTTPException(status_code=404, detail="Class-section not found")
    if teacher_id is not None:
        _require_employee(session, teacher_id)

    from app.domains.admin.settings.academic_year_context import (
        current_academic_year_id,
    )

    year_id = current_academic_year_id(session)
    if year_id is not None:
        from app.domains.academic.classroom.students.promotion import (
            service as promotion_service,
        )
        from app.domains.academic.classroom.students.promotion.models import (
            ClassTeacherAssignment,
        )
        from app.domains.academic.classroom.students.promotion.schemas import (
            ClassTeacherAssignmentWrite,
        )

        if teacher_id is None:
            open_rows = session.exec(
                select(ClassTeacherAssignment).where(
                    ClassTeacherAssignment.classroom_id == room.id,
                    ClassTeacherAssignment.academic_year_id == year_id,
                    ClassTeacherAssignment.effective_to.is_(None),
                )
            ).all()
            for old in open_rows:
                old.effective_to = date.today()
                session.add(old)
            room.class_teacher_id = None
            session.add(room)
            session.commit()
            return

        promotion_service.assign_class_teacher(
            session,
            ClassTeacherAssignmentWrite(
                classroom_id=room.id,
                academic_year_id=year_id,
                teacher_id=teacher_id,
            ),
            None,
        )
        return

    room.class_teacher_id = teacher_id
    session.add(room)
    session.commit()


def teacher_options(session: Session) -> list[TeacherOption]:
    """Every teacher this school can put in front of a class."""
    return [
        TeacherOption(employeeId=employee_id, name=name, email=email)
        for employee_id, name, email in repository.get_teacher_options(session)
    ]


# ---------------------------------------------------------------------------
# The Classroom screen's own cards: one per class-section-subject this person
# teaches, plus the next lesson of the first one.
# ---------------------------------------------------------------------------

#: `examsource.source_type` -> the label the lesson card shows for a resource.
RESOURCE_LABELS: dict[str, str] = {
    SourceType.pdf.value: "PDF",
    SourceType.image.value: "Image",
    SourceType.url.value: "Link",
    SourceType.text.value: "Notes",
    SourceType.bank.value: "Question bank",
}


def _strength_by_section(session: Session) -> dict[UUID, int]:
    """{section_id: students} - the roll printed on every card."""
    roll = year_scope.placed(session)
    rows = session.exec(
        select(roll.c.classroom_id, func.count()).group_by(roll.c.classroom_id)
    ).all()
    return {
        section_id: int(count) for section_id, count in rows if section_id is not None
    }


def _teaching_rows(
    session: Session, user: User
) -> list[tuple[SubjectTeacher, Classroom, Section, ClassroomSubject, User]]:
    """The (assignment, class, section, section subject, teacher) rows this person may see.

    A teacher sees only the subjects they hold **now**; an admin-type role sees the
    whole school's. The subject is the section's own `classroomsubject`, so a subject
    created by name (no school-wide row) shows up like any other, and an archived one
    does not.
    """
    from app.domains.admin.settings.academic_year_context import (
        current_academic_year_id,
    )

    statement = (
        select(SubjectTeacher, ClassName, Section, ClassroomSubject, User)
        .join(
            ClassroomSubject,
            SubjectTeacher.classroom_subject_id == ClassroomSubject.id,
        )
        .join(Classroom, ClassroomSubject.classroom_id == Classroom.id)
        .join(ClassName, ClassName.class_id == Classroom.class_id)
        .join(Section, Section.section_id == Classroom.section_id)
        .join(Employee, SubjectTeacher.teacher_id == Employee.id)
        .join(User, Employee.user_id == User.id)
        .where(
            SubjectTeacher.effective_to.is_(None),
            ClassroomSubject.status == COURSE_ACTIVE,
        )
        .order_by(ClassName.level, Section.section_name, ClassroomSubject.name)
    )
    year_id = current_academic_year_id(session)
    if year_id is not None:
        statement = statement.where(ClassroomSubject.academic_year_id == year_id)
    if not has_role(user, *SCHOOL_WIDE_ROLES):
        profile = session.exec(
            select(Employee).where(Employee.user_id == user.id)
        ).first()
        if profile is None or profile.id is None:
            return []
        statement = statement.where(SubjectTeacher.teacher_id == profile.id)
    return list(session.exec(statement).all())


def _next_period(
    session: Session, section_id: UUID, classroom_subject_id: UUID
) -> TimetablePeriod | None:
    """The first current-year period for that section subject."""
    from app.domains.admin.settings.academic_year_context import (
        current_academic_year_id,
    )

    statement = select(TimetablePeriod).where(
        TimetablePeriod.classroom_id == section_id,
        TimetablePeriod.classroom_subject_id == classroom_subject_id,
    )
    year_id = current_academic_year_id(session)
    if year_id is not None:
        from sqlalchemy import or_

        statement = statement.where(
            or_(
                TimetablePeriod.academic_year_id == year_id,
                TimetablePeriod.academic_year_id.is_(None),
            )
        )
    return session.exec(
        statement.order_by(  # type: ignore[arg-type]
            TimetablePeriod.day_of_week, TimetablePeriod.start_time
        )
    ).first()


def _latest_homework(
    session: Session, section_id: UUID, classroom_subject_id: UUID
) -> HomeworkAssignment | None:
    return session.exec(
        select(HomeworkAssignment)
        .where(
            HomeworkAssignment.classroom_id == section_id,
            HomeworkAssignment.classroom_subject_id == classroom_subject_id,
        )
        .order_by(HomeworkAssignment.due_date.desc())  # type: ignore[attr-defined]
    ).first()


def classroom_cards(session: Session, user: User) -> list[ClassroomItem]:
    """One card per class-section-subject the person teaches."""
    strengths = _strength_by_section(session)
    cards: list[ClassroomItem] = []
    for assignment, classroom, section, subject, teacher_user in _teaching_rows(
        session, user
    ):
        # The class-section is the room this assignment is for.
        room_id = subject.classroom_id
        period = _next_period(session, room_id, subject.id)
        homework = _latest_homework(session, room_id, subject.id)
        if period is not None:
            next_lesson = (
                f"{subject.name} · "
                f"{period.day_of_week.value.title()} {period.start_time:%H:%M}"
            )
            if period.room:
                next_lesson = f"{next_lesson} · {period.room}"
        elif homework is not None:
            next_lesson = homework.title
        else:
            next_lesson = "Not scheduled yet"
        cards.append(
            ClassroomItem(
                id=assignment.id,
                title=f"{subject.name} - {classroom.classname}-{section.section_name}",
                subject=subject.name,
                className=f"{classroom.classname}-{section.section_name}",
                sectionId=room_id,  # type: ignore[arg-type]
                teacher=teacher_user.full_name,
                nextLesson=next_lesson,
                students=strengths.get(room_id, 0),  # type: ignore[arg-type]
            )
        )

    # Classes whose attendance the office has handed to this teacher for today: they are
    # not theirs to teach, but they must be able to find them to take the register.
    from app.domains.academic.classroom.labels import labels_by_section
    from app.domains.people.teachers.profile.repository import employee_names
    from app.domains.people.teachers.substitution.attendance_access import approved_for

    handed = approved_for(session, user, date.today())
    if handed:
        class_names = labels_by_section(session, [row.classroom_id for row in handed])
        teacher_names = employee_names(
            session, [row.class_teacher_id for row in handed]
        )
        for row in handed:
            label = class_names.get(row.classroom_id, "")
            cards.append(
                ClassroomItem(
                    id=row.id,
                    title=f"Attendance - {label}",
                    subject="Attendance cover",
                    className=label,
                    sectionId=row.classroom_id,  # type: ignore[arg-type]
                    teacher=teacher_names.get(row.class_teacher_id, ""),
                    nextLesson="Take today's attendance",
                    students=strengths.get(row.classroom_id, 0),  # type: ignore[arg-type]
                )
            )
    return cards


def lesson_detail(session: Session, user: User) -> LessonDetail:
    """The lesson for the first class the person teaches, from real rows."""
    rows = _teaching_rows(session, user)
    if not rows:
        # Nobody has been assigned to this person (or the school has no
        # assignments yet): an empty lesson beats an invented one.
        return LessonDetail(
            id=None,
            title="No lesson scheduled",
            subject="",
            className="",
            duration="",
            topics=[],
            resources=[],
            homework="No homework set yet",
        )

    _assignment, classroom, section, subject, _ = rows[0]
    room_id = subject.classroom_id
    period = _next_period(session, room_id, subject.id)
    homework = _latest_homework(session, room_id, subject.id)
    sources = list(
        session.exec(
            select(ExamSource).where(
                or_(
                    ExamSource.classroom_subject_id == subject.id,
                    func.lower(ExamSource.subject) == subject.name.strip().lower(),
                )
            )
        ).all()
    )

    # The chapters of the class's own library sources become the topic list.
    topics: list[str] = []
    for source in sources:
        for chapter in source.chapters or []:
            if chapter not in topics:
                topics.append(chapter)

    duration = ""
    if period is not None:
        minutes = (
            period.end_time.hour * 60
            + period.end_time.minute
            - period.start_time.hour * 60
            - period.start_time.minute
        )
        if minutes > 0:
            duration = f"{minutes} min"

    return LessonDetail(
        id=room_id,
        title=f"{subject.name} - {classroom.classname}-{section.section_name}",
        subject=subject.name,
        className=f"{classroom.classname}-{section.section_name}",
        duration=duration,
        topics=topics[:6],
        resources=[
            LessonResource(
                id=source.id,
                type=RESOURCE_LABELS.get(source.source_type.value, "Resource"),
                title=source.title,
            )
            for source in sources[:4]
        ],
        homework=homework.title if homework is not None else "No homework set yet",
    )
