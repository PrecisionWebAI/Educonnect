// Sample school: used wherever the real records do not exist yet. Deterministic, so filters
// can be flipped back and forth without the numbers jumping.

import {
    ALL_SUBJECTS,
    CLASSES,
    FEE_TYPES,
    FIRST_NAMES,
    LAST_NAMES,
    PAYMENT_MODES,
    SECTIONS,
    TEACHER_FIRST,
    subjectsOfClass,
} from "./catalog";
import { hashString, makeRng } from "./rng";
import type { AnalyticsStudent, LivePart, School } from "../types";

export const SAMPLE_MONTHS = [
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
    "Jan",
    "Feb",
    "Mar",
];

/** Number of months of the academic year that have started (12 for a finished year). */
export function elapsedMonths(year: string, now = new Date()): number {
    const startYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    const current = `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
    if (year !== current) return year < current ? 12 : 0;
    return ((now.getMonth() + 9) % 12) + 1;
}

export function academicYears(now = new Date()): string[] {
    const startYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    return [0, 1, 2].map((back) => {
        const s = startYear - back;
        return `${s}-${String((s + 1) % 100).padStart(2, "0")}`;
    });
}

// ---- pieces the live school borrows when a part has no records ------------------------------

const BASE_FEE: Record<string, (level: number) => number> = {
    Tuition: (level) => (18000 + level * 2500) / 12,
    Transport: () => 1000,
    Exam: () => 250,
    Activity: () => 200,
};

/** Attendance, marks and fees for one student, derived from their id alone. */
export function sampleFacts(
    id: string,
    classLevel: number,
    elapsed: number,
): Pick<AnalyticsStudent, "attendance" | "marks" | "expected" | "paid" | "paymentMode"> {
    const rng = makeRng(hashString(`facts:${id}`));
    const base = 70 + rng.next() * 28;
    const profile = rng.next();
    const behind = profile < 0.78 ? 0 : profile < 0.92 ? rng.int(1, 2) : rng.int(3, 7);
    const partial = behind > 0 && rng.chance(0.4);
    const lowered = behind >= 3 ? 12 : 0;
    const attendance = Array.from({ length: 12 }, (_, m) =>
        m < elapsed ? Math.max(35, Math.min(100, base - lowered + (rng.next() - 0.5) * 10)) : null,
    );
    const takesTransport = rng.chance(0.6);
    const expected: Record<string, number[]> = {};
    const paid: Record<string, number[]> = {};
    for (const type of FEE_TYPES) {
        const monthly = type === "Transport" && !takesTransport ? 0 : BASE_FEE[type](classLevel);
        expected[type] = Array.from({ length: 12 }, (_, m) => (m < elapsed ? monthly : 0));
        paid[type] = expected[type].map((value, m) => {
            const firstUnpaid = elapsed - behind;
            if (m < firstUnpaid) return value;
            if (m === firstUnpaid && partial) return value / 2;
            return 0;
        });
    }
    return {
        attendance,
        marks: Math.max(28, Math.min(99, base - 8 + (rng.next() - 0.4) * 22)),
        expected,
        paid,
        paymentMode: rng.pick(PAYMENT_MODES),
    };
}

/** Two teachers per subject, and who takes which class-section subject. */
export function sampleTeaching(rooms: { id: string; level: number; section: string }[]) {
    const rng = makeRng(hashString("teachers"));
    const teachers: { id: string; name: string }[] = [];
    ALL_SUBJECTS.forEach((subject, si) => {
        for (let k = 0; k < 2; k++) {
            const first = TEACHER_FIRST[(si * 2 + k) % TEACHER_FIRST.length];
            const last = LAST_NAMES[(si * 3 + k * 7) % LAST_NAMES.length];
            teachers.push({ id: `T${teachers.length + 1}|${subject}`, name: `${first} ${last}` });
        }
    });
    void rng;
    const assignments: { room: string; subject: string; teacherId: string }[] = [];
    for (const room of rooms) {
        for (const subject of subjectsOfClass(Math.min(room.level, CLASSES.length - 1))) {
            const pool = teachers.filter((t) => t.id.endsWith(`|${subject}`));
            assignments.push({
                room: room.id,
                subject,
                teacherId: pool[(room.level + room.section.charCodeAt(0)) % pool.length].id,
            });
        }
    }
    return { teachers, assignments };
}

export function sampleStaff(year: string, elapsed: number) {
    const rng = makeRng(hashString(`staff:${year}`));
    return {
        presentPct: Array.from({ length: 12 }, (_, m) =>
            m < elapsed ? Math.round((91 + rng.next() * 6) * 10) / 10 : null,
        ),
        payrollMonthly: 38 * 48000 + 20 * 26000 + rng.int(-20000, 20000),
    };
}

// ---- the fully generated school (no live data at all) ---------------------------------------

const cache = new Map<string, School>();

export function sampleSchool(year: string): School {
    const hit = cache.get(year);
    if (hit) return hit;
    const rng = makeRng(hashString(`school:${year}`));
    const elapsed = elapsedMonths(year);

    const classes = CLASSES.flatMap((className, level) =>
        SECTIONS.map((section) => ({ id: `${level}|${section}`, className, section, level })),
    );
    const students: AnalyticsStudent[] = [];
    for (const room of classes) {
        const count = rng.int(13, 20);
        for (let n = 0; n < count; n++) {
            const first = rng.pick(FIRST_NAMES);
            const last = rng.pick(LAST_NAMES);
            const roll = rng.next();
            const status = roll < 0.93 ? "Active" : roll < 0.97 ? "Left" : "Transferred";
            const id = `S${year}-${students.length + 1}`;
            students.push({
                id,
                name: `${first} ${last}`,
                admissionNo: `ADM-${year.slice(0, 4)}-${String(students.length + 1).padStart(4, "0")}`,
                room: room.id,
                className: room.className,
                classLevel: room.level,
                section: room.section,
                gender: rng.chance(0.5) ? "Boys" : "Girls",
                status,
                joinedMonth: rng.chance(0.12) ? rng.int(0, Math.max(0, elapsed - 1)) : null,
                leftMonth: status !== "Active" ? rng.int(1, Math.max(1, elapsed - 1)) : null,
                ...sampleFacts(id, room.level, elapsed),
            });
        }
    }
    const { teachers, assignments } = sampleTeaching(classes);
    const school: School = {
        year,
        years: academicYears(),
        months: SAMPLE_MONTHS,
        elapsed,
        classes,
        students,
        teachers,
        assignments,
        feeTypes: FEE_TYPES,
        paymentModes: PAYMENT_MODES,
        staff: sampleStaff(year, elapsed),
        live: allParts(false),
    };
    cache.set(year, school);
    return school;
}

export function allParts(value: boolean): Record<LivePart, boolean> {
    return {
        students: value,
        attendance: value,
        marks: value,
        fees: value,
        staffAttendance: value,
        payroll: value,
        teachers: value,
    };
}
