"use client";

import { Fragment, useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";

import RoleGuard from "@/components/auth/RoleGuard";
import { Card, PageHeader, Spinner, Tabs } from "@/components/ui";
import Icon from "@/components/ui/Icon";

import ChartCard from "./ChartCard";
import DataTable from "./DataTable";
import DetailPanel from "./DetailPanel";
import FilterBar from "./FilterBar";
import KpiCard from "./KpiCard";
import { defaultView, filtersFor, TABS, VIEWS } from "./config";
import { computeDetail, computeTab, DEFAULT_FILTERS } from "./sample/tabs";
import type { DetailData, FilterKey, Filters, TabId, TableRow } from "./types";
import { useSchools } from "./useSchools";

const STORAGE_KEY = "analytics.filters";

function readSaved(): Filters {
    try {
        const params = new URLSearchParams(window.location.search);
        const stored = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "{}") as Partial<Filters>;
        const next: Filters = { ...DEFAULT_FILTERS, ...stored };
        for (const key of Object.keys(DEFAULT_FILTERS) as FilterKey[]) {
            const fromUrl = params.get(key);
            if (fromUrl) next[key] = fromUrl;
        }
        return next;
    } catch {
        return DEFAULT_FILTERS;
    }
}

export default function AnalyticsPage() {
    const [tab, setTab] = useState<TabId>("Overview");
    const [view, setView] = useState("");
    // The page renders behind `RoleGuard` (client side, after sign-in), so reading the
    // saved filters straight away cannot disagree with server-rendered markup.
    const [filters, setFilters] = useState<Filters>(() =>
        typeof window === "undefined" ? DEFAULT_FILTERS : readSaved(),
    );
    const [detail, setDetail] = useState<DetailData | null>(null);

    // Filters live in one place and survive a tab switch, a refresh and a shared link.
    useEffect(() => {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(filters));
        const params = new URLSearchParams();
        for (const key of Object.keys(filters) as FilterKey[]) {
            if (filters[key] !== DEFAULT_FILTERS[key]) params.set(key, filters[key]);
        }
        const query = params.toString();
        window.history.replaceState(null, "", query ? `?${query}` : window.location.pathname);
    }, [filters]);

    const change = useCallback((key: FilterKey, value: string) => {
        setFilters((current) => {
            const next = { ...current, [key]: value };
            // A clicked bar/slice that is already the filter switches it off again.
            if (value === current[key] && key !== "year") next[key] = "all";
            // Dependants: a new class starts from all sections; a subject the new class does
            // not study, or a teacher who does not teach it, is dropped.
            if (key === "className") next.section = "all";
            // A new department / subject drops a subject / teacher that is not part of it.
            if (key === "department") next.subject = "all";
            if (key === "subject" || key === "className" || key === "department")
                next.teacher = "all";
            return next;
        });
    }, []);

    const clear = useCallback(() => {
        setFilters((current) => ({ ...DEFAULT_FILTERS, year: current.year }));
    }, []);

    const schools = useSchools(filters.year);
    const { school, ctx } = schools;
    // The session actually loaded decides the year (an empty year means "the current one").
    const effective = useMemo(
        () => (school ? { ...filters, year: school.year } : filters),
        [filters, school],
    );
    const activeView = view || defaultView(tab);
    const keys = filtersFor(tab, activeView);
    const deferred = useDeferredValue(effective);
    const data = useMemo(
        () => (ctx ? computeTab(tab, activeView, deferred, ctx) : null),
        [tab, activeView, deferred, ctx],
    );
    const stale = deferred !== effective;

    const openDetail = (row: TableRow) => {
        if (!school) return;
        const next = computeDetail(String(row.id), effective, school);
        if (next) setDetail(next);
    };

    const compareLabel = filters.month !== "all" ? "vs last month" : "vs last year";
    const activeFilters = effective as unknown as Record<string, string>;

    return (
        <RoleGuard
            allowedRoles={["SCHOOL_ADMIN", "PRINCIPAL", "HOD", "ACCOUNTANT", "SYSTEM_ADMIN"]}
        >
            <div className="space-y-5">
                <PageHeader title="Analytics" />
                <Tabs
                    tabs={TABS}
                    active={tab}
                    onChange={(t) => {
                        setTab(t as TabId);
                        setView("");
                    }}
                />
                {VIEWS[tab] && (
                    <div className="flex flex-wrap gap-2">
                        {VIEWS[tab]?.map((name) => (
                            <button
                                key={name}
                                type="button"
                                onClick={() => setView(name)}
                                className={`cursor-pointer rounded-full border px-4 py-1.5 text-sm transition-colors ${name === activeView ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:text-foreground"}`}
                            >
                                {name}
                            </button>
                        ))}
                    </div>
                )}

                {schools.loading || !school || !data ? (
                    <Spinner />
                ) : (
                    <>
                        <FilterBar
                            tab={tab}
                            keys={keys}
                            filters={effective}
                            school={school}
                            onChange={change}
                            onClear={clear}
                        />

                        <div
                            className={
                                stale ? "space-y-5 opacity-70 transition-opacity" : "space-y-5"
                            }
                        >
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-6">
                                {data.kpis.map((kpi) => (
                                    <KpiCard key={kpi.id} kpi={kpi} compareLabel={compareLabel} />
                                ))}
                            </div>

                            {(data.insights.length > 0 || (data.alerts?.length ?? 0) > 0) && (
                                <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                                    {data.insights.length > 0 && (
                                        <Card className="dashboard-card !p-4">
                                            <h3 className="text-foreground mb-2 text-sm font-semibold">
                                                Key insights
                                            </h3>
                                            <ul className="space-y-2">
                                                {data.insights.map((text) => (
                                                    <li key={text} className="flex gap-2 text-sm">
                                                        <Icon
                                                            name="ai"
                                                            size={16}
                                                            className="text-primary mt-0.5 shrink-0"
                                                        />
                                                        <span>{text}</span>
                                                    </li>
                                                ))}
                                            </ul>
                                        </Card>
                                    )}
                                    {(data.alerts?.length ?? 0) > 0 && (
                                        <Card className="dashboard-card !p-4">
                                            <h3 className="text-foreground mb-2 text-sm font-semibold">
                                                Alerts
                                            </h3>
                                            <ul className="space-y-2">
                                                {data.alerts?.map((alert) => (
                                                    <li key={alert.id}>
                                                        <button
                                                            type="button"
                                                            disabled={!alert.apply}
                                                            onClick={() =>
                                                                alert.apply &&
                                                                setFilters((c) => ({
                                                                    ...c,
                                                                    ...alert.apply,
                                                                }))
                                                            }
                                                            className={`flex w-full items-start gap-2 text-left text-sm ${alert.apply ? "cursor-pointer hover:underline" : "cursor-default"}`}
                                                        >
                                                            <span
                                                                className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${alert.level === "danger" ? "bg-[#d86052]" : alert.level === "warning" ? "bg-[#d9971f]" : "bg-[#278f9b]"}`}
                                                            />
                                                            <span>{alert.text}</span>
                                                        </button>
                                                    </li>
                                                ))}
                                            </ul>
                                        </Card>
                                    )}
                                </div>
                            )}

                            {(["top", "rest"] as const).map((part) => {
                                const group =
                                    part === "top" ? data.charts.slice(0, 2) : data.charts.slice(2);
                                return (
                                    <Fragment key={part}>
                                        {part === "rest" && (
                                            <DataTable
                                                key={`${tab}-${activeView}`}
                                                table={data.table}
                                                onRowClick={openDetail}
                                            />
                                        )}
                                        {group.length > 0 && (
                                            <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
                                                {group.map((chart) => (
                                                    <ChartCard
                                                        key={`${tab}-${activeView}-${chart.id}`}
                                                        chart={chart}
                                                        onFilter={change}
                                                        activeFilters={activeFilters}
                                                    />
                                                ))}
                                            </div>
                                        )}
                                    </Fragment>
                                );
                            })}
                        </div>
                    </>
                )}
            </div>
            <DetailPanel detail={detail} onClose={() => setDetail(null)} />
        </RoleGuard>
    );
}
