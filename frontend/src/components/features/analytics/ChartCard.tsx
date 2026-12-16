"use client";

import { useState } from "react";

import { Button, Card } from "@/components/ui";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BarChart } from "@/components/tremor/BarChart";
import { DonutChart } from "@/components/tremor/DonutChart";
import { LineChart } from "@/components/tremor/LineChart";

import { chartFormatter } from "./format";
import type { ChartData, ChartKind, FilterKey } from "./types";

/** Flip to `true` to tag every chart that runs on sample data (handy while wiring live data). */
const SHOW_SAMPLE_CHIP = false;

const KIND_LABEL: Record<ChartKind, string> = {
    bar: "Bar",
    hbar: "Bars",
    line: "Line",
    donut: "Pie",
};

const GOOD = "#2f9b70";
const WARN = "#d9971f";
const BAD = "#d86052";
const NEUTRAL = ["#278f9b", "#2f9b70", "#d9971f", "#7852b8", "#d86052", "#6b7280"];

/** Slices with a meaning (paid/unpaid, risk) keep their colour whichever order they come in. */
const MEANING: Record<string, string> = {
    Paid: GOOD,
    Partial: WARN,
    Unpaid: BAD,
    Low: GOOD,
    Medium: WARN,
    High: BAD,
    Active: GOOD,
    Left: BAD,
    Transferred: WARN,
    "95% and above": GOOD,
    "85-95%": "#278f9b",
    "75-85%": WARN,
    "Below 75%": BAD,
};

/** One colour per segment of a stacked bar (a school has more subjects than the default five). */
const STACK = [
    "#278f9b",
    "#d9971f",
    "#7852b8",
    "#2f9b70",
    "#d86052",
    "#3b6fd4",
    "#b85c9e",
    "#6b7280",
    "#8aa62f",
    "#c2683a",
];

function colorsFor(chart: ChartData): string[] | undefined {
    if (chart.stacked) return chart.categories.map((_, i) => STACK[i % STACK.length]);
    if (
        chart.kind !== "donut" &&
        chart.categories.length === 1 &&
        chart.clickFilter === undefined
    ) {
        return undefined;
    }
    const labels = chart.data.map((row) => String(row[chart.index]));
    if (labels.some((label) => MEANING[label])) {
        return labels.map((label, i) => MEANING[label] ?? NEUTRAL[i % NEUTRAL.length]);
    }
    return undefined;
}

export default function ChartCard({
    chart,
    onFilter,
    activeFilters,
}: {
    chart: ChartData;
    /** Cross-filter / drill-down: a bar or slice was clicked. */
    onFilter: (key: FilterKey, value: string) => void;
    /** Current filter values, so a clicked slice can be shown as selected. */
    activeFilters: Record<string, string>;
}) {
    const options = chart.switchable ?? [chart.kind];
    const [kind, setKind] = useState<ChartKind>(chart.kind);
    const [open, setOpen] = useState(false);
    const current = options.includes(kind) ? kind : chart.kind;
    const format = chartFormatter(chart.format);
    const selected = chart.clickFilter ? activeFilters[chart.clickFilter] : undefined;

    const clickRow = (row: Record<string, unknown>) => {
        if (!chart.clickFilter) return;
        const raw = chart.clickValueKey ? row[chart.clickValueKey] : row[chart.index];
        if (raw === undefined || raw === null) return;
        onFilter(chart.clickFilter, String(raw));
    };

    // The card shows the first rows; "View details" always opens all of them.
    const limit = chart.previewRows;
    const more = limit !== undefined;
    const shown = more ? chart.data.slice(0, limit) : chart.data;

    const bars = (rows: ChartData["data"], expanded: boolean) => (
        <BarChart
            data={rows}
            index={chart.index}
            categories={chart.categories}
            colors={colorsFor(chart)}
            stacked={chart.stacked}
            layout={current === "hbar" ? "vertical" : "horizontal"}
            valueFormatter={format}
            yAxisWidth={current === "hbar" ? 110 : chart.format === "inr" ? 64 : 48}
            showLegend={chart.categories.length > 1}
            className={current === "hbar" ? "h-72 sm:h-72" : "h-60 sm:h-60"}
            // A long list of horizontal bars grows instead of squeezing them together.
            style={
                current === "hbar"
                    ? { height: Math.max(expanded ? 320 : 288, rows.length * (expanded ? 30 : 34)) }
                    : undefined
            }
            onBarClick={
                chart.clickFilter
                    ? (row) => {
                          clickRow(row);
                          setOpen(false);
                      }
                    : undefined
            }
        />
    );

    const empty =
        chart.data.length === 0 ||
        chart.data.every((row) => chart.categories.every((c) => !Number(row[c])));

    return (
        <Card className="dashboard-card !p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h3 className="text-foreground text-sm font-semibold">
                        {chart.title}
                        {SHOW_SAMPLE_CHIP && chart.sample && (
                            <span className="text-muted-foreground ml-2 text-[10px] font-normal uppercase">
                                Sample
                            </span>
                        )}
                    </h3>
                    {selected && selected !== "all" && (
                        <p className="text-muted-foreground text-xs">Filtered: {selected}</p>
                    )}
                </div>
                <div className="ml-auto flex items-center gap-2">
                    {options.length > 1 && (
                        <div className="inline-flex rounded-md border p-0.5 text-xs">
                            {options.map((option) => (
                                <button
                                    key={option}
                                    type="button"
                                    onClick={() => setKind(option)}
                                    className={`cursor-pointer rounded px-2 py-0.5 font-medium ${
                                        current === option
                                            ? "bg-primary text-primary-foreground"
                                            : "text-muted-foreground"
                                    }`}
                                >
                                    {KIND_LABEL[option]}
                                </button>
                            ))}
                        </div>
                    )}
                    {more && (
                        <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
                            View details
                        </Button>
                    )}
                </div>
            </div>

            {empty ? (
                <p className="text-muted-foreground flex h-48 items-center justify-center text-sm">
                    No data for this selection.
                </p>
            ) : current === "donut" ? (
                <DonutChart
                    data={chart.data}
                    index={chart.index}
                    category={chart.categories[0]}
                    colors={colorsFor(chart)}
                    valueFormatter={format}
                    className="h-60 sm:h-60"
                    onSliceClick={
                        chart.clickFilter ? (name) => clickRow({ [chart.index]: name }) : undefined
                    }
                />
            ) : current === "line" ? (
                <LineChart
                    data={chart.data}
                    index={chart.index}
                    categories={chart.categories}
                    valueFormatter={format}
                    yAxisWidth={chart.format === "inr" ? 64 : 48}
                    showLegend={chart.categories.length > 1}
                    className="h-60 sm:h-60"
                />
            ) : (
                bars(shown, false)
            )}
            {chart.note && <p className="text-muted-foreground mt-1 text-[11px]">{chart.note}</p>}
            {more && (
                <Dialog open={open} onOpenChange={setOpen}>
                    <DialogContent className="sm:max-w-2xl">
                        <DialogHeader>
                            <DialogTitle>{chart.title}</DialogTitle>
                        </DialogHeader>
                        <div className="max-h-[70vh] overflow-y-auto pr-1">
                            {bars(chart.data, true)}
                        </div>
                    </DialogContent>
                </Dialog>
            )}
        </Card>
    );
}
