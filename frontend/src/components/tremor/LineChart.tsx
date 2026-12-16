"use client";

import React from "react";
import {
    CartesianGrid,
    Legend,
    Line,
    LineChart as RechartsLineChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";
import { cn } from "cn";

export interface LineChartProps extends React.HTMLAttributes<HTMLDivElement> {
    data: Record<string, unknown>[];
    index: string;
    categories: string[];
    colors?: string[];
    valueFormatter?: (value: number) => string;
    yAxisWidth?: number;
    showLegend?: boolean;
    showAnimation?: boolean;
}

const defaultColors = [
    "var(--chart-1)",
    "var(--chart-2)",
    "var(--chart-3)",
    "var(--chart-4)",
    "var(--chart-5)",
];

interface TipProps {
    active?: boolean;
    label?: string;
    payload?: { name: string; value: number; color: string }[];
    valueFormatter: (value: number) => string;
}

const Tip = ({ active, label, payload, valueFormatter }: TipProps) => {
    if (!active || !payload?.length) return null;
    return (
        <div className="border-border bg-popover rounded-lg border px-4 py-3 shadow-md">
            <p className="text-foreground mb-1 text-sm font-medium">{label}</p>
            {payload.map((entry) => (
                <div key={entry.name} className="flex items-center justify-between gap-6 text-sm">
                    <span className="flex items-center gap-2">
                        <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: entry.color }}
                        />
                        <span className="text-muted-foreground">{entry.name}</span>
                    </span>
                    <span className="text-foreground font-medium">
                        {valueFormatter(entry.value)}
                    </span>
                </div>
            ))}
        </div>
    );
};

export const LineChart = React.forwardRef<HTMLDivElement, LineChartProps>(
    (
        {
            data = [],
            index,
            categories = [],
            colors = defaultColors,
            valueFormatter = (val) => val.toString(),
            yAxisWidth = 56,
            showLegend = true,
            showAnimation = true,
            className,
            ...props
        },
        ref,
    ) => (
        <div ref={ref} className={cn("h-72 w-full sm:h-80", className)} {...props}>
            <ResponsiveContainer width="100%" height="100%">
                <RechartsLineChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid
                        strokeDasharray="none"
                        vertical={false}
                        stroke="var(--border)"
                        strokeOpacity={0.5}
                    />
                    <XAxis
                        dataKey={index}
                        tick={{ fill: "var(--muted-foreground)" }}
                        tickLine={false}
                        axisLine={false}
                        fontSize={12}
                        dy={10}
                    />
                    <YAxis
                        width={yAxisWidth}
                        tick={{ fill: "var(--muted-foreground)" }}
                        tickLine={false}
                        axisLine={false}
                        fontSize={12}
                        tickFormatter={valueFormatter}
                    />
                    <Tooltip content={<Tip valueFormatter={valueFormatter} />} />
                    {showLegend && (
                        <Legend
                            verticalAlign="top"
                            height={40}
                            iconType="circle"
                            wrapperStyle={{ fontSize: "13px", color: "var(--muted-foreground)" }}
                        />
                    )}
                    {categories.map((category, i) => (
                        <Line
                            key={category}
                            type="monotone"
                            dataKey={category}
                            stroke={colors[i % colors.length]}
                            strokeWidth={2.5}
                            dot={{ r: 3 }}
                            isAnimationActive={showAnimation}
                        />
                    ))}
                </RechartsLineChart>
            </ResponsiveContainer>
        </div>
    ),
);

LineChart.displayName = "LineChart";
