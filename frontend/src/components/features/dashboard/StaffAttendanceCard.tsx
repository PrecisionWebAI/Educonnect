"use client";

import { useState } from "react";
import Link from "next/link";

import { Card } from "@/components/ui";
import type { DashboardData } from "@/types";

type Overview = NonNullable<DashboardData["staffAttendance"]>;

const SEGMENTS = [
    { key: "present", label: "Present", color: "#2f9b70" },
    { key: "absent", label: "Absent", color: "#e5487f" },
    { key: "leave", label: "Leave", color: "#d9dce1" },
] as const;

// Today's staff attendance as a donut, for all staff or for teachers only.
export default function StaffAttendanceCard({ data }: { data?: Overview | null }) {
    const [scope, setScope] = useState<"all" | "teachers">("all");
    if (!data) return null;
    const s = data[scope];

    const radius = 52;
    const circumference = 2 * Math.PI * radius;
    const counted = s.present + s.absent + s.leave;
    let offset = 0;

    return (
        <Card
            title="Today's Staff Attendance"
            className="dashboard-card xl:col-span-8"
            action={
                <Link
                    href="/dashboard/teachers"
                    className="text-sm font-medium text-[#e5487f] hover:underline"
                >
                    View Details
                </Link>
            }
        >
            <div className="mb-4 inline-flex rounded-lg border p-0.5 text-sm">
                {(
                    [
                        ["all", "All staff"],
                        ["teachers", "Only teachers"],
                    ] as const
                ).map(([key, text]) => (
                    <button
                        key={key}
                        type="button"
                        onClick={() => setScope(key)}
                        className={`cursor-pointer rounded-md px-3 py-1 font-medium ${
                            scope === key
                                ? "bg-primary text-primary-foreground"
                                : "text-muted-foreground"
                        }`}
                    >
                        {text}
                    </button>
                ))}
            </div>
            <div className="flex flex-wrap items-center gap-8">
                <div className="relative h-40 w-40 shrink-0">
                    <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
                        <circle
                            cx="70"
                            cy="70"
                            r={radius}
                            fill="none"
                            stroke="#eceef1"
                            strokeWidth="16"
                        />
                        {counted > 0 &&
                            SEGMENTS.map((seg) => {
                                const length = (s[seg.key] / counted) * circumference;
                                const circle = (
                                    <circle
                                        key={seg.key}
                                        cx="70"
                                        cy="70"
                                        r={radius}
                                        fill="none"
                                        stroke={seg.color}
                                        strokeWidth="16"
                                        strokeDasharray={`${length} ${circumference - length}`}
                                        strokeDashoffset={-offset}
                                    />
                                );
                                offset += length;
                                return circle;
                            })}
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                        <span className="text-2xl font-semibold">{s.percent.toFixed(1)}%</span>
                        <span className="text-muted-foreground text-xs">Present</span>
                    </div>
                </div>
                <ul className="min-w-[200px] flex-1 space-y-3 text-sm">
                    {SEGMENTS.map((seg) => (
                        <li key={seg.key} className="flex items-center justify-between gap-4">
                            <span className="flex items-center gap-2">
                                <span
                                    className="h-3 w-3 rounded-full"
                                    style={{ background: seg.color }}
                                />
                                {seg.label}
                            </span>
                            <span className="font-semibold">{s[seg.key]}</span>
                        </li>
                    ))}
                </ul>
            </div>
        </Card>
    );
}
