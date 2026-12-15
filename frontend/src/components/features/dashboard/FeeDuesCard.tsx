"use client";

import { useState } from "react";

import { Card, Modal } from "@/components/ui";
import type { DashboardData } from "@/types";

type Due = NonNullable<DashboardData["feeDues"]>[number];

const money = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
const monthsText = (n: number) => `${n} ${n === 1 ? "month" : "months"}`;

// TEMPORARY sample rows, shown only while the school has no real dues yet.
const SAMPLE_DUES: Due[] = [
    { name: "Rohan Mehta", className: "Class 9-A", months: 6, amount: 18000 },
    { name: "Ananya Sharma", className: "Class 7-B", months: 5, amount: 12500 },
    { name: "Kabir Singh", className: "Class 10-C", months: 4, amount: 16000 },
    { name: "Meera Iyer", className: "Class 5-A", months: 3, amount: 7500 },
    { name: "Aarav Gupta", className: "Class 8-B", months: 3, amount: 9000 },
    { name: "Isha Verma", className: "Class 6-A", months: 2, amount: 5000 },
    { name: "Dev Patel", className: "Class 11-A", months: 2, amount: 11000 },
    { name: "Sara Khan", className: "Class 4-C", months: 1, amount: 2500 },
];

function DueRows({ items }: { items: Due[] }) {
    return (
        <table className="w-full text-sm">
            <thead>
                <tr className="text-muted-foreground border-b text-left text-xs">
                    <th className="py-2 pr-3 font-medium">Student</th>
                    <th className="py-2 pr-3 font-medium">Class</th>
                    <th className="py-2 pr-3 font-medium">Pending for</th>
                    <th className="py-2 text-right font-medium">Amount</th>
                </tr>
            </thead>
            <tbody>
                {items.map((d, i) => (
                    <tr key={`${d.name}-${i}`} className="border-b last:border-0">
                        <td className="py-2 pr-3 font-medium">{d.name}</td>
                        <td className="py-2 pr-3">{d.className || "—"}</td>
                        <td className="py-2 pr-3">{monthsText(d.months)}</td>
                        <td className="py-2 text-right font-semibold">{money(d.amount)}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

// Students with fees pending, longest overdue first: top 5 here, everybody in the popup.
export default function FeeDuesCard({ items: real = [] }: { items?: Due[] }) {
    const isSample = real.length === 0;
    const items = isSample ? SAMPLE_DUES : real;
    const [open, setOpen] = useState(false);

    return (
        <Card
            title="Pending fees"
            className="dashboard-card xl:col-span-12"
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
                <p className="text-muted-foreground text-sm">No student has fees pending.</p>
            ) : (
                <DueRows items={items.slice(0, 5)} />
            )}
            <Modal
                open={open}
                title={`Pending fees - all students (${items.length})`}
                onClose={() => setOpen(false)}
            >
                <div className="max-h-[60vh] overflow-y-auto pr-1">
                    <DueRows items={items} />
                </div>
            </Modal>
        </Card>
    );
}
