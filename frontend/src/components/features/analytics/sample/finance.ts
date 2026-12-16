// Finance tab: student fees, staff payroll and other income and expenses.

import { dataset, sum, type Dataset } from "./compute";
import { change, clickScope, groupByScope, perMonth, previous, round1 } from "./shared";
import { inr, num, pct } from "../format";
import { Context, Filters, TabData } from "../types";

// ---- Finance --------------------------------------------------------------------------------

function financeMetrics(ds: Dataset) {
    return {
        expected: sum(ds.rows.map((d) => d.expectedTotal)),
        collected: sum(ds.rows.map((d) => d.paidTotal)),
        due: sum(ds.rows.map((d) => d.due)),
    };
}

export function fees(f: Filters, ctx: Context): TabData {
    const ds = dataset(ctx.school, f);
    const m = financeMetrics(ds);
    const defaulters = ds.rows.filter((d) => d.monthsPending >= 3);
    const prev = previous(f, ctx);
    const before = prev ? financeMetrics(dataset(prev.school, prev.f)) : undefined;

    const { entries } = groupByScope(ds.rows, f);
    const statusDs = dataset(ctx.school, f, ["feeStatus"]);
    const modeDs = dataset(ctx.school, f, ["paymentMode"]);
    const monthly = perMonth(ctx, f, ["feeStatus", "paymentMode"], (d) => ({
        collected: sum(d.rows.map((r) => r.paidTotal)),
        expected: sum(d.rows.map((r) => r.expectedTotal)),
    }));
    const aging = ["1 month", "2 months", "3 months", "4+ months"].map((label, i) => ({
        label,
        value: Math.round(
            sum(
                ds.rows
                    .filter((d) => (i === 3 ? d.monthsPending >= 4 : d.monthsPending === i + 1))
                    .map((d) => d.due),
            ),
        ),
    }));
    const modes = ctx.school.paymentModes.map((mode) => ({
        label: mode,
        value: Math.round(
            sum(modeDs.rows.filter((d) => d.paymentMode === mode).map((d) => d.paidTotal)),
        ),
    }));

    const insights = [
        `${pct(m.expected ? (m.collected / m.expected) * 100 : 0)} of the ${inr(m.expected)} due has been collected; ${inr(m.due)} is pending.`,
    ];
    if (defaulters.length)
        insights.push(
            `${num(defaulters.length)} students are 3+ months behind, owing ${inr(sum(defaulters.map((d) => d.due)))}.`,
        );
    const topMode = [...modes].sort((a, b) => b.value - a.value)[0];
    if (topMode && topMode.value > 0)
        insights.push(`${topMode.label} is the most used payment mode (${inr(topMode.value)}).`);

    return {
        kpis: [
            {
                id: "expected",
                label: "Fees expected",
                value: inr(m.expected),
                delta: change(m.expected, before?.expected),
                tone: "teal",
                hint: "Selected period",
            },
            {
                id: "collected",
                label: "Fees collected",
                value: inr(m.collected),
                delta: change(m.collected, before?.collected),
                tone: "mint",
            },
            {
                id: "rate",
                label: "Collection rate",
                value: pct(m.expected ? (m.collected / m.expected) * 100 : 0),
                tone: "amber",
            },
            {
                id: "due",
                label: "Pending dues",
                value: inr(m.due),
                delta: change(m.due, before?.due),
                lowerIsBetter: true,
                tone: "coral",
                hint: `${num(ds.rows.filter((d) => d.due > 0).length)} students`,
            },
            {
                id: "defaulters",
                label: "Defaulters",
                value: num(defaulters.length),
                tone: "coral",
                lowerIsBetter: true,
                hint: "3+ months behind",
            },
            {
                id: "avg",
                label: "Avg paid per student",
                value: inr(ds.rows.length ? m.collected / ds.rows.length : 0),
                tone: "forest",
                hint: "Selected period",
            },
        ],
        insights,
        appliesTo: ["year", "month", "className", "section", "feeType", "paymentMode", "feeStatus"],
        sample: false,
        charts: [
            {
                id: "monthly",
                title: "Collected vs expected by month",
                kind: "bar",
                switchable: ["bar", "line"],
                format: "inr",
                index: "label",
                categories: ["Collected", "Expected"],
                data: monthly.map((t) => ({
                    label: t.month,
                    Collected: Math.round(t.value.collected),
                    Expected: Math.round(t.value.expected),
                })),
            },
            {
                id: "status",
                title: "Paid, partial and unpaid",
                kind: "donut",
                switchable: ["donut", "bar"],
                format: "num",
                index: "label",
                categories: ["value"],
                data: ["Paid", "Partial", "Unpaid"].map((s) => ({
                    label: s,
                    value: statusDs.rows.filter((d) => d.feeStatus === s).length,
                })),
                clickFilter: "feeStatus",
            },
            {
                id: "mode",
                title: "Collection by payment mode",
                kind: "donut",
                switchable: ["donut", "bar"],
                format: "inr",
                index: "label",
                categories: ["value"],
                data: modes,
                clickFilter: "paymentMode",
            },
            {
                id: "aging",
                title: "Dues by age (estimate)",
                kind: "bar",
                switchable: ["bar", "donut"],
                format: "inr",
                index: "label",
                categories: ["value"],
                data: aging,
                sample: true,
                note: "Payments are not tied to a month, so the age is estimated.",
            },
            {
                id: "section",
                title:
                    f.className === "all"
                        ? "Collection rate by class"
                        : `Collection rate by section (${f.className})`,
                kind: "bar",
                switchable: ["bar", "hbar", "line"],
                format: "pct",
                index: "label",
                categories: ["Collected"],
                data: entries.map((e) => {
                    const exp = sum(e.rows.map((d) => d.expectedTotal));
                    return {
                        label: e.label,
                        section: e.section,
                        Collected: round1(
                            exp ? (sum(e.rows.map((d) => d.paidTotal)) / exp) * 100 : 0,
                        ),
                    };
                }),
                ...clickScope(f),
            },
        ],
        table: {
            title: "Fee ledger",
            columns: [
                { key: "name", header: "Student" },
                { key: "section", header: "Class-section" },
                { key: "expected", header: "Expected", format: "inr", align: "right" },
                { key: "paid", header: "Paid", format: "inr", align: "right" },
                { key: "due", header: "Due", format: "inr", align: "right" },
                { key: "months", header: "Months pending", format: "num", align: "right" },
                { key: "status", header: "Status" },
                { key: "mode", header: "Payment mode" },
            ],
            rows: ds.rows.map((d) => ({
                id: d.id,
                name: d.name,
                section: d.classSection,
                expected: Math.round(d.expectedTotal),
                paid: Math.round(d.paidTotal),
                due: Math.round(d.due),
                months: d.monthsPending,
                status: d.feeStatus,
                mode: d.paidTotal > 0 ? d.paymentMode : "-",
            })),
            searchKeys: ["name", "section", "status"],
            sortKey: "due",
            sortDir: "desc",
        },
    };
}
