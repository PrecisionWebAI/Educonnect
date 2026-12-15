"use client";

import { useState } from "react";

import { Button, Card } from "@/components/ui";
import type { DashboardData } from "@/types";

type Top = NonNullable<DashboardData["topStudents"]>;

const PAGE_SIZE = 4;

const MEDALS: Record<number, string> = {
    1: "bg-amber-100 text-amber-800",
    2: "bg-slate-200 text-slate-700",
    3: "bg-orange-100 text-orange-800",
};

// Ranks 1-3 of every class-section in the latest exam that has marks.
export default function TopStudentsCard({ data }: { data?: Top | null }) {
    const [page, setPage] = useState(0);
    const sections = data?.sections ?? [];
    const pages = Math.max(1, Math.ceil(sections.length / PAGE_SIZE));
    const current = Math.min(page, pages - 1);
    const visible = sections.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
    return (
        <Card title="Top students" className="dashboard-card xl:col-span-4">
            {!data || sections.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                    No exam marks have been entered yet.
                </p>
            ) : (
                <div className="space-y-4">
                    {visible.map((section) => (
                        <div key={section.className}>
                            <p className="text-muted-foreground mb-1 text-xs font-semibold tracking-wide uppercase">
                                {section.className}
                                {section.examName && (
                                    <span className="ml-2 font-normal normal-case">
                                        · {section.examName}
                                    </span>
                                )}
                            </p>
                            <ul className="space-y-1">
                                {section.students.map((s, i) => (
                                    <li
                                        key={`${s.name}-${i}`}
                                        className="flex items-center justify-between gap-3 text-sm"
                                    >
                                        <span className="flex min-w-0 items-center gap-2">
                                            <span
                                                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${MEDALS[s.rank] ?? ""}`}
                                            >
                                                {s.rank}
                                            </span>
                                            <span className="truncate font-medium">{s.name}</span>
                                        </span>
                                        <span className="text-muted-foreground shrink-0">
                                            {s.percent.toFixed(1)}%
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ))}
                    {pages > 1 && (
                        <div className="flex items-center justify-between pt-1">
                            <Button
                                variant="outline"
                                size="sm"
                                disabled={current === 0}
                                onClick={() => setPage(current - 1)}
                            >
                                Previous
                            </Button>
                            <span className="text-muted-foreground text-xs">
                                Page {current + 1} of {pages}
                            </span>
                            <Button
                                variant="outline"
                                size="sm"
                                disabled={current >= pages - 1}
                                onClick={() => setPage(current + 1)}
                            >
                                Next
                            </Button>
                        </div>
                    )}
                </div>
            )}
        </Card>
    );
}
