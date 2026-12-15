"use client";

import { Modal } from "@/components/ui";
import type { DashboardData } from "@/types";

// Today's attendance, class by class, as horizontal bars.
export default function AttendanceByClassModal({
    open,
    onClose,
    items,
}: {
    open: boolean;
    onClose: () => void;
    items: NonNullable<DashboardData["attendanceByClass"]>;
}) {
    return (
        <Modal open={open} title="Today's attendance by class" onClose={onClose}>
            {items.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                    Attendance has not been marked for any class today.
                </p>
            ) : (
                <ul className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
                    {items.map((c) => (
                        <li key={c.name}>
                            <div className="mb-1 flex items-center justify-between text-sm">
                                <span className="font-medium">{c.name}</span>
                                <span className="text-muted-foreground">
                                    {c.percent.toFixed(1)}% ({c.present}/{c.total})
                                </span>
                            </div>
                            <div className="bg-muted h-2.5 w-full overflow-hidden rounded-full">
                                <div
                                    className="h-full rounded-full bg-[#2f9b70]"
                                    style={{ width: `${Math.min(100, c.percent)}%` }}
                                />
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </Modal>
    );
}
