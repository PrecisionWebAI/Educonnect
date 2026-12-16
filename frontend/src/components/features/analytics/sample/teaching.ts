// Teaching facts for the Teachers and Courses tabs: one "lesson" = a subject taught to one
// class-section by one teacher. The roster gives who teaches what and the students' results;
// the per-subject marks, syllabus progress and periods are not recorded yet, so they are
// generated deterministically (same school + year -> same numbers) around the real figures.

import { avg, dataset, sum, type Derived } from "./compute";
import { departmentOf } from "./catalog";
import { hashString, makeRng } from "./rng";
import type { Filters, School } from "../types";

export interface Lesson {
    key: string;
    room: string;
    className: string;
    section: string;
    classLevel: number;
    classSection: string;
    subject: string;
    department: string;
    teacherId: string;
    teacher: string;
    students: number;
    /** Attendance % of the class-section in the window. */
    attendance: number;
    /** Average marks % in this subject. */
    marks: number;
    /** Share of students at or above the pass mark. */
    pass: number;
    /** Syllabus covered so far, and where the plan says it should be. */
    completion: number;
    planned: number;
    periods: number;
}

export const PASS_MARK = 40;
export const BEHIND_BY = 15;

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const round1 = (n: number) => Math.round(n * 10) / 10;

/** The lessons that match the scope filters, with their numbers for the chosen window. */
export function lessons(school: School, f: Filters): Lesson[] {
    const ds = dataset(school, f);
    const byRoom = new Map<string, Derived[]>();
    for (const row of ds.rows) {
        const list = byRoom.get(row.room);
        if (list) list.push(row);
        else byRoom.set(row.room, [row]);
    }
    const rooms = new Map(school.classes.map((c) => [c.id, c]));
    const names = new Map(school.teachers.map((t) => [t.id, t.name]));
    // Where the plan says the syllabus should be: the share of the session gone by.
    const lastMonth = ds.window.length ? ds.window[ds.window.length - 1] : -1;
    const planned = round1(clamp(((lastMonth + 1) / 12) * 100, 0, 100));

    const out: Lesson[] = [];
    for (const a of school.assignments) {
        const room = rooms.get(a.room);
        const teacher = names.get(a.teacherId);
        if (!room || !teacher) continue;
        if (f.className !== "all" && room.className !== f.className) continue;
        if (f.section !== "all" && room.section !== f.section) continue;
        if (f.subject !== "all" && a.subject !== f.subject) continue;
        if (f.department !== "all" && departmentOf(a.subject) !== f.department) continue;
        if (f.teacher !== "all" && teacher !== f.teacher) continue;

        const roomRows = byRoom.get(a.room) ?? [];
        const active = roomRows.filter((d) => d.status === "Active");
        const withMarks = active.filter((d) => d.marks !== null);
        const rng = makeRng(
            hashString(`lesson:${school.year}:${a.room}:${a.subject}:${a.teacherId}`),
        );
        const subjectShift = (hashString(`subject:${a.subject}`) % 13) - 6;
        const teacherShift = (hashString(`teacher:${a.teacherId}`) % 9) - 4;
        const shift = subjectShift + teacherShift;
        const base = withMarks.length ? avg(withMarks.map((d) => d.marks as number)) : 62;
        const scores = withMarks.map((d) =>
            clamp((d.marks as number) + shift + (rng.next() - 0.5) * 8, 5, 100),
        );
        const completion = planned ? round1(clamp(planned * (0.72 + rng.next() * 0.4), 0, 100)) : 0;

        out.push({
            key: `${a.room}|${a.subject}`,
            room: a.room,
            className: room.className,
            section: room.section,
            classLevel: room.level,
            classSection: `${room.className}-${room.section}`,
            subject: a.subject,
            department: departmentOf(a.subject),
            teacherId: a.teacherId,
            teacher,
            students: active.length,
            attendance: roomRows.length
                ? avg(roomRows.filter((d) => d.attMonths.length > 0).map((d) => d.attendancePct))
                : 0,
            marks: round1(scores.length ? avg(scores) : clamp(base + shift, 5, 100)),
            pass: scores.length
                ? round1((scores.filter((s) => s >= PASS_MARK).length / scores.length) * 100)
                : 0,
            completion,
            planned,
            periods: rng.int(1, 3),
        });
    }
    out.sort(
        (a, b) =>
            a.classLevel - b.classLevel ||
            a.classSection.localeCompare(b.classSection) ||
            a.subject.localeCompare(b.subject),
    );
    return out;
}

export const weighted = (list: Lesson[], pick: (l: Lesson) => number) => {
    const total = sum(list.map((l) => l.students));
    return total ? sum(list.map((l) => pick(l) * l.students)) / total : avg(list.map(pick));
};

export interface TeacherRow {
    id: string;
    name: string;
    lessons: Lesson[];
    department: string;
    rooms: number;
    subjects: string[];
    students: number;
    periods: number;
    freePeriods: number;
    /** The teacher's own attendance %, around the school's staff figure. */
    attendance: number;
    leaveDays: number;
    pendingLeaves: number;
    subsGiven: number;
    subsTaken: number;
}

const WEEK_SLOTS = 36;

/** One row per teacher. Leave and substitution counts scale with the months in the window. */
export function byTeacher(
    list: Lesson[],
    staffPresent: number,
    year: string,
    months: number,
): TeacherRow[] {
    const groups = new Map<string, Lesson[]>();
    for (const l of list) {
        const g = groups.get(l.teacherId);
        if (g) g.push(l);
        else groups.set(l.teacherId, [l]);
    }
    return [...groups.entries()]
        .map(([id, ls]) => {
            const rng = makeRng(hashString(`teacher-staff:${year}:${id}`));
            const periods = sum(ls.map((l) => l.periods));
            const rooms = new Map(ls.map((l) => [l.room, l.students]));
            const count = new Map<string, number>();
            for (const l of ls) count.set(l.department, (count.get(l.department) ?? 0) + 1);
            const department = [...count.entries()].sort((a, b) => b[1] - a[1])[0][0];
            return {
                id,
                name: ls[0].teacher,
                lessons: ls,
                department,
                rooms: rooms.size,
                subjects: [...new Set(ls.map((l) => l.subject))].sort(),
                students: sum([...rooms.values()]),
                periods,
                freePeriods: Math.max(0, WEEK_SLOTS - periods),
                attendance: round1(clamp((staffPresent || 92) + (rng.next() - 0.5) * 8, 70, 100)),
                leaveDays: Math.round(rng.next() * 1.4 * Math.max(1, months)),
                pendingLeaves: rng.chance(0.25) ? rng.int(1, 2) : 0,
                subsGiven: Math.round(rng.next() * 0.8 * Math.max(1, months)),
                subsTaken: Math.round(rng.next() * 0.6 * Math.max(1, months)),
            };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
}

export function status(l: {
    completion: number;
    planned: number;
}): "On track" | "Slightly behind" | "Behind" {
    const gap = l.planned - l.completion;
    return gap >= BEHIND_BY ? "Behind" : gap >= 5 ? "Slightly behind" : "On track";
}
