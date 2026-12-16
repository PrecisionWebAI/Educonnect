// Turns a school + the active filters into one filtered dataset of derived rows.
// Every tab (KPIs, table, charts) reads from this same list, so they always agree.
// Works the same on live and sample schools.

import type { AnalyticsStudent, Filters, School } from "../types";

export interface Derived extends AnalyticsStudent {
    /** Months in the filter window the child was on the roll. */
    window: number[];
    /** Of those, the months attendance was actually marked. */
    attMonths: number[];
    attendancePct: number;
    absentDays: number;
    expectedTotal: number;
    paidTotal: number;
    due: number;
    monthsPending: number;
    feeStatus: "Paid" | "Partial" | "Unpaid";
    attBand: string;
    riskScore: number;
    risk: "High" | "Medium" | "Low";
    classSection: string;
}

export function monthWindow(school: School, month: string): number[] {
    if (month !== "all") {
        const idx = school.months.indexOf(month);
        return idx >= 0 && idx < school.elapsed ? [idx] : [];
    }
    return Array.from({ length: school.elapsed }, (_, i) => i);
}

export function attBand(pct: number): string {
    if (pct >= 95) return "95% and above";
    if (pct >= 85) return "85-95%";
    if (pct >= 75) return "75-85%";
    return "Below 75%";
}

export function onRoll(s: AnalyticsStudent, month: number): boolean {
    if (s.joinedMonth !== null && s.joinedMonth > month) return false;
    if (s.leftMonth !== null && s.leftMonth <= month) return false;
    return true;
}

const sumOf = (list: number[]) => list.reduce((a, b) => a + b, 0);

function derive(s: AnalyticsStudent, school: School, f: Filters, win: number[]): Derived {
    const months = win.filter((m) => onRoll(s, m));
    const types = f.feeType === "all" ? Object.keys(s.expected) : [f.feeType];
    const attMonths = months.filter(
        (m) => s.attendance[m] !== null && s.attendance[m] !== undefined,
    );

    const attendancePct = attMonths.length
        ? sumOf(attMonths.map((m) => s.attendance[m] as number)) / attMonths.length
        : 0;
    const absentDays = sumOf(
        attMonths.map((m) => Math.round(((100 - (s.attendance[m] as number)) / 100) * 24)),
    );

    const at = (record: Record<string, number[]>, m: number) =>
        sumOf(types.map((t) => record[t]?.[m] ?? 0));
    const expectedTotal = sumOf(months.map((m) => at(s.expected, m)));
    const paidTotal = sumOf(months.map((m) => at(s.paid, m)));
    const due = Math.max(0, expectedTotal - paidTotal);

    // Payments are not tied to a month, so "months pending" is the shortfall in months of
    // this child's usual monthly fee - the same estimate the Dashboard uses.
    const everyMonth = Array.from({ length: school.elapsed }, (_, m) => at(s.expected, m));
    const monthlyRate = school.elapsed ? sumOf(everyMonth) / school.elapsed : 0;
    const monthsPending =
        due > 0.5
            ? Math.max(
                  1,
                  Math.min(school.elapsed, monthlyRate > 0 ? Math.ceil(due / monthlyRate) : 1),
              )
            : 0;
    const feeStatus: Derived["feeStatus"] =
        due <= 0.5 ? "Paid" : paidTotal > 0.5 ? "Partial" : "Unpaid";

    const riskScore = Math.min(
        100,
        Math.round(
            (attMonths.length ? Math.max(0, 100 - attendancePct) * 0.9 : 0) +
                monthsPending * 6 +
                (s.marks !== null ? Math.max(0, 60 - s.marks) * 0.8 : 0),
        ),
    );

    return {
        ...s,
        window: months,
        attMonths,
        attendancePct,
        absentDays,
        expectedTotal,
        paidTotal,
        due,
        monthsPending,
        feeStatus,
        attBand: attBand(attendancePct),
        riskScore,
        risk: riskScore >= 40 ? "High" : riskScore >= 22 ? "Medium" : "Low",
        classSection: `${s.className}-${s.section}`,
    };
}

/**
 * The class-sections taught by the chosen teacher / subject (null = no restriction).
 * Worked out once per dataset, not once per student.
 */
function taughtRooms(school: School, f: Filters): Set<string> | null {
    if (f.subject === "all" && f.teacher === "all") return null;
    const ids = new Set(
        f.teacher === "all"
            ? []
            : school.teachers.filter((t) => t.name === f.teacher).map((t) => t.id),
    );
    const allowed = new Set<string>();
    if (f.teacher !== "all" && ids.size === 0) return allowed;
    for (const a of school.assignments) {
        if (f.subject !== "all" && a.subject !== f.subject) continue;
        if (f.teacher !== "all" && !ids.has(a.teacherId)) continue;
        allowed.add(a.room);
    }
    return allowed;
}

export interface Dataset {
    school: School;
    window: number[];
    /** Rows after every filter. */
    rows: Derived[];
    /** Rows after only the scope filters (not the tab's cross-filters). */
    scoped: Derived[];
}

/**
 * @param skip filters to leave out, so a chart can show every value of the thing it
 *             cross-filters (the donut keeps all its slices while one is selected).
 */
export function dataset(school: School, f: Filters, skip: (keyof Filters)[] = []): Dataset {
    const window = monthWindow(school, f.month);
    const use = (key: keyof Filters) => !skip.includes(key);
    const taught = taughtRooms(school, f);

    const scoped = school.students
        .filter((s) => f.className === "all" || s.className === f.className)
        .filter((s) => f.section === "all" || s.section === f.section)
        .filter((s) => taught === null || taught.has(s.room))
        .map((s) => derive(s, school, f, window));

    const rows = scoped.filter((d) => {
        if (use("studentStatus") && f.studentStatus !== "all" && d.status !== f.studentStatus)
            return false;
        if (use("gender") && f.gender !== "all" && d.gender !== f.gender) return false;
        if (use("risk") && f.risk !== "all" && d.risk !== f.risk) return false;
        if (use("attBand") && f.attBand !== "all" && d.attBand !== f.attBand) return false;
        if (use("feeStatus") && f.feeStatus !== "all" && d.feeStatus !== f.feeStatus) return false;
        if (use("paymentMode") && f.paymentMode !== "all") {
            if (d.paymentMode !== f.paymentMode || d.paidTotal <= 0) return false;
        }
        return true;
    });
    return { school, window, rows, scoped };
}

export const sum = sumOf;
export const avg = (list: number[]) => (list.length ? sumOf(list) / list.length : 0);
