// Turns the roster API's answer into the `School` the tabs read, and fills in sample data for
// the parts the school has no records for yet - so a tab is never empty just because, say,
// fees have not been set up.

import { api } from "@/lib/api/client";

import { PAYMENT_MODES } from "./sample/catalog";
import { sampleFacts, sampleStaff, sampleTeaching } from "./sample/roster";
import type { AnalyticsStudent, LivePart, School } from "./types";

export interface RosterResponse {
    year: string;
    years: string[];
    months: string[];
    elapsed: number;
    classes: { id: string; className: string; section: string; level: number; classId: string }[];
    students: {
        id: string;
        name: string;
        admissionNo: string;
        room: string;
        gender: string;
        status: string;
        joinedMonth: number | null;
        leftMonth: number | null;
        attendance: (number | null)[];
        marks: number | null;
        paid: { type: string; month: number; amount: number; mode: string }[];
    }[];
    teachers: { id: string; name: string }[];
    assignments: { room: string; subject: string; teacherId: string }[];
    feeHeads: { classId: string; feeType: string; monthly: number[] }[];
    staff: { presentPct: (number | null)[]; payrollMonthly: number };
    live: Record<LivePart, boolean>;
}

export function fetchRoster(year?: string): Promise<RosterResponse> {
    const query = year ? `?year=${encodeURIComponent(year)}` : "";
    return api.get<RosterResponse>(`/analytics/roster${query}`);
}

const zeros = () => Array.from({ length: 12 }, () => 0);

/** The live school: every number comes from the API's records. */
function fromRoster(r: RosterResponse): School {
    const classById = new Map(r.classes.map((c) => [c.id, c]));
    const heads = new Map<string, { feeType: string; monthly: number[] }[]>();
    for (const head of r.feeHeads) {
        const list = heads.get(head.classId) ?? [];
        list.push(head);
        heads.set(head.classId, list);
    }
    const feeTypes = Array.from(new Set(r.feeHeads.map((h) => h.feeType))).sort();

    const students: AnalyticsStudent[] = r.students.flatMap((s) => {
        const room = classById.get(s.room);
        if (!room) return [];
        const expected: Record<string, number[]> = {};
        const paid: Record<string, number[]> = {};
        for (const type of feeTypes) {
            expected[type] = zeros();
            paid[type] = zeros();
        }
        for (const head of heads.get(room.classId) ?? []) {
            expected[head.feeType] = head.monthly.slice();
        }
        const byMode = new Map<string, number>();
        for (const p of s.paid) {
            if (!paid[p.type]) {
                paid[p.type] = zeros();
                expected[p.type] ??= zeros();
            }
            paid[p.type][p.month] += p.amount;
            byMode.set(p.mode, (byMode.get(p.mode) ?? 0) + p.amount);
        }
        const mode = [...byMode.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "-";
        return [
            {
                id: s.id,
                name: s.name,
                admissionNo: s.admissionNo,
                room: s.room,
                className: room.className,
                classLevel: room.level,
                section: room.section,
                gender: s.gender,
                status: (["Left", "Transferred"].includes(s.status)
                    ? s.status
                    : "Active") as AnalyticsStudent["status"],
                joinedMonth: s.joinedMonth,
                leftMonth: s.leftMonth,
                attendance: s.attendance,
                marks: s.marks,
                expected,
                paid,
                paymentMode: titleMode(mode),
            },
        ];
    });

    const modes = Array.from(new Set(students.map((s) => s.paymentMode).filter((m) => m !== "-")));
    return {
        year: r.year,
        years: Array.from(new Set(r.years)),
        months: r.months,
        elapsed: r.elapsed,
        classes: r.classes,
        students,
        teachers: r.teachers,
        assignments: r.assignments,
        feeTypes,
        paymentModes: modes.length ? modes : PAYMENT_MODES,
        staff: r.staff,
        live: r.live,
    };
}

function titleMode(mode: string): string {
    if (mode === "-") return mode;
    const text = mode.replace(/_/g, " ");
    if (text.toLowerCase() === "upi") return "UPI";
    return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Fill whatever the school has no records for with sample data, per part, and say which
 * parts those are. A part is filled as a whole (all attendance, or none) so a chart never
 * mixes a few real students with invented ones.
 */
export function completeSchool(r: RosterResponse): { school: School; sampled: LivePart[] } {
    const school = fromRoster(r);
    const sampled: LivePart[] = [];
    const live = { ...school.live };
    const levelOf = new Map(school.classes.map((c) => [c.id, c.level]));

    if (!live.attendance || !live.marks || !live.fees) {
        for (const s of school.students) {
            const facts = sampleFacts(s.id, levelOf.get(s.room) ?? 0, school.elapsed);
            if (!live.attendance) s.attendance = facts.attendance;
            if (!live.marks) s.marks = facts.marks;
            if (!live.fees) {
                s.expected = facts.expected;
                s.paid = facts.paid;
                s.paymentMode = facts.paymentMode;
            }
        }
        if (!live.fees) {
            school.feeTypes = Object.keys(school.students[0]?.expected ?? {});
            school.paymentModes = PAYMENT_MODES;
        }
    }
    if (!live.teachers) {
        const teaching = sampleTeaching(school.classes);
        school.teachers = teaching.teachers;
        school.assignments = teaching.assignments;
    }
    if (!live.staffAttendance || !live.payroll) {
        const staff = sampleStaff(school.year, school.elapsed);
        school.staff = {
            presentPct: live.staffAttendance ? school.staff.presentPct : staff.presentPct,
            payrollMonthly: live.payroll ? school.staff.payrollMonthly : staff.payrollMonthly,
        };
    }
    for (const part of Object.keys(live) as LivePart[]) if (!live[part]) sampled.push(part);
    return { school, sampled };
}
