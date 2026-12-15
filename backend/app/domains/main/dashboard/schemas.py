from typing import Any
from uuid import UUID

from pydantic import BaseModel


class Kpi(BaseModel):
    label: str
    value: str
    delta: float
    icon: str
    hint: str | None = None


class TrendItem(BaseModel):
    label: str
    value: float


class ClassReportItem(BaseModel):
    name: str
    attending: float
    marks: float


class ClassAttendanceItem(BaseModel):
    name: str
    present: int
    total: int
    percent: float


class StaffAttendanceSummary(BaseModel):
    total: int
    present: int
    absent: int
    leave: int
    percent: float


class StaffAttendanceOverview(BaseModel):
    all: StaffAttendanceSummary
    teachers: StaffAttendanceSummary


class TeacherWorkloadItem(BaseModel):
    name: str
    periods: int
    loadPercent: int
    band: str


class FeeDueItem(BaseModel):
    name: str
    className: str
    months: int
    amount: float


class ClassCollectionItem(BaseModel):
    className: str
    amount: float


class FeeCollectionOverview(BaseModel):
    month: list[ClassCollectionItem]
    year: list[ClassCollectionItem]


class CourseCompletionItem(BaseModel):
    className: str
    percent: float
    subjects: int


class TopStudentItem(BaseModel):
    rank: int
    name: str
    percent: float


class SectionToppers(BaseModel):
    className: str
    examName: str = ""
    students: list[TopStudentItem]


class TopStudents(BaseModel):
    examName: str
    sections: list[SectionToppers]


class UpcomingItem(BaseModel):
    title: str
    when: str
    type: str
    #: The right-hand label: the class an exam is for, "All Classes", "School Event"...
    detail: str = ""


class NoticeItem(BaseModel):
    title: str
    body: str
    time: str


class DashboardData(BaseModel):
    greeting: str
    kpis: list[Kpi]
    attendanceTrend: list[TrendItem]
    classReport: list[ClassReportItem]
    attendanceByClass: list[ClassAttendanceItem] = []
    staffAttendance: StaffAttendanceOverview | None = None
    teacherWorkload: list[TeacherWorkloadItem] = []
    feeDues: list[FeeDueItem] = []
    feeCollection: FeeCollectionOverview | None = None
    courseCompletion: list[CourseCompletionItem] = []
    topStudents: TopStudents | None = None
    upcoming: list[UpcomingItem]
    notices: list[NoticeItem]


class ApprovalItem(BaseModel):
    id: UUID
    kind: str
    summary: str
    requester: str
    time: str


class OperationsBoard(BaseModel):
    runningClasses: int
    presentTeachers: int
    teachersTotal: int
    substitutes: int
    upcomingEvents: list[dict[str, str]]


class ClassAttendanceStat(BaseModel):
    #: The class-section this row is about - what the chart keys on.
    id: str
    name: str
    present: int
    total: int


class SubjectPerf(BaseModel):
    subject: str
    className: str
    average: float
    weakTopic: str


class TodayClassItem(BaseModel):
    id: UUID
    subject: str
    className: str
    period: str
    room: str


class HomeworkStatusItem(BaseModel):
    className: str
    subject: str
    assigned: int
    submitted: int


class SubjectLeaveItem(BaseModel):
    id: UUID
    student: str
    type: str
    range: str


class MeetingReminderItem(BaseModel):
    id: UUID
    parent: str
    time: str


class StudentHomeworkItem(BaseModel):
    id: UUID
    title: str
    subject: str
    due: str
    done: bool


class RecentGradeItem(BaseModel):
    subject: str
    score: float
    max: float


class StudentPortalData(BaseModel):
    name: str
    className: str
    section: str
    attendancePct: float
    avgMarks: float
    rank: int
    todaySchedule: list[TodayClassItem]
    homework: list[StudentHomeworkItem]
    recentGrades: list[RecentGradeItem]
    leaves: list[dict[str, Any]]
    tickets: list[dict[str, Any]]


class ChildSummary(BaseModel):
    id: UUID
    name: str
    className: str
    section: str
    attendancePct: float
    avgMarks: float
    feeStatus: str
    pendingHw: int


class AccountantSummary(BaseModel):
    collectedToday: str
    collectedMonth: str
    pendingDues: int
    payrollRun: str
