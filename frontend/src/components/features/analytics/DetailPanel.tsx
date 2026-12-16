"use client";

import { useEffect } from "react";

import ChartCard from "./ChartCard";
import type { DetailData } from "./types";

/** Side panel for one row (a student, a class-section): its own numbers and chart. */
export default function DetailPanel({
    detail,
    onClose,
}: {
    detail: DetailData | null;
    onClose: () => void;
}) {
    useEffect(() => {
        if (!detail) return;
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [detail, onClose]);

    if (!detail) return null;
    return (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
            <button
                type="button"
                aria-label="Close details"
                onClick={onClose}
                className="absolute inset-0 cursor-default bg-black/30"
            />
            <aside className="bg-background border-border relative flex h-full w-full flex-col gap-4 overflow-y-auto border-l p-5 shadow-xl sm:w-[28rem]">
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <h2 className="text-foreground text-lg font-semibold">{detail.title}</h2>
                        {detail.subtitle && (
                            <p className="text-muted-foreground text-sm">{detail.subtitle}</p>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="text-muted-foreground hover:text-foreground cursor-pointer text-xl leading-none"
                        aria-label="Close"
                    >
                        ×
                    </button>
                </div>
                <dl className="grid grid-cols-2 gap-3">
                    {detail.stats.map((s) => (
                        <div key={s.label} className="border-border rounded-lg border p-3">
                            <dt className="text-muted-foreground text-xs">{s.label}</dt>
                            <dd className="text-foreground text-base font-semibold">{s.value}</dd>
                        </div>
                    ))}
                </dl>
                {detail.chart && (
                    <ChartCard chart={detail.chart} onFilter={() => undefined} activeFilters={{}} />
                )}
            </aside>
        </div>
    );
}
