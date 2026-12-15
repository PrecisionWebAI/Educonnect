"use client";

import type { DashboardData } from "@/types";
import { Badge } from "@/components/ui";
import Icon, { type IconName } from "@/components/ui/Icon";

import { Card } from "@/components/tremor/Card";

// The four headline metrics stay prominent; secondary metrics remain easy to scan.

const KPI_ICONS: Record<string, IconName> = {
    "Total Students": "groups",
    "Total Staff": "guardian",
    "Today's Attendance": "attendance",
    "Avg. Marks (Term 1)": "trending",
    "Fees Collected": "wallet",
    "Pending Fees": "warning",
};

const KPI_ACCENTS: Record<string, string> = {
    "Total Students": "dashboard-kpi--teal",
    "Total Staff": "dashboard-kpi--forest",
    "Today's Attendance": "dashboard-kpi--mint",
    "Fees Collected": "dashboard-kpi--amber",
    "Pending Fees": "dashboard-kpi--coral",
    "Avg. Marks (Term 1)": "dashboard-kpi--forest",
};

export default function KpiGrid({ kpis }: { kpis: DashboardData["kpis"] }) {
    // The order of the cards: students, staff, attendance, then the two fee cards.
    const priority = [
        "Total Students",
        "Total Staff",
        "Today's Attendance",
        "Fees Collected",
        "Pending Fees",
    ];
    const ordered = [...kpis].sort((a, b) => {
        const aPriority = priority.indexOf(a.label);
        const bPriority = priority.indexOf(b.label);
        return (
            (aPriority < 0 ? priority.length : aPriority) -
            (bPriority < 0 ? priority.length : bPriority)
        );
    });
    // Only these cards: the "Needs attention" strip that listed the rest is gone.
    const headlineKpis = ordered.slice(0, priority.length);

    return (
        <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
                {headlineKpis.map((k) => (
                    <Card
                        key={k.label}
                        className={`dashboard-card dashboard-kpi ${KPI_ACCENTS[k.label] ?? "dashboard-kpi--teal"}`}
                    >
                        <div className="flex items-start justify-between gap-3">
                            <span className="text-muted-foreground text-sm font-medium">
                                {k.label}
                            </span>
                            <span className="dashboard-kpi-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-lg">
                                <Icon name={KPI_ICONS[k.label] ?? "dashboard"} size={18} />
                            </span>
                        </div>
                        <div className="mt-5 flex flex-wrap items-baseline justify-between gap-2">
                            <span className="text-foreground text-3xl font-semibold tracking-tight">
                                {k.value}
                            </span>
                            {k.delta !== 0 && (
                                <Badge tone="muted">
                                    {k.delta > 0 ? "+" : "-"}
                                    {Math.abs(k.delta).toFixed(1)}%
                                </Badge>
                            )}
                        </div>
                        {k.hint && <p className="text-muted-foreground mt-1 text-xs">{k.hint}</p>}
                    </Card>
                ))}
            </div>
        </div>
    );
}
