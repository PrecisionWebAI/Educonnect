// Helpers shared by every tab builder.

import { avg, dataset, type Dataset, type Derived } from "./compute";
import type { ChartData, Context, Filters, School } from "../types";

export const DEFAULT_FILTERS: Filters = {
    // "" = the school's current session (the page fills it in once the roster is loaded).
    year: "",
    month: "all",
    className: "all",
    section: "all",
    subject: "all",
    teacher: "all",
    department: "all",
    studentStatus: "all",
    gender: "all",
    risk: "all",
    attBand: "all",
    feeType: "all",
    paymentMode: "all",
    feeStatus: "all",
    flow: "all",
    category: "all",
};

// ---- helpers --------------------------------------------------------------------------------

/** The previous period to compare with: last month when a month is chosen, else last year. */
export function previous(f: Filters, ctx: Context): { f: Filters; school: School } | null {
    const { school } = ctx;
    if (f.month !== "all") {
        const idx = school.months.indexOf(f.month);
        return idx > 0 ? { f: { ...f, month: school.months[idx - 1] }, school } : null;
    }
    const at = school.years.indexOf(school.year);
    const prevYear = at >= 0 ? school.years[at + 1] : undefined;
    const prevSchool = prevYear ? ctx.schoolOf(prevYear) : undefined;
    return prevYear && prevSchool ? { f: { ...f, year: prevYear }, school: prevSchool } : null;
}

export function change(now: number, before: number | undefined): number | undefined {
    if (before === undefined || before === 0) return undefined;
    return Math.round(((now - before) / before) * 1000) / 10;
}

/** Group rows by class (or, once a class is chosen, by section) - the drill-down axis. */
export function groupByScope(rows: Derived[], f: Filters) {
    const bySection = f.className !== "all";
    const groups = new Map<string, Derived[]>();
    for (const row of rows) {
        const key = bySection ? row.classSection : row.className;
        const list = groups.get(key);
        if (list) list.push(row);
        else groups.set(key, [row]);
    }
    const entries = [...groups.entries()].map(([label, list]) => ({
        label,
        rows: list,
        section: list[0].section,
        classLevel: list[0].classLevel,
    }));
    entries.sort((a, b) => a.classLevel - b.classLevel || a.label.localeCompare(b.label));
    return { entries, bySection };
}

export function clickScope(f: Filters): Pick<ChartData, "clickFilter" | "clickValueKey"> {
    return f.className === "all"
        ? { clickFilter: "className" }
        : { clickFilter: "section", clickValueKey: "section" };
}

/** One value per month of the year. A trend ignores the month filter: the months are its axis. */
export function perMonth<T>(
    ctx: Context,
    f: Filters,
    skip: (keyof Filters)[],
    make: (d: Dataset) => T,
) {
    const { school } = ctx;
    return Array.from({ length: school.elapsed }, (_, m) => ({
        month: school.months[m],
        value: make(dataset(school, { ...f, month: school.months[m] }, skip)),
    }));
}

export const activeOf = (rows: Derived[]) => rows.filter((d) => d.status === "Active");
export const withWindow = (rows: Derived[]) => rows.filter((d) => d.attMonths.length > 0);
export const markedMarks = (rows: Derived[]) =>
    rows.flatMap((d) => (d.marks === null ? [] : [d.marks]));

export function attendanceOf(rows: Derived[]) {
    return avg(withWindow(rows).map((d) => d.attendancePct));
}

export function worstBest(entries: { label: string; rows: Derived[] }[]) {
    const scored = entries
        .map((e) => ({ label: e.label, value: attendanceOf(e.rows) }))
        .filter((e) => e.value > 0)
        .sort((a, b) => a.value - b.value);
    return { worst: scored[0], best: scored[scored.length - 1] };
}

export const round1 = (n: number) => Math.round(n * 10) / 10;

/** Joined / left inside the chosen window (the whole year when no month is chosen). */
export function movement(ds: Dataset) {
    const joined = ds.rows.filter(
        (d) => d.joinedMonth !== null && ds.window.includes(d.joinedMonth),
    ).length;
    const gone = ds.rows.filter(
        (d) => d.leftMonth !== null && ds.window.includes(d.leftMonth),
    ).length;
    return { joined, gone, dropout: ds.rows.length ? (gone / ds.rows.length) * 100 : 0 };
}

/** Staff present % for the window (a month, or the session so far) and the monthly payroll. */
export function staffOf(school: School, f: Filters) {
    const idx = school.months.indexOf(f.month);
    const values =
        f.month !== "all" && idx >= 0
            ? [school.staff.presentPct[idx]]
            : school.staff.presentPct.slice(0, school.elapsed);
    const marked = values.filter((v): v is number => v !== null && v !== undefined);
    return { present: avg(marked), monthlyPayroll: school.staff.payrollMonthly };
}
