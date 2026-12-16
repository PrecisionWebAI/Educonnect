"use client";

import React from "react";
import {
    Bar,
    BarChart as RechartsBarChart,
    CartesianGrid,
    Cell,
    Legend,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";
import { cn } from "cn";

export interface BarChartProps extends React.HTMLAttributes<HTMLDivElement> {
    data: Record<string, unknown>[];
    index: string;
    categories: string[];
    colors?: string[];
    /** Optional per-bar override: (rowIndex, categoryIndex) => color.
     *  `undefined` chhodo → category color hi rahega (default behaviour). */
    cellColors?: (rowIndex: number, categoryIndex: number) => string | undefined;
    /** true → ek hi row ke saare categories ek hi bar me stack hote hain
     *  (chapter ke andar topic split dikhane ke liye). Default = grouped. */
    stacked?: boolean;
    valueFormatter?: (value: number) => string;
    yAxisWidth?: number;
    showAnimation?: boolean;
    showTooltip?: boolean;
    showLegend?: boolean;
    showGridLines?: boolean;
    layout?: "vertical" | "horizontal";
    /**
     * Optional tooltip body: receives the hovered row, so a chart can print more than the
     * value alone (the attendance trend prints the day and "12 of 16 present").
     */
    tooltipRenderer?: (row: Record<string, unknown>) => React.ReactNode;
    /** Click on a bar: gets that bar's data row. Makes the bars clickable. */
    onBarClick?: (row: Record<string, unknown>) => void;
}

const defaultColors = [
    "var(--chart-1)",
    "var(--chart-2)",
    "var(--chart-3)",
    "var(--chart-4)",
    "var(--chart-5)",
];

interface CustomTooltipProps {
    active?: boolean;
    payload?: {
        color: string;
        name: string;
        value: number;
        payload?: Record<string, unknown>;
    }[];
    label?: string;
    valueFormatter?: (value: number) => string;
    renderer?: (row: Record<string, unknown>) => React.ReactNode;
    /** Stacked bars skip the segments that are zero, so the tooltip lists only what is in the bar. */
    hideZero?: boolean;
}

const CustomTooltip = ({
    active,
    payload,
    label,
    valueFormatter,
    renderer,
    hideZero,
}: CustomTooltipProps) => {
    if (active && payload && payload.length) {
        if (renderer) {
            const row = payload[0]?.payload ?? {};
            return (
                <div className="border-border bg-popover rounded-lg border px-4 py-3 shadow-md">
                    {renderer(row)}
                </div>
            );
        }
        return (
            <div className="border-border bg-popover rounded-lg border px-4 py-3 shadow-md">
                <p className="text-foreground mb-2 text-sm font-medium">{label}</p>
                <div className="flex flex-col gap-1.5">
                    {payload
                        .filter((entry) => !hideZero || Number(entry.value) !== 0)
                        .map((entry, index: number) => (
                            <div
                                key={index}
                                className="flex items-center justify-between gap-6 text-sm"
                            >
                                <div className="flex items-center gap-2">
                                    <span
                                        className="rounded-px h-2.5 w-2.5 shrink-0"
                                        style={{ backgroundColor: entry.color }}
                                    />
                                    <span className="text-muted-foreground">{entry.name}</span>
                                </div>
                                <span className="text-foreground font-medium">
                                    {valueFormatter ? valueFormatter(entry.value) : entry.value}
                                </span>
                            </div>
                        ))}
                </div>
            </div>
        );
    }
    return null;
};

export const BarChart = React.forwardRef<HTMLDivElement, BarChartProps>(
    (
        {
            data = [],
            categories = [],
            index,
            colors = defaultColors,
            cellColors,
            stacked = false,
            valueFormatter = (val) => val.toString(),
            yAxisWidth = 56,
            showAnimation = true,
            showTooltip = true,
            showLegend = true,
            showGridLines = true,
            layout = "horizontal",
            tooltipRenderer,
            onBarClick,
            className,
            ...props
        },
        ref,
    ) => {
        return (
            <div ref={ref} className={cn("h-72 w-full sm:h-80", className)} {...props}>
                <ResponsiveContainer width="100%" height="100%">
                    <RechartsBarChart
                        data={data}
                        layout={layout}
                        margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
                        barCategoryGap="15%"
                        barGap={2}
                    >
                        {showGridLines && (
                            <CartesianGrid
                                strokeDasharray="none"
                                vertical={layout === "horizontal"}
                                horizontal={layout === "vertical"}
                                stroke="var(--border)"
                                strokeOpacity={0.5}
                            />
                        )}
                        <XAxis
                            type={layout === "horizontal" ? "category" : "number"}
                            dataKey={layout === "horizontal" ? index : undefined}
                            tick={{ fill: "var(--muted-foreground)" }}
                            tickLine={false}
                            axisLine={false}
                            fontSize={12}
                            dy={layout === "horizontal" ? 10 : 0}
                            hide={layout === "vertical"}
                        />
                        <YAxis
                            type={layout === "horizontal" ? "number" : "category"}
                            dataKey={layout === "vertical" ? index : undefined}
                            width={yAxisWidth}
                            interval={layout === "vertical" ? 0 : undefined}
                            tick={{ fill: "var(--muted-foreground)" }}
                            tickLine={false}
                            axisLine={false}
                            fontSize={12}
                            tickFormatter={layout === "horizontal" ? valueFormatter : undefined}
                        />
                        {showTooltip && (
                            <Tooltip
                                cursor={{ fill: "var(--muted)", opacity: 0.2 }}
                                content={
                                    <CustomTooltip
                                        valueFormatter={valueFormatter}
                                        renderer={tooltipRenderer}
                                        hideZero={stacked}
                                    />
                                }
                            />
                        )}
                        {showLegend && (
                            <Legend
                                verticalAlign="top"
                                height={40}
                                iconType="circle"
                                wrapperStyle={{
                                    fontSize: "13px",
                                    color: "var(--muted-foreground)",
                                    paddingBottom: "10px",
                                }}
                            />
                        )}
                        {categories.map((category, i) => (
                            <Bar
                                key={category}
                                dataKey={category}
                                fill={colors[i % colors.length]}
                                stackId={stacked ? "bar-stack" : undefined}
                                radius={
                                    stacked && i < categories.length - 1
                                        ? [0, 0, 0, 0]
                                        : layout === "horizontal"
                                          ? [4, 4, 0, 0]
                                          : [0, 4, 4, 0]
                                }
                                isAnimationActive={showAnimation}
                                style={onBarClick ? { cursor: "pointer" } : undefined}
                                onClick={
                                    onBarClick
                                        ? (entry: unknown) =>
                                              onBarClick(entry as Record<string, unknown>)
                                        : undefined
                                }
                            >
                                {cellColors
                                    ? data.map((_, rowIndex) => (
                                          <Cell
                                              key={`cell-${rowIndex}`}
                                              fill={
                                                  cellColors(rowIndex, i) ??
                                                  colors[i % colors.length]
                                              }
                                          />
                                      ))
                                    : null}
                            </Bar>
                        ))}
                    </RechartsBarChart>
                </ResponsiveContainer>
            </div>
        );
    },
);

BarChart.displayName = "BarChart";
