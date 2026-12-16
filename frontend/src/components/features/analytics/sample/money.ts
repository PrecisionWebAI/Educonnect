// Money in and out of the school, month by month. Fees come from the students' real payments and
// salaries from the real payroll; the other income and the running costs have no records yet,
// so they are generated (stable per school and year) around those two real figures.

import { EXPENSE_CATEGORIES, OTHER_INCOME, SALARY_NON_TEACHING, SALARY_TEACHING } from "./catalog";
import { onRoll } from "./compute";
import { hashString, makeRng } from "./rng";
import { staffRoster } from "./staff";
import type { School } from "../types";

export interface MonthMoney {
    month: string;
    /** Income by source: one entry per fee type, then the other sources. */
    income: Record<string, number>;
    /** Expense by category: salaries first, then running costs. */
    expense: Record<string, number>;
    /** Fees that fell due this month (what collection is measured against). */
    feesDue: number;
    /** What the school planned to spend, for budget vs actual. */
    budget: Record<string, number>;
}

const sumOf = (list: number[]) => list.reduce((a, b) => a + b, 0);
const cache = new WeakMap<School, MonthMoney[]>();

export const totalOf = (record: Record<string, number>) => sumOf(Object.values(record));

/** Every month of the session so far, school-wide (class filters do not apply to the whole). */
export function monthlyMoney(school: School): MonthMoney[] {
    const hit = cache.get(school);
    if (hit) return hit;
    const staff = staffRoster(school);
    const teaching = sumOf(staff.filter((s) => s.role === "Teaching").map((s) => s.gross));
    const nonTeaching = sumOf(staff.filter((s) => s.role !== "Teaching").map((s) => s.gross));
    const salary = teaching + nonTeaching;

    const out: MonthMoney[] = Array.from({ length: school.elapsed }, (_, m) => {
        const income: Record<string, number> = {};
        let feesDue = 0;
        for (const type of school.feeTypes) income[type] = 0;
        for (const s of school.students) {
            if (!onRoll(s, m)) continue;
            for (const type of school.feeTypes) {
                income[type] += s.paid[type]?.[m] ?? 0;
                feesDue += s.expected[type]?.[m] ?? 0;
            }
        }
        const fees = sumOf(Object.values(income));
        const rng = makeRng(hashString(`money:${school.year}:${m}`));

        // Running costs, as a share of salaries (or of fees when there is no payroll).
        const base = salary > 0 ? salary : fees * 0.55;
        const costShares = [0.065, 0.055, 0.04, 0.03, 0.025, 0.05];
        const expense: Record<string, number> = {
            [SALARY_TEACHING]: teaching,
            [SALARY_NON_TEACHING]: nonTeaching,
        };
        const budget: Record<string, number> = {
            [SALARY_TEACHING]: teaching,
            [SALARY_NON_TEACHING]: nonTeaching,
        };
        EXPENSE_CATEGORIES.forEach((name, i) => {
            const planned = Math.round(base * costShares[i]);
            budget[name] = planned;
            expense[name] = Math.round(planned * (0.8 + rng.next() * 0.45));
        });
        // Other income (sample). Recorded fees alone rarely cover salaries, so these sources are
        // sized to bring each month's inflow a few percent above its outflow: a surplus every
        // month. Admissions weigh most at the start of the session.
        const outflow = sumOf(Object.values(expense));
        const target = outflow * (1.05 + rng.next() * 0.12);
        const weights = [m < 3 ? 0.4 : 0.15, 0.2, 0.2, 0.15, 0.1].map(
            (w) => w * (0.75 + rng.next() * 0.5),
        );
        const wTotal = sumOf(weights);
        const otherTotal = Math.max(fees * 0.12, target - fees);
        OTHER_INCOME.forEach((name, i) => {
            income[name] = Math.round((otherTotal * weights[i]) / wTotal);
        });
        return { month: school.months[m], income, expense, feesDue, budget };
    });
    cache.set(school, out);
    return out;
}

/** Totals over a month (or the whole session so far when `month` is "all"). */
export function moneyWindow(school: School, month: string): MonthMoney[] {
    const all = monthlyMoney(school);
    return month === "all" ? all : all.filter((m) => m.month === month);
}

export function sumRecords(list: Record<string, number>[]): Record<string, number> {
    const out: Record<string, number> = {};
    for (const record of list)
        for (const [key, value] of Object.entries(record)) out[key] = (out[key] ?? 0) + value;
    return out;
}

export function feesOf(school: School, income: Record<string, number>) {
    return sumOf(school.feeTypes.map((t) => income[t] ?? 0));
}

export interface MoneySummary {
    income: Record<string, number>;
    expense: Record<string, number>;
    budget: Record<string, number>;
    fees: number;
    feesDue: number;
    inflow: number;
    outflow: number;
    salary: number;
    months: number;
}

/** Everything in and out for a month, or for the session so far when `month` is "all". */
export function summary(school: School, month: string): MoneySummary {
    const w = moneyWindow(school, month);
    const income = sumRecords(w.map((m) => m.income));
    const expense = sumRecords(w.map((m) => m.expense));
    return {
        income,
        expense,
        budget: sumRecords(w.map((m) => m.budget)),
        fees: feesOf(school, income),
        feesDue: sumOf(w.map((m) => m.feesDue)),
        inflow: totalOf(income),
        outflow: totalOf(expense),
        salary: (expense[SALARY_TEACHING] ?? 0) + (expense[SALARY_NON_TEACHING] ?? 0),
        months: w.length,
    };
}
