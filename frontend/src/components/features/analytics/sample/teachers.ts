// Teachers tab: the staff only - headcount, workload, attendance, leave and substitutions.
// Student results and the syllabus belong to Students and Courses; pay belongs to Finance.

import { avg, monthWindow, sum } from "./compute";
import { staffOf } from "./shared";
import { leaveByType } from "./staff";
import { byTeacher, lessons, type TeacherRow } from "./teaching";
import { num, pct } from "../format";
import type { AlertData, ChartData, Context, DetailData, Filters, School, TabData } from "../types";

export function teacherRows(school: School, f: Filters) {
    const months = monthWindow(school, f.month).length;
    return byTeacher(lessons(school, f), staffOf(school, f).present, school.year, months);
}

export function teachers(f: Filters, ctx: Context): TabData {
    const { school } = ctx;
    const months = monthWindow(school, f.month).length;
    const rows = teacherRows(school, f);
    // Charts that pick a teacher or a department keep every one of them visible.
    const everyone = teacherRows(school, { ...f, teacher: "all" });
    // One bar per teacher, stacked by subject: the segment is how many class-sections of that
    // subject the teacher takes. Every teacher stays visible while one is chosen.
    const subjects = [...new Set(everyone.flatMap((t) => t.subjects))].sort();
    const subjectStack = [...everyone]
        .sort((a, b) => b.lessons.length - a.lessons.length || a.name.localeCompare(b.name))
        .map((t) => {
            const row: Record<string, string | number> = { label: t.name };
            for (const subject of subjects)
                row[subject] = new Set(
                    t.lessons.filter((l) => l.subject === subject).map((l) => l.room),
                ).size;
            return row;
        });

    const rooms = new Set(rows.flatMap((t) => t.lessons.map((l) => l.room))).size;
    const students = sum(rows.map((t) => t.students));
    const present = rows.length ? avg(rows.map((t) => t.attendance)) : 0;

    const heaviest = [...rows].sort((a, b) => b.periods - a.periods)[0];
    const lowest = [...rows].sort((a, b) => a.attendance - b.attendance)[0];
    const subs = [...rows].sort((a, b) => b.subsGiven - a.subsGiven)[0];
    const insights: string[] = [];
    if (heaviest)
        insights.push(
            `${heaviest.name} has the heaviest load: ${num(heaviest.periods)} periods a week.`,
        );
    if (subs && subs.subsGiven > 0)
        insights.push(`${subs.name} covered the most substitutions (${num(subs.subsGiven)}).`);
    if (lowest)
        insights.push(`${lowest.name} has the lowest attendance (${pct(lowest.attendance)}).`);

    const alerts: AlertData[] = [];
    for (const t of rows.filter((r) => r.periods > 30).slice(0, 2))
        alerts.push({
            id: `load-${t.id}`,
            level: "warning",
            text: `${t.name} teaches ${num(t.periods)} periods a week - above 30.`,
            apply: { teacher: t.name },
        });
    const pending = sum(rows.map((t) => t.pendingLeaves));
    if (pending > 0)
        alerts.push({
            id: "pending",
            level: "info",
            text: `${num(pending)} leave requests are waiting for approval.`,
        });
    for (const t of rows.filter((r) => r.attendance < 85).slice(0, 2))
        alerts.push({
            id: `att-${t.id}`,
            level: "danger",
            text: `${t.name}'s attendance is ${pct(t.attendance)}.`,
            apply: { teacher: t.name },
        });

    const bar = (
        id: string,
        title: string,
        format: "num" | "pct",
        categories: string[],
        make: (t: TeacherRow) => Record<string, number>,
        sample = false,
    ): ChartData => ({
        id,
        title,
        kind: "hbar",
        switchable: ["hbar", "bar", "line"],
        format,
        index: "label",
        categories,
        data: everyone.map((t) => ({ label: t.name, ...make(t) })),
        clickFilter: "teacher",
        sample,
    });

    const teacherIds = new Set(rows.map((t) => t.id));
    return {
        kpis: [
            {
                id: "teachers",
                label: "Teachers",
                value: num(rows.length),
                tone: "teal",
                hint: `${num(rooms)} class-sections covered`,
            },
            {
                id: "load",
                label: "Avg periods / week",
                value: num(rows.length ? sum(rows.map((t) => t.periods)) / rows.length : 0),
                tone: "mint",
                hint: "Per teacher",
            },
            {
                id: "ratio",
                label: "Students per teacher",
                value: num(rows.length ? students / rows.length : 0),
                tone: "amber",
            },
            {
                id: "attendance",
                label: "Teacher attendance",
                value: pct(present),
                tone: "forest",
                hint: months ? "Selected period" : undefined,
            },
            {
                id: "leave",
                label: "Leave days",
                value: num(sum(rows.map((t) => t.leaveDays))),
                tone: "coral",
                lowerIsBetter: true,
                hint: `${num(pending)} pending`,
            },
            {
                id: "subs",
                label: "Substitutions",
                value: num(sum(rows.map((t) => t.subsGiven))),
                tone: "teal",
                hint: "Classes covered",
            },
        ],
        alerts,
        insights,
        appliesTo: ["year", "month", "department", "subject", "teacher", "className", "section"],
        sample: false,
        charts: [
            bar("load", "Periods per week", "num", ["Periods"], (t) => ({ Periods: t.periods })),
            {
                id: "teacher-subjects",
                title: "Subjects each teacher takes (classes per subject)",
                kind: "hbar",
                switchable: ["hbar"],
                format: "num",
                stacked: true,
                index: "label",
                categories: subjects,
                data: subjectStack,
                previewRows: 8,
                clickFilter: "teacher",
            },
            bar(
                "t-att",
                "Teacher attendance",
                "pct",
                ["Attendance"],
                (t) => ({ Attendance: t.attendance }),
                true,
            ),
            {
                id: "leave-type",
                title: "Leave by type",
                kind: "donut",
                switchable: ["donut", "bar"],
                format: "num",
                index: "label",
                categories: ["value"],
                data: leaveByType(school, months, teacherIds),
                sample: true,
            },
            bar(
                "subs",
                "Substitutions given and taken",
                "num",
                ["Given", "Taken"],
                (t) => ({ Given: t.subsGiven, Taken: t.subsTaken }),
                true,
            ),
        ],
        table: {
            title: "Teachers",
            columns: [
                { key: "name", header: "Teacher" },
                { key: "department", header: "Department" },
                { key: "subjects", header: "Subjects" },
                { key: "rooms", header: "Classes", format: "num", align: "right" },
                { key: "students", header: "Students", format: "num", align: "right" },
                { key: "periods", header: "Periods / wk", format: "num", align: "right" },
                { key: "free", header: "Free / wk", format: "num", align: "right" },
                { key: "attendance", header: "Attendance", format: "pct", align: "right" },
                { key: "leave", header: "Leave days", format: "num", align: "right" },
                { key: "given", header: "Subs given", format: "num", align: "right" },
                { key: "taken", header: "Subs taken", format: "num", align: "right" },
            ],
            rows: rows.map((t) => ({
                id: `teacher:${t.id}`,
                name: t.name,
                department: t.department,
                subjects: t.subjects.join(", "),
                rooms: t.rooms,
                students: t.students,
                periods: t.periods,
                free: t.freePeriods,
                attendance: t.attendance,
                leave: t.leaveDays,
                given: t.subsGiven,
                taken: t.subsTaken,
            })),
            searchKeys: ["name", "department", "subjects"],
            sortKey: "periods",
            sortDir: "desc",
        },
    };
}

/** Side panel for a teacher row: their workload, nothing about results or pay. */
export function teacherDetail(
    teacherId: string,
    filters: Filters,
    school: School,
): DetailData | null {
    const wide: Filters = {
        ...filters,
        month: "all",
        teacher: "all",
        subject: "all",
        department: "all",
    };
    const row = teacherRows(school, wide).find((t) => t.id === teacherId);
    if (!row) return null;
    return {
        title: row.name,
        subtitle: `${row.department} · ${row.subjects.join(", ")}`,
        stats: [
            { label: "Classes taught", value: num(row.rooms) },
            { label: "Students", value: num(row.students) },
            { label: "Periods / week", value: num(row.periods) },
            { label: "Free periods / week", value: num(row.freePeriods) },
            { label: "Attendance", value: pct(row.attendance) },
            { label: "Leave days", value: num(row.leaveDays) },
            { label: "Substitutions given", value: num(row.subsGiven) },
            { label: "Substitutions taken", value: num(row.subsTaken) },
        ],
        chart: {
            id: "teacher-periods",
            title: "Periods per week by class and subject",
            kind: "hbar",
            switchable: ["hbar", "bar"],
            format: "num",
            index: "label",
            categories: ["Periods"],
            data: row.lessons.map((l) => ({
                label: `${l.classSection} ${l.subject}`,
                Periods: l.periods,
            })),
        },
    };
}
