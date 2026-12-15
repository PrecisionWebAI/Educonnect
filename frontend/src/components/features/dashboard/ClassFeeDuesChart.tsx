"use client";

import { Card } from "@/components/ui";
import type { DashboardData } from "@/types";

type Due = NonNullable<DashboardData["feeDues"]>[number];
type ClassDue = { className: string; students: number; amount: number };

// TEMPORARY sample rows, shown only while the school has no real dues yet.
const SAMPLE: ClassDue[] = [
    { className: "Class 9-A", students: 14, amount: 126000 },
    { className: "Class 10-C", students: 11, amount: 98000 },
    { className: "Class 7-B", students: 9, amount: 56000 },
    { className: "Class 8-B", students: 7, amount: 41500 },
    { className: "Class 6-A", students: 5, amount: 25000 },
    { className: "Class 5-A", students: 3, amount: 14500 },
    { className: "Class 4-C", students: 2, amount: 6000 },
];

const money = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

function byClass(items: Due[]): ClassDue[] {
    const map = new Map<string, ClassDue>();
    for (const d of items) {
        const key = d.className || "No class";
        const row = map.get(key) ?? { className: key, students: 0, amount: 0 };
        row.students += 1;
        row.amount += d.amount;
        map.set(key, row);
    }
    return [...map.values()].sort(
        (a, b) =>
            b.students - a.students ||
            b.amount - a.amount ||
            a.className.localeCompare(b.className),
    );
}

// Classes with at least one student behind on fees, the most students first.
export default function ClassFeeDuesChart({ items = [] }: { items?: Due[] }) {
    const rows = items.length > 0 ? byClass(items) : SAMPLE;
    const max = rows.reduce((m, r) => Math.max(m, r.students), 0);

    return (
        <Card title="Pending fees by class" className="dashboard-card xl:col-span-6">
            <ul className="space-y-3">
                {rows.map((r) => (
                    <li key={r.className} className="flex items-center gap-3">
                        <span className="w-24 shrink-0 truncate text-sm font-medium">
                            {r.className}
                        </span>
                        <div className="bg-muted h-8 flex-1 overflow-hidden rounded-md">
                            <div
                                className="flex h-full min-w-fit items-center rounded-md bg-[#d86052] px-3 text-xs font-medium whitespace-nowrap text-white"
                                style={{ width: `${max > 0 ? (r.students / max) * 100 : 0}%` }}
                            >
                                {r.students} {r.students === 1 ? "student" : "students"} ·{" "}
                                {money(r.amount)}
                            </div>
                        </div>
                    </li>
                ))}
            </ul>
        </Card>
    );
}
