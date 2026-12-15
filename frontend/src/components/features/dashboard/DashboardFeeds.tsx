"use client";

import type { DashboardData } from "@/types";
import Link from "next/link";
import { Card } from "@/components/ui";
import Icon from "@/components/ui/Icon";

// Right-side dashboard feed cards: upcoming, recent marks, notices.
export default function DashboardFeeds({
    upcoming,
    notices,
}: {
    upcoming: DashboardData["upcoming"];
    notices: DashboardData["notices"];
}) {
    return (
        <>
            <Card
                title="Upcoming Events"
                className="dashboard-card xl:col-span-6"
                action={
                    <Link
                        href="/dashboard/exams"
                        className="text-sm font-medium text-[#e5487f] hover:underline"
                    >
                        View All
                    </Link>
                }
            >
                <ul className="mt-2 space-y-1">
                    {upcoming.length === 0 && (
                        <li className="text-muted-foreground px-2 py-3 text-sm">
                            Nothing is scheduled.
                        </li>
                    )}
                    {upcoming.map((u, i) => (
                        <li
                            key={`${u.title}-${i}`}
                            className="grid grid-cols-[auto_6.5rem_1fr_auto] items-center gap-4 rounded-lg px-2 py-3"
                        >
                            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#fde7ef] text-[#e5487f]">
                                <Icon name="calendar" size={18} />
                            </span>
                            <span className="text-muted-foreground text-sm whitespace-nowrap">
                                {u.when}
                            </span>
                            <span className="text-foreground truncate font-medium">{u.title}</span>
                            <span className="text-muted-foreground text-sm whitespace-nowrap">
                                {u.detail}
                            </span>
                        </li>
                    ))}
                </ul>
            </Card>

            <Card title="Notice board" className="dashboard-card xl:col-span-6">
                <ul className="mt-2 max-h-80 space-y-3 overflow-y-auto pr-1">
                    {notices.map((n) => (
                        <li
                            key={n.title}
                            className="border-border bg-background flex flex-col rounded-lg border p-4"
                        >
                            <div className="mb-2 flex items-start justify-between">
                                <span className="font-semibold text-[var(--foreground)]">
                                    {n.title}
                                </span>
                                <span className="ml-2 text-xs whitespace-nowrap text-[var(--muted-foreground)]">
                                    {n.time}
                                </span>
                            </div>
                            <span className="line-clamp-2 text-sm text-[var(--muted-foreground)]">
                                {n.body}
                            </span>
                        </li>
                    ))}
                </ul>
            </Card>
        </>
    );
}
