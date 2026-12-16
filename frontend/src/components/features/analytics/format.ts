import type { ValueFormat } from "./types";

/** Indian numbering: 12,34,567. */
export const num = (n: number) => Math.round(n).toLocaleString("en-IN");

export const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/** ₹1.2Cr / ₹3.4L / ₹56K - for chart axes. */
export const inrCompact = (n: number) => {
    const abs = Math.abs(n);
    if (abs >= 1e7) return `₹${(n / 1e7).toFixed(1)}Cr`;
    if (abs >= 1e5) return `₹${(n / 1e5).toFixed(1)}L`;
    if (abs >= 1e3) return `₹${(n / 1e3).toFixed(0)}K`;
    return `₹${Math.round(n)}`;
};

export const pct = (n: number) => `${n.toFixed(1)}%`;

export function formatValue(value: string | number, format: ValueFormat | undefined): string {
    if (typeof value === "string") return value;
    switch (format) {
        case "inr":
            return inr(value);
        case "pct":
            return pct(value);
        case "num":
            return num(value);
        default:
            return String(value);
    }
}

export function chartFormatter(format: ValueFormat): (n: number) => string {
    switch (format) {
        case "inr":
            return inrCompact;
        case "pct":
            return (n) => `${Math.round(n * 10) / 10}%`;
        default:
            return (n) => num(n);
    }
}
