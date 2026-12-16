"use client";

import { Badge } from "@/components/ui";
import Icon, { type IconName } from "@/components/ui/Icon";
import { Card } from "@/components/tremor/Card";

import type { KpiData } from "./types";

const ICONS: Record<string, IconName> = {
    students: "groups",
    total: "groups",
    attendance: "attendance",
    avg: "attendance",
    collected: "wallet",
    expected: "wallet",
    rate: "trending",
    due: "warning",
    staff: "guardian",
    dropout: "warning",
    new: "students",
    left: "warning",
    risk: "warning",
    strength: "school",
    chronic: "warning",
    top: "trending",
    best: "trending",
    worst: "warning",
    days: "calendar",
    defaulters: "warning",
    burden: "money",
};

export default function KpiCard({ kpi, compareLabel }: { kpi: KpiData; compareLabel: string }) {
    const delta = kpi.delta;
    const good = delta === undefined ? true : kpi.lowerIsBetter ? delta <= 0 : delta >= 0;
    return (
        <Card className={`dashboard-card dashboard-kpi dashboard-kpi--${kpi.tone ?? "teal"}`}>
            <div className="flex items-start justify-between gap-3">
                <span className="text-muted-foreground text-sm font-medium">{kpi.label}</span>
                <span className="dashboard-kpi-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-lg">
                    <Icon name={ICONS[kpi.id] ?? "dashboard"} size={18} />
                </span>
            </div>
            <div className="mt-4 flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-foreground text-2xl font-semibold tracking-tight">
                    {kpi.value}
                </span>
                {delta !== undefined && delta !== 0 && (
                    <Badge tone={good ? "green" : "red"}>
                        {delta > 0 ? "▲" : "▼"} {Math.abs(delta).toFixed(1)}%
                    </Badge>
                )}
            </div>
            <p className="text-muted-foreground mt-1 text-xs">
                {kpi.hint}
                {delta !== undefined && delta !== 0 && (
                    <span className="ml-1 opacity-80">
                        {kpi.hint ? "· " : ""}
                        {compareLabel}
                    </span>
                )}
            </p>
        </Card>
    );
}
