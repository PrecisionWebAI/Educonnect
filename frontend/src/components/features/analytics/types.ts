// Shared types for the Analytics area. A tab's data is always one `TabData`: the KPIs, the
// table and every chart are built from the same filtered dataset, so they cannot disagree.

export type TabId = "Overview" | "Students" | "Teachers" | "Courses" | "Finance";

/** `"all"` means "no restriction" for every field. */
export interface Filters {
    year: string;
    month: string;
    className: string;
    section: string;
    subject: string;
    teacher: string;
    department: string;
    // Tab-specific
    studentStatus: string;
    gender: string;
    risk: string;
    attBand: string;
    feeType: string;
    paymentMode: string;
    feeStatus: string;
    flow: string;
    category: string;
}

export type FilterKey = keyof Filters;

export type ValueFormat = "num" | "pct" | "inr" | "text";

export interface KpiData {
    id: string;
    label: string;
    value: string;
    /** Change against the previous period, in percent. Omitted when there is nothing to compare. */
    delta?: number;
    /** `true` when a rise is bad (dues, dropout), so the badge colours it red. */
    lowerIsBetter?: boolean;
    hint?: string;
    tone?: "teal" | "mint" | "amber" | "forest" | "coral";
}

export interface AlertData {
    id: string;
    level: "warning" | "danger" | "info";
    text: string;
    /** Clicking an alert narrows the filters, e.g. to the class it is about. */
    apply?: Partial<Filters>;
}

export type ChartKind = "bar" | "hbar" | "line" | "donut";

export interface ChartData {
    id: string;
    title: string;
    kind: ChartKind;
    /** Kinds the user may switch to (the first is the current one). */
    switchable?: ChartKind[];
    data: Record<string, string | number>[];
    index: string;
    categories: string[];
    format: ValueFormat;
    /** Bars stack their categories into one bar per row (instead of standing side by side). */
    stacked?: boolean;
    /** Only this many rows show on the card; "View details" opens the rest in a dialog. */
    previewRows?: number;
    /** Clicking a bar or a slice sets this filter to the clicked value (cross-filter, drill-down). */
    clickFilter?: FilterKey;
    /** The filter value to set for a clicked row, when it differs from the row's label. */
    clickValueKey?: string;
    sample?: boolean;
    note?: string;
}

export interface TableColumn {
    key: string;
    header: string;
    format?: ValueFormat;
    align?: "left" | "right";
    hidden?: boolean;
}

export type TableRow = Record<string, string | number>;

export interface TableData {
    title: string;
    columns: TableColumn[];
    rows: TableRow[];
    searchKeys: string[];
    /** Column rows are first sorted by, and its direction. */
    sortKey?: string;
    sortDir?: "asc" | "desc";
}

export interface TabData {
    kpis: KpiData[];
    alerts?: AlertData[];
    insights: string[];
    charts: ChartData[];
    table: TableData;
    /** Which filters this tab responds to; the rest are shown disabled. */
    appliesTo: FilterKey[];
    sample: boolean;
}

export interface DetailData {
    title: string;
    subtitle?: string;
    stats: { label: string; value: string }[];
    chart?: ChartData;
}

// ---- The school's facts -----------------------------------------------------------------------
// One shape for both sources: built from the live roster API, or generated as sample data
// where the school has no records yet. Every tab reads only this.

export interface AnalyticsStudent {
    id: string;
    name: string;
    admissionNo: string;
    /** The class-section (classroom) id - what teacher assignments point at. */
    room: string;
    className: string;
    /** Position of the class in the school (Nursery = 0), for ordering. */
    classLevel: number;
    section: string;
    gender: string;
    status: "Active" | "Left" | "Transferred";
    /** 0-11 (session start = 0) when the child joined this session; null otherwise. */
    joinedMonth: number | null;
    /** 0-11 when the child left this session; null while on the roll. */
    leftMonth: number | null;
    /** Attendance % per month; null where nothing was marked. */
    attendance: (number | null)[];
    /** Share of marks scored over the exams sat; null when there are none. */
    marks: number | null;
    /** {fee type: amount due in each of the 12 months}. */
    expected: Record<string, number[]>;
    /** {fee type: amount paid in each of the 12 months}. */
    paid: Record<string, number[]>;
    paymentMode: string;
}

export interface SchoolClass {
    id: string;
    className: string;
    section: string;
    level: number;
}

export type LivePart =
    "students" | "attendance" | "marks" | "fees" | "staffAttendance" | "payroll" | "teachers";

export interface School {
    year: string;
    years: string[];
    /** Month names, session start first. */
    months: string[];
    /** Months of the session that have started. */
    elapsed: number;
    classes: SchoolClass[];
    students: AnalyticsStudent[];
    teachers: { id: string; name: string }[];
    assignments: { room: string; subject: string; teacherId: string }[];
    feeTypes: string[];
    paymentModes: string[];
    staff: { presentPct: (number | null)[]; payrollMonthly: number };
    /** Which parts came from real records (the others are sample data). */
    live: Record<LivePart, boolean>;
}

/** What a tab needs to compute: the chosen session's school and, for "vs last year", the one before. */
export interface Context {
    school: School;
    schoolOf: (year: string) => School | undefined;
}
