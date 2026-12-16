"""The Analytics roster: one compact record per student plus the school's catalogs.

The screen filters and groups this in the browser, so the payload is **already
aggregated** to student x month (attendance %, fees paid) - never raw attendance or
payment rows. A school of a few thousand students is a few hundred KB.
"""

from pydantic import BaseModel


class ClassInfo(BaseModel):
    #: The `classroom` row (a class-section) - what students and assignments point at.
    id: str
    className: str
    section: str
    #: Position of the class in the school (Nursery = 0), so lists sort 2 before 10.
    level: int
    #: The platform `classname` id - fee heads are filed against this.
    classId: str


class TeacherInfo(BaseModel):
    id: str
    name: str


class AssignmentInfo(BaseModel):
    room: str
    subject: str
    teacherId: str


class FeeHead(BaseModel):
    """What one class owes for one fee type in each month of the session."""

    classId: str
    feeType: str
    monthly: list[float]


class PaidEntry(BaseModel):
    """A student's payments for one fee type in one month (only non-zero ones are sent)."""

    type: str
    month: int
    amount: float
    mode: str


class StudentFacts(BaseModel):
    id: str
    name: str
    admissionNo: str
    room: str
    gender: str
    status: str
    joinedMonth: int | None
    leftMonth: int | None
    #: Attendance % per month of the session; `null` where nothing was marked.
    attendance: list[float | None]
    #: Share of the marks sat that were scored, or `null` when no marks exist.
    marks: float | None
    paid: list[PaidEntry]


class StaffFacts(BaseModel):
    #: Present share of staff attendance per month; `null` where nothing was marked.
    presentPct: list[float | None]
    payrollMonthly: float


class LiveParts(BaseModel):
    """Which parts of the roster come from real records (the rest the screen fills in)."""

    students: bool
    attendance: bool
    marks: bool
    fees: bool
    staffAttendance: bool
    payroll: bool
    teachers: bool


class RosterRead(BaseModel):
    year: str
    years: list[str]
    #: Month names, session start first ("Apr" ... "Mar").
    months: list[str]
    #: Months of the session that have started (12 for a finished one).
    elapsed: int
    classes: list[ClassInfo]
    students: list[StudentFacts]
    teachers: list[TeacherInfo]
    assignments: list[AssignmentInfo]
    feeHeads: list[FeeHead]
    staff: StaffFacts
    live: LiveParts
