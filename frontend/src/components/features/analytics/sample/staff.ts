// The school's staff and what each earns. The roster gives the total monthly payroll and the
// teachers; the split per person is generated so the parts always add up to the real total.

import {
    departmentOf,
    FIRST_NAMES,
    LAST_NAMES,
    NON_TEACHING_DEPARTMENTS,
    LEAVE_TYPES,
} from "./catalog";
import { hashString, makeRng } from "./rng";
import type { School } from "../types";

export interface StaffMember {
    id: string;
    name: string;
    role: "Teaching" | "Non-teaching";
    department: string;
    gross: number;
    deductions: number;
    net: number;
}

const cache = new WeakMap<School, StaffMember[]>();

export function staffRoster(school: School): StaffMember[] {
    const hit = cache.get(school);
    if (hit) return hit;
    const rng = makeRng(hashString(`staff-roster:${school.year}`));

    const dominant = (teacherId: string) => {
        const count = new Map<string, number>();
        for (const a of school.assignments)
            if (a.teacherId === teacherId)
                count.set(departmentOf(a.subject), (count.get(departmentOf(a.subject)) ?? 0) + 1);
        return [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "General";
    };
    const people: {
        id: string;
        name: string;
        role: StaffMember["role"];
        department: string;
        weight: number;
    }[] = school.teachers.map((t) => ({
        id: t.id,
        name: t.name,
        role: "Teaching",
        department: dominant(t.id),
        weight: 0.8 + rng.next() * 0.6,
    }));
    const nonTeaching = Math.max(2, Math.ceil(school.teachers.length * 0.5));
    for (let i = 0; i < nonTeaching; i++)
        people.push({
            id: `NT${i + 1}`,
            name: `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`,
            role: "Non-teaching",
            department: NON_TEACHING_DEPARTMENTS[i % NON_TEACHING_DEPARTMENTS.length],
            weight: 0.45 + rng.next() * 0.35,
        });

    const total =
        school.staff.payrollMonthly > 0 ? school.staff.payrollMonthly : people.length * 40000;
    const weights = people.reduce((a, p) => a + p.weight, 0);
    const out = people.map((p) => {
        const gross = Math.round((total * p.weight) / weights);
        const deductions = Math.round(gross * 0.12);
        return {
            id: p.id,
            name: p.name,
            role: p.role,
            department: p.department,
            gross,
            deductions,
            net: gross - deductions,
        };
    });
    cache.set(school, out);
    return out;
}

/** Leave taken by type for the window (sample until leave records are wired in). */
export function leaveByType(school: School, months: number, teacherIds: Set<string> | null) {
    const rng = makeRng(hashString(`leave-types:${school.year}`));
    const staff = staffRoster(school).filter(
        (s) => s.role === "Teaching" && (!teacherIds || teacherIds.has(s.id)),
    );
    return LEAVE_TYPES.map((label, i) => ({
        label,
        value: Math.round(
            staff.length *
                Math.max(1, months) *
                [0.35, 0.25, 0.15, 0.05][i] *
                (0.8 + rng.next() * 0.4),
        ),
    }));
}
