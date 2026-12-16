// Courses tab: subjects, syllabus progress and subject results.

import { avg } from "./compute";
import { change, clickScope, previous, round1 } from "./shared";
import { lessons, status, weighted, type Lesson } from "./teaching";
import { num, pct } from "../format";
import { Context, Filters, School, TabData } from "../types";

// ---- Courses --------------------------------------------------------------------------------

function teachingMetrics(school: School, f: Filters) {
    const ls = lessons(school, f);
    return {
        ls,
        marks: round1(weighted(ls, (l) => l.marks)),
        pass: round1(weighted(ls, (l) => l.pass)),
        completion: round1(avg(ls.map((l) => l.completion))),
        planned: ls[0]?.planned ?? 0,
    };
}

export function courses(f: Filters, ctx: Context): TabData {
    const { school } = ctx;
    const now = teachingMetrics(school, f);
    const prev = previous(f, ctx);
    const before = prev ? teachingMetrics(prev.school, prev.f) : undefined;
    const ls = now.ls;
    const subjects = new Set(ls.map((l) => l.subject));
    const onTrack = ls.filter((l) => status(l) === "On track").length;

    // Subject charts keep every subject visible while one is selected.
    const allSubjects = lessons(school, { ...f, subject: "all" });
    const groups = new Map<string, Lesson[]>();
    for (const l of allSubjects) {
        const g = groups.get(l.subject);
        if (g) g.push(l);
        else groups.set(l.subject, [l]);
    }
    const subjectRows = [...groups.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([label, list]) => ({
            label,
            Covered: round1(avg(list.map((l) => l.completion))),
            Planned: list[0].planned,
            Marks: round1(weighted(list, (l) => l.marks)),
        }));

    const bySection = f.className !== "all";
    const scoped = new Map<string, Lesson[]>();
    for (const l of ls) {
        const key = bySection ? l.classSection : l.className;
        const g = scoped.get(key);
        if (g) g.push(l);
        else scoped.set(key, [l]);
    }
    const classRows = [...scoped.entries()]
        .map(([label, list]) => ({
            label,
            section: list[0].section,
            level: list[0].classLevel,
            Pass: round1(weighted(list, (l) => l.pass)),
        }))
        .sort((a, b) => a.level - b.level || a.label.localeCompare(b.label));

    const statuses = ["On track", "Slightly behind", "Behind"].map((label) => ({
        label,
        value: ls.filter((l) => status(l) === label).length,
    }));
    const slowest = [...subjectRows].sort((a, b) => a.Covered - b.Covered)[0];
    const strongest = [...subjectRows].sort((a, b) => b.Marks - a.Marks)[0];
    const behind = ls.filter((l) => status(l) === "Behind");
    const insights: string[] = [];
    if (slowest)
        insights.push(
            `${slowest.label} is furthest behind: ${pct(slowest.Covered)} covered against a plan of ${pct(slowest.Planned)}.`,
        );
    if (strongest)
        insights.push(
            `${strongest.label} has the best results (${pct(strongest.Marks)} on average).`,
        );
    insights.push(
        `${num(onTrack)} of ${num(ls.length)} lessons are on track with the syllabus plan.`,
    );

    return {
        kpis: [
            {
                id: "subjects",
                label: "Courses",
                value: num(subjects.size),
                tone: "teal",
                hint: "Subjects",
            },
            {
                id: "offerings",
                label: "Class offerings",
                value: num(ls.length),
                tone: "mint",
                hint: "Subject x class-section",
            },
            {
                id: "completion",
                label: "Syllabus covered",
                value: pct(now.completion),
                delta: change(now.completion, before?.completion),
                tone: "amber",
                hint: `Plan: ${pct(now.planned)}`,
            },
            {
                id: "track",
                label: "On track",
                value: pct(ls.length ? (onTrack / ls.length) * 100 : 0),
                tone: "forest",
                hint: "Of all lessons",
            },
            {
                id: "marks",
                label: "Avg marks",
                value: pct(now.marks),
                delta: change(now.marks, before?.marks),
                tone: "mint",
            },
            {
                id: "pass",
                label: "Pass rate",
                value: pct(now.pass),
                delta: change(now.pass, before?.pass),
                tone: "coral",
                hint: "40% and above",
            },
        ],
        alerts: behind.slice(0, 4).map((l) => ({
            id: `late-${l.key}`,
            level: "warning" as const,
            text: `${l.subject} in ${l.classSection} is ${num(Math.round(l.planned - l.completion))} points behind plan.`,
            apply: { className: l.className, section: l.section, subject: l.subject },
        })),
        insights,
        appliesTo: ["year", "month", "className", "section", "department", "subject"],
        sample: false,
        charts: [
            {
                id: "completion",
                title: "Syllabus covered by subject",
                kind: "bar",
                switchable: ["bar", "hbar", "line"],
                format: "pct",
                index: "label",
                categories: ["Covered", "Planned"],
                data: subjectRows.map((r) => ({
                    label: r.label,
                    Covered: r.Covered,
                    Planned: r.Planned,
                })),
                clickFilter: "subject",
                sample: true,
                note: "Syllabus progress is sample data until chapters are tracked.",
            },
            {
                id: "marks",
                title: "Average marks by subject",
                kind: "hbar",
                switchable: ["hbar", "bar", "line"],
                format: "pct",
                index: "label",
                categories: ["Marks"],
                data: subjectRows.map((r) => ({ label: r.label, Marks: r.Marks })),
                clickFilter: "subject",
            },
            {
                id: "pass",
                title: bySection ? `Pass rate by section (${f.className})` : "Pass rate by class",
                kind: "bar",
                switchable: ["bar", "hbar", "line"],
                format: "pct",
                index: "label",
                categories: ["Pass"],
                data: classRows.map((r) => ({ label: r.label, section: r.section, Pass: r.Pass })),
                ...clickScope(f),
            },
            {
                id: "status",
                title: "Syllabus status",
                kind: "donut",
                switchable: ["donut", "bar"],
                format: "num",
                index: "label",
                categories: ["value"],
                data: statuses,
                sample: true,
            },
        ],
        table: {
            title: "Courses by class",
            columns: [
                { key: "section", header: "Class-section" },
                { key: "subject", header: "Subject" },
                { key: "teacher", header: "Teacher" },
                { key: "students", header: "Students", format: "num", align: "right" },
                { key: "completion", header: "Covered", format: "pct", align: "right" },
                { key: "planned", header: "Plan", format: "pct", align: "right" },
                { key: "status", header: "Status" },
                { key: "marks", header: "Avg marks", format: "pct", align: "right" },
                { key: "pass", header: "Pass rate", format: "pct", align: "right" },
            ],
            rows: ls.map((l) => ({
                id: `lesson:${l.key}`,
                section: l.classSection,
                subject: l.subject,
                teacher: l.teacher,
                students: l.students,
                completion: l.completion,
                planned: l.planned,
                status: status(l),
                marks: l.marks,
                pass: l.pass,
            })),
            searchKeys: ["section", "subject", "teacher"],
            sortKey: "completion",
            sortDir: "asc",
        },
    };
}
