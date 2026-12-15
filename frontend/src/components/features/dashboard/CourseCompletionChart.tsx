"use client";

import { useState } from "react";

import { Card, Modal } from "@/components/ui";
import { BarChart } from "@/components/tremor/BarChart";
import type { DashboardData } from "@/types";

type Item = NonNullable<DashboardData["courseCompletion"]>[number];

// Syllabus completion of every class-section, highest to lowest.
export default function CourseCompletionChart({ items = [] }: { items?: Item[] }) {
    const [open, setOpen] = useState(false);
    return (
        <Card
            title="Class course completion"
            className="dashboard-card xl:col-span-8"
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
                <p className="text-muted-foreground text-sm">
                    No class has a chapter plan yet, so there is no course completion to show.
                </p>
            ) : (
                <BarChart
                    data={items}
                    index="className"
                    categories={["percent"]}
                    colors={["#6b7280"]}
                    valueFormatter={(val) => `${val}%`}
                    yAxisWidth={48}
                    className="mt-4 h-64"
                    showLegend={false}
                />
            )}
            <Modal
                open={open}
                title="Course completion - every class-section"
                onClose={() => setOpen(false)}
            >
                {items.length === 0 ? (
                    <p className="text-muted-foreground text-sm">No chapter plans yet.</p>
                ) : (
                    <ul className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
                        {items.map((c) => (
                            <li key={c.className}>
                                <div className="mb-1 flex items-center justify-between text-sm">
                                    <span className="font-medium">{c.className}</span>
                                    <span className="text-muted-foreground">
                                        {c.percent.toFixed(1)}% · {c.subjects}{" "}
                                        {c.subjects === 1 ? "subject" : "subjects"}
                                    </span>
                                </div>
                                <div className="bg-muted h-2.5 w-full overflow-hidden rounded-full">
                                    <div
                                        className="h-full rounded-full bg-[#6b7280]"
                                        style={{ width: `${Math.min(100, c.percent)}%` }}
                                    />
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </Modal>
        </Card>
    );
}
