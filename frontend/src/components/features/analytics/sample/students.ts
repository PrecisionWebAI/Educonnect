// Students tab: enrolment, attendance and results - the student's own metrics only.

import { avg, dataset, sum } from "./compute";
import { hashString, makeRng } from "./rng";
import {
    activeOf,
    attendanceOf,
    change,
    clickScope,
    groupByScope,
    markedMarks,
    movement,
    perMonth,
    previous,
    round1,
    withWindow,
    worstBest,
} from "./shared";
import { num, pct } from "../format";
import { Context, Filters, TabData } from "../types";

// ---- Students -------------------------------------------------------------------------------

export function students(f: Filters, ctx: Context): TabData {
    const ds = dataset(ctx.school, f);
    const active = activeOf(ds.rows);
    const { joined, gone, dropout } = movement(ds);
    const sectionsCount = new Set(ds.rows.map((d) => d.classSection)).size || 1;
    const atRisk = active.filter((d) => d.risk === "High").length;

    const { entries } = groupByScope(activeOf(dataset(ctx.school, f, ["studentStatus"]).rows), f);
    const genderDs = dataset(ctx.school, f, ["gender"]);
    const statusDs = dataset(ctx.school, f, ["studentStatus"]);
    const riskDs = dataset(ctx.school, f, ["risk"]);
    const flow = perMonth(ctx, f, ["studentStatus"], (d) => {
        const m = d.window[0];
        return {
            admissions: d.rows.filter((r) => r.joinedMonth === m).length,
            withdrawals: d.rows.filter((r) => r.leftMonth === m).length,
        };
    });

    return {
        kpis: [
            {
                id: "total",
                label: "Students on roll",
                value: num(active.length),
                tone: "teal",
                hint: "Active",
            },
            {
                id: "new",
                label: "New admissions",
                value: num(joined),
                tone: "mint",
                hint: f.month === "all" ? "This year" : f.month,
            },
            {
                id: "left",
                label: "Withdrawals",
                value: num(gone),
                tone: "coral",
                lowerIsBetter: true,
                hint: "Left + transferred",
            },
            {
                id: "dropout",
                label: "Dropout rate",
                value: pct(dropout),
                tone: "coral",
                lowerIsBetter: true,
            },
            {
                id: "risk",
                label: "At-risk students",
                value: num(atRisk),
                tone: "amber",
                hint: "High risk score",
            },
            {
                id: "strength",
                label: "Avg class strength",
                value: num(active.length / sectionsCount),
                tone: "forest",
                hint: "Per section",
            },
        ],
        insights: [
            `${num(joined)} new admissions and ${num(gone)} withdrawals - a dropout rate of ${pct(dropout)}.`,
            `${num(atRisk)} students are at high risk (falling attendance, fees pending or low marks).`,
        ],
        appliesTo: ["year", "month", "className", "section", "studentStatus", "gender", "risk"],
        sample: false,
        charts: [
            {
                id: "enrol",
                title:
                    f.className === "all"
                        ? "Enrolment by class"
                        : `Enrolment by section (${f.className})`,
                kind: "bar",
                switchable: ["bar", "hbar", "line"],
                format: "num",
                index: "label",
                categories: ["Students"],
                data: entries.map((e) => ({
                    label: e.label,
                    section: e.section,
                    Students: e.rows.length,
                })),
                ...clickScope(f),
            },
            {
                id: "gender",
                title: "Boys and girls",
                kind: "donut",
                switchable: ["donut", "bar"],
                format: "num",
                index: "label",
                categories: ["value"],
                data: ["Boys", "Girls"].map((g) => ({
                    label: g,
                    value: genderDs.rows.filter((d) => d.gender === g && d.status === "Active")
                        .length,
                })),
                clickFilter: "gender",
            },
            {
                id: "status",
                title: "Student status",
                kind: "donut",
                switchable: ["donut", "bar"],
                format: "num",
                index: "label",
                categories: ["value"],
                data: ["Active", "Left", "Transferred"].map((s) => ({
                    label: s,
                    value: statusDs.rows.filter((d) => d.status === s).length,
                })),
                clickFilter: "studentStatus",
            },
            {
                id: "flow",
                title: "Admissions and withdrawals by month",
                kind: "bar",
                switchable: ["bar", "line"],
                format: "num",
                index: "label",
                categories: ["Admissions", "Withdrawals"],
                data: flow.map((m) => ({
                    label: m.month,
                    Admissions: m.value.admissions,
                    Withdrawals: m.value.withdrawals,
                })),
            },
            {
                id: "risk",
                title: "Risk level",
                kind: "donut",
                switchable: ["donut", "bar"],
                format: "num",
                index: "label",
                categories: ["value"],
                data: ["High", "Medium", "Low"].map((r) => ({
                    label: r,
                    value: riskDs.rows.filter((d) => d.risk === r && d.status === "Active").length,
                })),
                clickFilter: "risk",
            },
        ],
        table: {
            title: "Students",
            columns: [
                { key: "name", header: "Student" },
                { key: "admissionNo", header: "Admission no." },
                { key: "section", header: "Class-section" },
                { key: "gender", header: "Gender" },
                { key: "status", header: "Status" },
                { key: "attendance", header: "Attendance", format: "pct", align: "right" },
                { key: "marks", header: "Avg marks", format: "pct", align: "right" },
                { key: "risk", header: "Risk" },
            ],
            rows: ds.rows.map((d) => ({
                id: d.id,
                name: d.name,
                admissionNo: d.admissionNo,
                section: d.classSection,
                gender: d.gender,
                status: d.status,
                attendance: round1(d.attendancePct),
                marks: d.marks === null ? "-" : round1(d.marks),
                risk: d.risk,
            })),
            searchKeys: ["name", "admissionNo", "section"],
            sortKey: "attendance",
            sortDir: "asc",
        },
    };
}

// ---- Attendance -----------------------------------------------------------------------------

export function attendance(f: Filters, ctx: Context): TabData {
    const ds = dataset(ctx.school, f);
    const live = withWindow(ds.rows);
    const bandRows = withWindow(dataset(ctx.school, f, ["attBand"]).rows);
    const { entries } = groupByScope(bandRows, f);
    const { worst, best } = worstBest(entries);
    const baseAtt = attendanceOf(ds.rows);
    const chronic = live.filter((d) => d.attendancePct < 75).length;

    // Monthly trend for the year; a chosen month shows its four weeks instead (estimated split).
    let trend: { label: string; Attendance: number }[];
    if (f.month !== "all") {
        const rng = makeRng(hashString(`weeks:${f.year}:${f.month}:${f.className}:${f.section}`));
        trend = ["Week 1", "Week 2", "Week 3", "Week 4"].map((label) => ({
            label,
            Attendance: round1(Math.max(0, Math.min(100, baseAtt + (rng.next() - 0.5) * 4))),
        }));
    } else {
        trend = perMonth(ctx, f, ["attBand"], (d) => attendanceOf(d.rows)).map((m) => ({
            label: m.month,
            Attendance: round1(m.value),
        }));
    }
    const rng = makeRng(hashString(`weekday:${f.year}`));
    const offsets = [-3.5, 0.5, 1.2, 0.8, -2.2, -4];
    const weekday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((label, i) => ({
        label,
        Attendance: round1(Math.max(0, Math.min(100, baseAtt + offsets[i] + (rng.next() - 0.5)))),
    }));

    const lowRooms = groupByScope(bandRows, {
        ...f,
        className: f.className === "all" ? "x" : f.className,
    })
        .entries.map((e) => ({ label: e.label, value: attendanceOf(e.rows), rows: e.rows }))
        .filter((e) => e.value > 0 && e.value < 82)
        .sort((a, b) => a.value - b.value);
    const insights: string[] = [];
    if (worst && best)
        insights.push(
            `Best attendance: ${best.label} (${pct(best.value)}). Lowest: ${worst.label} (${pct(worst.value)}).`,
        );
    insights.push(`${num(chronic)} students are below 75% attendance and may need a call home.`);

    return {
        kpis: [
            {
                id: "avg",
                label: "Average attendance",
                value: pct(baseAtt),
                tone: "mint",
                hint: f.month === "all" ? "Year to date" : f.month,
            },
            {
                id: "chronic",
                label: "Chronic absentees",
                value: num(chronic),
                tone: "coral",
                lowerIsBetter: true,
                hint: "Below 75%",
            },
            {
                id: "top",
                label: "Attendance 95%+",
                value: num(live.filter((d) => d.attendancePct >= 95).length),
                tone: "teal",
                hint: "Students",
            },
            {
                id: "best",
                label: "Best class",
                value: best ? best.label : "-",
                tone: "forest",
                hint: best ? pct(best.value) : undefined,
            },
            {
                id: "worst",
                label: "Lowest class",
                value: worst ? worst.label : "-",
                tone: "amber",
                hint: worst ? pct(worst.value) : undefined,
            },
            {
                id: "days",
                label: "Absent days",
                value: num(sum(live.map((d) => d.absentDays))),
                tone: "coral",
                lowerIsBetter: true,
                hint: "All students",
            },
        ],
        insights,
        alerts: lowRooms.slice(0, 3).map((e) => ({
            id: `att-${e.label}`,
            level: "warning" as const,
            text: `${e.label} attendance is ${pct(e.value)} - below the 82% line.`,
            apply: { className: e.rows[0].className, section: e.rows[0].section },
        })),
        appliesTo: [
            "year",
            "month",
            "className",
            "section",
            "studentStatus",
            "gender",
            "risk",
            "attBand",
        ],
        sample: false,
        charts: [
            {
                id: "trend",
                title:
                    f.month === "all" ? "Attendance by month" : `Attendance by week (${f.month})`,
                kind: "line",
                switchable: ["line", "bar"],
                format: "pct",
                index: "label",
                categories: ["Attendance"],
                data: trend,
                sample: f.month !== "all",
                note: f.month !== "all" ? "The weekly split is an estimate." : undefined,
            },
            {
                id: "class",
                title:
                    f.className === "all"
                        ? "Attendance by class"
                        : `Attendance by section (${f.className})`,
                kind: "bar",
                switchable: ["bar", "hbar", "line"],
                format: "pct",
                index: "label",
                categories: ["Attendance"],
                data: entries.map((e) => ({
                    label: e.label,
                    section: e.section,
                    Attendance: round1(attendanceOf(e.rows)),
                })),
                ...clickScope(f),
            },
            {
                id: "weekday",
                title: "Attendance by weekday",
                kind: "bar",
                switchable: ["bar", "line"],
                format: "pct",
                index: "label",
                categories: ["Attendance"],
                data: weekday,
                sample: true,
                note: "The weekday split is an estimate.",
            },
            {
                id: "band",
                title: "Attendance bands",
                kind: "donut",
                switchable: ["donut", "bar"],
                format: "num",
                index: "label",
                categories: ["value"],
                data: ["95% and above", "85-95%", "75-85%", "Below 75%"].map((b) => ({
                    label: b,
                    value: bandRows.filter((d) => d.attBand === b).length,
                })),
                clickFilter: "attBand",
            },
        ],
        table: {
            title: "Student attendance",
            columns: [
                { key: "name", header: "Student" },
                { key: "section", header: "Class-section" },
                { key: "attendance", header: "Attendance", format: "pct", align: "right" },
                { key: "absent", header: "Absent days", format: "num", align: "right" },
                { key: "band", header: "Band" },
                { key: "risk", header: "Risk" },
            ],
            rows: live.map((d) => ({
                id: d.id,
                name: d.name,
                section: d.classSection,
                attendance: round1(d.attendancePct),
                absent: d.absentDays,
                band: d.attBand,
                risk: d.risk,
            })),
            searchKeys: ["name", "section"],
            sortKey: "attendance",
            sortDir: "asc",
        },
    };
}

// ---- Results (the student's own marks) -----------------------------------------------------

const GRADES: { label: string; min: number }[] = [
    { label: "A (80%+)", min: 80 },
    { label: "B (60-80%)", min: 60 },
    { label: "C (40-60%)", min: 40 },
    { label: "D (below 40%)", min: 0 },
];
const gradeOf = (marks: number) => GRADES.find((g) => marks >= g.min)?.label ?? GRADES[3].label;

export function results(f: Filters, ctx: Context): TabData {
    const ds = dataset(ctx.school, f);
    const active = activeOf(ds.rows);
    const marked = active.filter((d) => d.marks !== null);
    const scores = marked.map((d) => d.marks as number);
    const { entries } = groupByScope(marked, f);
    const prev = previous(f, ctx);
    const before = prev ? avg(markedMarks(activeOf(dataset(prev.school, prev.f).rows))) : undefined;
    const top = [...marked].sort((a, b) => (b.marks as number) - (a.marks as number))[0];
    const weak = marked.filter((d) => (d.marks as number) < 40);
    const classAvg = entries
        .map((e) => ({ label: e.label, value: avg(markedMarks(e.rows)) }))
        .sort((a, b) => a.value - b.value);

    const insights: string[] = [];
    if (top)
        insights.push(`${top.name} (${top.classSection}) leads with ${pct(top.marks as number)}.`);
    if (weak.length) insights.push(`${num(weak.length)} students are below 40% and need support.`);
    if (classAvg.length > 1)
        insights.push(
            `${classAvg[classAvg.length - 1].label} scores highest (${pct(classAvg[classAvg.length - 1].value)}); ${classAvg[0].label} lowest (${pct(classAvg[0].value)}).`,
        );

    return {
        kpis: [
            {
                id: "avg",
                label: "Average marks",
                value: pct(avg(scores)),
                delta: change(avg(scores), before),
                tone: "teal",
            },
            {
                id: "pass",
                label: "Students passing",
                value: pct(
                    scores.length
                        ? (scores.filter((s) => s >= 40).length / scores.length) * 100
                        : 0,
                ),
                tone: "mint",
                hint: "40% and above",
            },
            {
                id: "a",
                label: "Scoring 80%+",
                value: num(scores.filter((s) => s >= 80).length),
                tone: "forest",
            },
            {
                id: "weak",
                label: "Below 40%",
                value: num(weak.length),
                tone: "coral",
                lowerIsBetter: true,
            },
            {
                id: "nomarks",
                label: "No marks yet",
                value: num(active.length - marked.length),
                tone: "amber",
            },
            {
                id: "top",
                label: "Top score",
                value: scores.length ? pct(Math.max(...scores)) : "-",
                tone: "mint",
                hint: top?.name,
            },
        ],
        insights,
        appliesTo: ["year", "month", "className", "section", "studentStatus", "gender", "risk"],
        sample: false,
        charts: [
            {
                id: "class-marks",
                title:
                    f.className === "all"
                        ? "Average marks by class"
                        : `Average marks by section (${f.className})`,
                kind: "bar",
                switchable: ["bar", "hbar", "line"],
                format: "pct",
                index: "label",
                categories: ["Marks"],
                data: entries.map((e) => ({
                    label: e.label,
                    section: e.section,
                    Marks: round1(avg(markedMarks(e.rows))),
                })),
                ...clickScope(f),
            },
            {
                id: "grades",
                title: "Grade distribution",
                kind: "donut",
                switchable: ["donut", "bar"],
                format: "num",
                index: "label",
                categories: ["value"],
                data: GRADES.map((g) => ({
                    label: g.label,
                    value: marked.filter((d) => gradeOf(d.marks as number) === g.label).length,
                })),
            },
            {
                id: "gender-marks",
                title: "Average marks by gender",
                kind: "bar",
                switchable: ["bar", "donut"],
                format: "pct",
                index: "label",
                categories: ["Marks"],
                data: ["Boys", "Girls"].map((g) => ({
                    label: g,
                    Marks: round1(avg(markedMarks(marked.filter((d) => d.gender === g)))),
                })),
                clickFilter: "gender",
            },
            {
                id: "marks-risk",
                title: "Students by risk level",
                kind: "donut",
                switchable: ["donut", "bar"],
                format: "num",
                index: "label",
                categories: ["value"],
                data: ["High", "Medium", "Low"].map((r) => ({
                    label: r,
                    value: active.filter((d) => d.risk === r).length,
                })),
                clickFilter: "risk",
            },
        ],
        table: {
            title: "Student results",
            columns: [
                { key: "name", header: "Student" },
                { key: "section", header: "Class-section" },
                { key: "marks", header: "Avg marks", format: "pct", align: "right" },
                { key: "grade", header: "Grade" },
                { key: "attendance", header: "Attendance", format: "pct", align: "right" },
                { key: "risk", header: "Risk" },
            ],
            rows: marked.map((d) => ({
                id: d.id,
                name: d.name,
                section: d.classSection,
                marks: round1(d.marks as number),
                grade: gradeOf(d.marks as number),
                attendance: round1(d.attendancePct),
                risk: d.risk,
            })),
            searchKeys: ["name", "section", "grade"],
            sortKey: "marks",
            sortDir: "asc",
        },
    };
}
