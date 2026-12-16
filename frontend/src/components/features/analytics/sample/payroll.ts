// Finance tab, Payroll and Income & expenses views. Salaries are the school's real payroll;
// other income and running costs are sample figures until they are recorded.

import { monthWindow, sum } from "./compute";
import { EXPENSE_CATEGORIES, OTHER_INCOME } from "./catalog";
import { summary, monthlyMoney, totalOf } from "./money";
import { hashString, makeRng } from "./rng";
import { change, previous, round1 } from "./shared";
import { staffRoster, type StaffMember } from "./staff";
import { inr, num, pct } from "../format";
import { ChartData, Context, DetailData, Filters, School, TabData } from "../types";

// ---- Payroll --------------------------------------------------------------------------------

function pendingThisMonth(school: School, member: StaffMember): boolean {
    return makeRng(hashString(`salary-pending:${school.year}:${member.id}`)).chance(0.08);
}

function payrollStaff(school: School, f: Filters) {
    return staffRoster(school).filter(
        (s) =>
            (f.department === "all" || s.department === f.department) &&
            (f.teacher === "all" || s.name === f.teacher),
    );
}

export function payroll(f: Filters, ctx: Context): TabData {
    const { school } = ctx;
    const months = Math.max(1, monthWindow(school, f.month).length);
    const staff = payrollStaff(school, f);
    const everyone = payrollStaff(school, { ...f, department: "all", teacher: "all" });
    const gross = sum(staff.map((s) => s.gross));
    const deductions = sum(staff.map((s) => s.deductions));
    const net = sum(staff.map((s) => s.net));
    const latest = f.month === "all" || f.month === school.months[school.elapsed - 1];
    const pending = latest ? staff.filter((s) => pendingThisMonth(school, s)) : [];
    const prev = previous(f, ctx);
    const before = prev ? sum(payrollStaff(prev.school, prev.f).map((s) => s.gross)) : undefined;

    const byDept = new Map<string, StaffMember[]>();
    for (const s of everyone) byDept.set(s.department, [...(byDept.get(s.department) ?? []), s]);
    const depts = [...byDept.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    const top = [...staff].sort((a, b) => b.gross - a.gross)[0];

    const insights = [
        `${inr(gross)} a month goes to ${num(staff.length)} staff - ${inr(gross ? gross / staff.length : 0)} on average.`,
    ];
    if (top) insights.push(`${top.name} has the highest salary (${inr(top.gross)}).`);
    if (pending.length)
        insights.push(
            `${num(pending.length)} salaries for this month are still unpaid (${inr(sum(pending.map((s) => s.net)))}).`,
        );

    const chart = (
        id: string,
        title: string,
        data: ChartData["data"],
        extra: Partial<ChartData> = {},
    ): ChartData => ({
        id,
        title,
        kind: "bar",
        switchable: ["bar", "hbar", "line"],
        format: "inr",
        index: "label",
        categories: ["Salary"],
        data,
        ...extra,
    });

    return {
        kpis: [
            {
                id: "gross",
                label: "Monthly payroll",
                value: inr(gross),
                delta: change(gross, before),
                lowerIsBetter: true,
                tone: "teal",
                hint: "Gross",
            },
            {
                id: "net",
                label: "Net paid",
                value: inr(net * months),
                tone: "mint",
                hint: `${months} month${months > 1 ? "s" : ""}`,
            },
            { id: "ded", label: "Deductions", value: inr(deductions * months), tone: "amber" },
            { id: "heads", label: "Staff", value: num(staff.length), tone: "forest" },
            {
                id: "avg",
                label: "Average salary",
                value: inr(staff.length ? gross / staff.length : 0),
                tone: "mint",
            },
            {
                id: "pending",
                label: "Unpaid this month",
                value: inr(sum(pending.map((s) => s.net))),
                tone: "coral",
                lowerIsBetter: true,
                hint: `${num(pending.length)} staff`,
            },
        ],
        insights,
        alerts: pending.slice(0, 3).map((s) => ({
            id: `pay-${s.id}`,
            level: "warning" as const,
            text: `${s.name}'s salary (${inr(s.net)}) is not paid yet.`,
            apply: { teacher: s.name },
        })),
        appliesTo: ["year", "month", "department", "teacher"],
        sample: false,
        charts: [
            chart(
                "by-month",
                "Payroll by month",
                monthlyMoney(school).map((m) => ({
                    label: m.month,
                    Salary: Math.round(sum(staff.map((s) => s.gross))),
                })),
                { kind: "line", switchable: ["line", "bar"] },
            ),
            {
                id: "dept",
                title: "Payroll by department",
                kind: "donut",
                switchable: ["donut", "bar"],
                format: "inr",
                index: "label",
                categories: ["value"],
                data: depts.map(([label, list]) => ({
                    label,
                    value: sum(list.map((s) => s.gross)),
                })),
                clickFilter: "department",
            },
            {
                id: "role",
                title: "Teaching and non-teaching",
                kind: "donut",
                switchable: ["donut", "bar"],
                format: "inr",
                index: "label",
                categories: ["value"],
                data: ["Teaching", "Non-teaching"].map((r) => ({
                    label: r,
                    value: sum(everyone.filter((s) => s.role === r).map((s) => s.gross)),
                })),
            },
            chart(
                "dept-split",
                "Gross, deductions and net by department",
                depts.map(([label, list]) => ({
                    label,
                    Gross: sum(list.map((s) => s.gross)),
                    Deductions: sum(list.map((s) => s.deductions)),
                    Net: sum(list.map((s) => s.net)),
                })),
                { categories: ["Gross", "Deductions", "Net"], clickFilter: "department" },
            ),
            chart(
                "top",
                "Highest salaries",
                [...everyone]
                    .sort((a, b) => b.gross - a.gross)
                    .slice(0, 8)
                    .map((s) => ({ label: s.name, Salary: s.gross })),
                { kind: "hbar", switchable: ["hbar", "bar"], clickFilter: "teacher" },
            ),
        ],
        table: {
            title: "Staff salaries",
            columns: [
                { key: "name", header: "Name" },
                { key: "role", header: "Role" },
                { key: "department", header: "Department" },
                { key: "gross", header: "Gross / month", format: "inr", align: "right" },
                { key: "deductions", header: "Deductions", format: "inr", align: "right" },
                { key: "net", header: "Net / month", format: "inr", align: "right" },
                { key: "status", header: "This month" },
            ],
            rows: staff.map((s) => ({
                id: `staff:${s.id}`,
                name: s.name,
                role: s.role,
                department: s.department,
                gross: s.gross,
                deductions: s.deductions,
                net: s.net,
                status: latest ? (pendingThisMonth(school, s) ? "Pending" : "Paid") : "Paid",
            })),
            searchKeys: ["name", "department", "role"],
            sortKey: "gross",
            sortDir: "desc",
        },
    };
}

export function staffDetail(id: string, school: School): DetailData | null {
    const s = staffRoster(school).find((x) => x.id === id);
    if (!s) return null;
    return {
        title: s.name,
        subtitle: `${s.role} · ${s.department}`,
        stats: [
            { label: "Gross / month", value: inr(s.gross) },
            { label: "Deductions", value: inr(s.deductions) },
            { label: "Net / month", value: inr(s.net) },
            {
                label: "Paid so far",
                value: inr(
                    s.net * Math.max(0, school.elapsed - (pendingThisMonth(school, s) ? 1 : 0)),
                ),
            },
            { label: "This month", value: pendingThisMonth(school, s) ? "Pending" : "Paid" },
        ],
    };
}

// ---- Income & expenses ----------------------------------------------------------------------

export function incomeExpenses(f: Filters, ctx: Context): TabData {
    const { school } = ctx;
    const now = summary(school, f.month);
    const prev = previous(f, ctx);
    const before = prev ? summary(prev.school, prev.f.month) : undefined;
    const net = now.inflow - now.outflow;
    const other = totalOf(Object.fromEntries(OTHER_INCOME.map((k) => [k, now.income[k] ?? 0])));
    const running = totalOf(
        Object.fromEntries(EXPENSE_CATEGORIES.map((k) => [k, now.expense[k] ?? 0])),
    );

    const sources = [...school.feeTypes, ...OTHER_INCOME];
    const costs = Object.keys(now.expense);
    const rows = [
        ...sources.map((c) => ({
            flow: "Inflow",
            category: c,
            amount: now.income[c] ?? 0,
            budget: 0,
        })),
        ...costs.map((c) => ({
            flow: "Outflow",
            category: c,
            amount: now.expense[c] ?? 0,
            budget: now.budget[c] ?? 0,
        })),
    ].filter(
        (r) =>
            (f.flow === "all" || r.flow === f.flow) &&
            (f.category === "all" || r.category === f.category),
    );

    const monthly = monthlyMoney(school);
    let running_net = 0;
    const overBudget = costs.filter(
        (c) => (now.budget[c] ?? 0) > 0 && now.expense[c] > now.budget[c] * 1.1,
    );
    const insights = [
        `${inr(net)} ${net >= 0 ? "surplus" : "deficit"}: ${inr(now.inflow)} came in and ${inr(now.outflow)} went out.`,
    ];
    if (overBudget.length) insights.push(`${overBudget.slice(0, 3).join(", ")} ran over budget.`);

    const donut = (id: string, title: string, entries: [string, number][]): ChartData => ({
        id,
        title,
        kind: "donut",
        switchable: ["donut", "bar"],
        format: "inr",
        index: "label",
        categories: ["value"],
        data: entries.map(([label, value]) => ({ label, value: Math.round(value) })),
        clickFilter: "category",
        sample: true,
        note: "Only fees and salaries are recorded; the rest is sample data.",
    });

    return {
        kpis: [
            {
                id: "in",
                label: "Total inflow",
                value: inr(now.inflow),
                delta: change(now.inflow, before?.inflow),
                tone: "mint",
            },
            {
                id: "out",
                label: "Total outflow",
                value: inr(now.outflow),
                delta: change(now.outflow, before?.outflow),
                lowerIsBetter: true,
                tone: "coral",
            },
            {
                id: "net",
                label: net >= 0 ? "Surplus" : "Deficit",
                value: inr(Math.abs(net)),
                tone: net >= 0 ? "forest" : "coral",
            },
            {
                id: "other",
                label: "Other income",
                value: inr(other),
                tone: "teal",
                hint: "Besides fees",
            },
            {
                id: "run",
                label: "Running costs",
                value: inr(running),
                tone: "amber",
                hint: "Besides salaries",
            },
            {
                id: "sal",
                label: "Salary share",
                value: pct(now.outflow ? (now.salary / now.outflow) * 100 : 0),
                tone: "teal",
                hint: "Of outflow",
            },
        ],
        insights,
        appliesTo: ["year", "month", "flow", "category"],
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
            donut(
                "sources",
                "Inflow by source",
                sources.map((c) => [c, now.income[c] ?? 0]),
            ),
            donut(
                "categories",
                "Outflow by category",
                costs.map((c) => [c, now.expense[c] ?? 0]),
            ),
            {
                id: "budget",
                title: "Budget and actual spend",
                kind: "bar",
                switchable: ["bar", "hbar"],
                format: "inr",
                index: "label",
                categories: ["Budget", "Actual"],
                data: costs.map((c) => ({
                    label: c,
                    Budget: Math.round(now.budget[c] ?? 0),
                    Actual: Math.round(now.expense[c] ?? 0),
                })),
                clickFilter: "category",
                sample: true,
                note: "Budgets are sample data.",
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
                    running_net += totalOf(m.income) - totalOf(m.expense);
                    return { label: m.month, "Net cash": Math.round(running_net) };
                }),
            },
        ],
        table: {
            title: "Income and expenses",
            columns: [
                { key: "flow", header: "Type" },
                { key: "category", header: "Category" },
                { key: "amount", header: "Amount", format: "inr", align: "right" },
                { key: "share", header: "Share of type", format: "pct", align: "right" },
                { key: "budget", header: "Budget", format: "inr", align: "right" },
                { key: "variance", header: "Over / under", format: "inr", align: "right" },
            ],
            rows: rows.map((r) => {
                const total = r.flow === "Inflow" ? now.inflow : now.outflow;
                return {
                    id: `cat:${r.category}`,
                    flow: r.flow,
                    category: r.category,
                    amount: Math.round(r.amount),
                    share: round1(total ? (r.amount / total) * 100 : 0),
                    budget: Math.round(r.budget),
                    variance: r.budget ? Math.round(r.amount - r.budget) : 0,
                };
            }),
            searchKeys: ["flow", "category"],
            sortKey: "amount",
            sortDir: "desc",
        },
    };
}
