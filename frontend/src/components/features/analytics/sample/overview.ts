// Overview tab: what no single tab can show because it mixes areas - money in and out
// (fees, salaries, other income and costs) and how students, teachers and fees relate.

import { avg, dataset, sum } from "./compute";
import {
    DEFAULT_FILTERS,
    activeOf,
    attendanceOf,
    change,
    groupByScope,
    previous,
    round1,
} from "./shared";
import { monthlyMoney, summary, totalOf } from "./money";
import { OTHER_INCOME } from "./catalog";
import { inr, num, pct } from "../format";
import type { AlertData, Context, DetailData, Filters, School, TabData } from "../types";

/** The school as a whole: only the year and month apply here. */
const wide = (f: Filters): Filters => ({ ...DEFAULT_FILTERS, year: f.year, month: f.month });

export function overview(input: Filters, ctx: Context): TabData {
    const { school } = ctx;
    const f = wide(input);
    const now = summary(school, f.month);
    const prev = previous(f, ctx);
    const before = prev ? summary(prev.school, prev.f.month) : undefined;
    const ds = dataset(school, f);
    const active = activeOf(ds.rows);
    const net = now.inflow - now.outflow;
    const rate = now.feesDue ? (now.fees / now.feesDue) * 100 : 0;
    const due = sum(ds.rows.map((d) => d.due));
    const burden = now.fees ? (now.salary / now.fees) * 100 : 0;

    const monthly = monthlyMoney(school);
    const sources = [
        { label: "Student fees", value: now.fees },
        ...OTHER_INCOME.map((c) => ({ label: c, value: now.income[c] ?? 0 })),
    ];
    const costs = Object.keys(now.expense).map((c) => ({ label: c, value: now.expense[c] }));

    const { entries } = groupByScope(active, { ...f, className: "all" });

    const attendance = attendanceOf(ds.rows);
    const staffPresent = avg(
        school.staff.presentPct.slice(0, school.elapsed).filter((v): v is number => v !== null),
    );
    const health = Math.round(attendance * 0.35 + Math.min(100, rate) * 0.35 + staffPresent * 0.3);
    const lastThree = monthly.slice(-3).map((m) => totalOf(m.income) - totalOf(m.expense));

    const insights = [
        `Health score ${health}/100 - attendance ${pct(attendance)}, fee collection ${pct(rate)}, staff present ${pct(staffPresent)}.`,
        `Each student pays ${inr(active.length ? now.fees / active.length : 0)} in fees and costs ${inr(active.length ? now.outflow / active.length : 0)} to run.`,
    ];
    if (lastThree.length)
        insights.push(
            `At the recent pace, next month ends about ${inr(avg(lastThree))} ${avg(lastThree) >= 0 ? "ahead" : "behind"}.`,
        );

    const alerts: AlertData[] = [];
    if (rate < 85 && now.feesDue > 0)
        alerts.push({
            id: "collect",
            level: "danger",
            text: `Only ${pct(rate)} of the fees due have been collected.`,
        });
    if (net < 0)
        alerts.push({
            id: "deficit",
            level: "danger",
            text: `Outflow is ${inr(-net)} more than inflow.`,
        });
    const lowClass = entries
        .map((e) => ({ l: e.label, v: attendanceOf(e.rows) }))
        .filter((e) => e.v > 0 && e.v < 75)
        .sort((a, b) => a.v - b.v)[0];
    if (lowClass)
        alerts.push({
            id: "att",
            level: "warning",
            text: `${lowClass.l} attendance is ${pct(lowClass.v)}.`,
        });

    let cumulative = 0;
    return {
        kpis: [
            {
                id: "in",
                label: "Total inflow",
                value: inr(now.inflow),
                delta: change(now.inflow, before?.inflow),
                tone: "mint",
                hint: "Fees and other income",
            },
            {
                id: "out",
                label: "Total outflow",
                value: inr(now.outflow),
                delta: change(now.outflow, before?.outflow),
                lowerIsBetter: true,
                tone: "coral",
                hint: "Salaries and costs",
            },
            {
                id: "net",
                label: net >= 0 ? "Net surplus" : "Net deficit",
                value: inr(Math.abs(net)),
                tone: net >= 0 ? "forest" : "coral",
            },
            {
                id: "rate",
                label: "Fee collection rate",
                value: pct(rate),
                tone: "teal",
                hint: "Of fees due",
            },
            {
                id: "burden",
                label: "Salary burden",
                value: pct(burden),
                lowerIsBetter: true,
                tone: "amber",
                hint: "Salaries / fees",
            },
            {
                id: "due",
                label: "Outstanding dues",
                value: inr(due),
                lowerIsBetter: true,
                tone: "coral",
                hint: `${num(ds.rows.filter((d) => d.due > 0).length)} students`,
            },
        ],
        alerts,
        insights,
        appliesTo: ["year", "month"],
        sample: false,
        charts: [
            {
                id: "flow",
                title: "Inflow and outflow by month",
                kind: "bar",
                switchable: ["bar", "line"],
                format: "inr",
                index: "label",
                categories: ["Inflow", "Outflow"],
                data: monthly.map((m) => ({
                    label: m.month,
                    Inflow: Math.round(totalOf(m.income)),
                    Outflow: Math.round(totalOf(m.expense)),
                })),
            },
            {
                id: "sources",
                title: "Where the money comes from",
                kind: "donut",
                switchable: ["donut", "bar"],
                format: "inr",
                index: "label",
                categories: ["value"],
                data: sources.map((s) => ({ label: s.label, value: Math.round(s.value) })),
                sample: true,
                note: "Fees are recorded; other income is sample data.",
            },
            {
                id: "costs",
                title: "Where the money goes",
                kind: "donut",
                switchable: ["donut", "bar"],
                format: "inr",
                index: "label",
                categories: ["value"],
                data: costs.map((s) => ({ label: s.label, value: Math.round(s.value) })),
                sample: true,
            },
            {
                id: "cumulative",
                title: "Cumulative net cash",
                kind: "line",
                switchable: ["line", "bar"],
                format: "inr",
                index: "label",
                categories: ["Net cash"],
                data: monthly.map((m) => {
                    cumulative += totalOf(m.income) - totalOf(m.expense);
                    return { label: m.month, "Net cash": Math.round(cumulative) };
                }),
            },
            {
                id: "att-marks",
                title: "Attendance and marks by class",
                kind: "bar",
                switchable: ["bar", "line"],
                format: "pct",
                index: "label",
                categories: ["Attendance", "Marks"],
                data: entries.map((e) => ({
                    label: e.label,
                    Attendance: round1(attendanceOf(e.rows)),
                    Marks: round1(avg(e.rows.flatMap((d) => (d.marks === null ? [] : [d.marks])))),
                })),
            },
        ],
        table: {
            title: "Monthly statement",
            columns: [
                { key: "month", header: "Month" },
                { key: "inflow", header: "Inflow", format: "inr", align: "right" },
                { key: "outflow", header: "Outflow", format: "inr", align: "right" },
                { key: "net", header: "Net", format: "inr", align: "right" },
                { key: "collection", header: "Fees collected", format: "pct", align: "right" },
                { key: "salary", header: "Salary share", format: "pct", align: "right" },
            ],
            rows: monthly
                .filter((m) => f.month === "all" || m.month === f.month)
                .map((m) => {
                    const inflow = totalOf(m.income);
                    const outflow = totalOf(m.expense);
                    const fees = school.feeTypes.reduce((a, t) => a + (m.income[t] ?? 0), 0);
                    const salary = Object.entries(m.expense)
                        .filter(([k]) => k.startsWith("Salaries"))
                        .reduce((a, [, v]) => a + v, 0);
                    return {
                        id: `month:${m.month}`,
                        month: m.month,
                        inflow: Math.round(inflow),
                        outflow: Math.round(outflow),
                        net: Math.round(inflow - outflow),
                        collection: round1(m.feesDue ? (fees / m.feesDue) * 100 : 0),
                        salary: round1(outflow ? (salary / outflow) * 100 : 0),
                    };
                }),
            searchKeys: ["month"],
            sortKey: "month",
            sortDir: "asc",
        },
    };
}

/** Side panel for a month of the statement: its money in and out, line by line. */
export function monthDetail(month: string, school: School): DetailData | null {
    const s = summary(school, month);
    if (!s.months) return null;
    const lines = [
        ...Object.entries(s.income).map(([k, v]) => ({ label: k, Amount: Math.round(v) })),
        ...Object.entries(s.expense).map(([k, v]) => ({ label: k, Amount: -Math.round(v) })),
    ];
    return {
        title: month,
        subtitle: "Money in and out",
        stats: [
            { label: "Inflow", value: inr(s.inflow) },
            { label: "Outflow", value: inr(s.outflow) },
            { label: "Net", value: inr(s.inflow - s.outflow) },
            { label: "Fees collected", value: inr(s.fees) },
            { label: "Salaries", value: inr(s.salary) },
            { label: "Fees due", value: inr(s.feesDue) },
        ],
        chart: {
            id: "month-lines",
            title: "Inflow (+) and outflow (-)",
            kind: "hbar",
            switchable: ["hbar", "bar"],
            format: "inr",
            index: "label",
            categories: ["Amount"],
            data: lines,
        },
    };
}
