"use client";

import { useState } from "react";

import { Card } from "@/components/ui";
import { BarChart } from "@/components/tremor/BarChart";
import type { DashboardData } from "@/types";

type Collection = NonNullable<DashboardData["feeCollection"]>;
type Row = Collection["month"][number];

// TEMPORARY sample rows, shown only while no fee has been collected yet.
const SAMPLE: Collection = {
    month: [
        { className: "Class 10-C", amount: 182000 },
        { className: "Class 9-A", amount: 164000 },
        { className: "Class 8-B", amount: 141000 },
        { className: "Class 7-B", amount: 118000 },
        { className: "Class 6-A", amount: 96000 },
        { className: "Class 5-A", amount: 72000 },
        { className: "Class 4-C", amount: 51000 },
    ],
    year: [
        { className: "Class 10-C", amount: 1620000 },
        { className: "Class 9-A", amount: 1480000 },
        { className: "Class 8-B", amount: 1290000 },
        { className: "Class 7-B", amount: 1050000 },
        { className: "Class 6-A", amount: 870000 },
        { className: "Class 5-A", amount: 640000 },
        { className: "Class 4-C", amount: 430000 },
    ],
};

const money = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

// Fees collected per class, highest to lowest: this month by default, or this year.
export default function ClassFeeCollectionChart({ data }: { data?: Collection | null }) {
    const [range, setRange] = useState<"month" | "year">("month");
    const hasReal = !!data && (data.month.length > 0 || data.year.length > 0);
    const rows: Row[] = (hasReal ? data : SAMPLE)![range];

    return (
        <Card
            title="Fees collected by class"
            className="dashboard-card xl:col-span-6"
            action={
                <div className="inline-flex rounded-lg border p-0.5 text-sm">
                    {(
                        [
                            ["month", "This month"],
                            ["year", "This year"],
                        ] as const
                    ).map(([key, text]) => (
                        <button
                            key={key}
                            type="button"
                            onClick={() => setRange(key)}
                            className={`cursor-pointer rounded-md px-3 py-1 font-medium ${
                                range === key
                                    ? "bg-primary text-primary-foreground"
                                    : "text-muted-foreground"
                            }`}
                        >
                            {text}
                        </button>
                    ))}
                </div>
            }
        >
            {rows.length === 0 ? (
                <p className="text-muted-foreground text-sm">No fees collected in this period.</p>
            ) : (
                <BarChart
                    data={rows}
                    index="className"
                    categories={["amount"]}
                    colors={["var(--chart-1)"]}
                    valueFormatter={money}
                    yAxisWidth={72}
                    className="h-72"
                    showLegend={false}
                />
            )}
        </Card>
    );
}
