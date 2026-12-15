"use client";

import { useState } from "react";

import { Card, Modal } from "@/components/ui";
import type { DashboardData } from "@/types";

type Item = NonNullable<DashboardData["teacherWorkload"]>[number];

const BAND_COLORS: Record<string, string> = {
    Overloaded: "#e5487f",
    Steady: "#2f9b70",
    Light: "#d9971f",
};

function Bars({ items, max }: { items: Item[]; max: number }) {
    return (
        <ul className="space-y-3">
            {items.map((t, i) => (
                <li key={`${t.name}-${i}`}>
                    <div className="mb-1 flex items-center justify-between gap-3 text-sm">
                        <span className="truncate font-medium">{t.name}</span>
                        <span className="text-muted-foreground shrink-0">
                            {t.periods} periods/wk
                        </span>
                    </div>
                    <div className="bg-muted h-2.5 w-full overflow-hidden rounded-full">
                        <div
                            className="h-full rounded-full"
                            style={{
                                width: `${max > 0 ? (t.periods / max) * 100 : 0}%`,
                                background: BAND_COLORS[t.band] ?? "#278f9b",
                            }}
                        />
                    </div>
                </li>
            ))}
        </ul>
    );
}

// Teacher workload (periods per week), busiest first: top 5 here, everybody in the popup.
export default function TeacherWorkloadCard({ items = [] }: { items?: Item[] }) {
    const [open, setOpen] = useState(false);
    const max = items.reduce((m, t) => Math.max(m, t.periods), 0);

    return (
        <Card
            title="Teacher Workload"
            className="dashboard-card"
            action={
                <button
                    type="button"
                    onClick={() => setOpen(true)}
                    className="text-primary cursor-pointer text-sm font-medium hover:underline"
                >
                    View details
                </button>
            }
        >
            {items.length === 0 ? (
                <p className="text-muted-foreground text-sm">No teacher timetable yet.</p>
            ) : (
                <Bars items={items.slice(0, 5)} max={max} />
            )}
            <Modal
                open={open}
                title="Teacher workload (highest to lowest)"
                onClose={() => setOpen(false)}
            >
                <div className="max-h-[60vh] overflow-y-auto pr-1">
                    <Bars items={items} max={max} />
                </div>
            </Modal>
        </Card>
    );
}
