"use client";

import { keepPreviousData } from "@tanstack/react-query";
import { useMemo } from "react";

import { useApiQuery } from "@/lib/api/use-api-query";

import { completeSchool, fetchRoster, type RosterResponse } from "./live";
import { sampleSchool, academicYears } from "./sample/roster";
import type { Context, LivePart, School } from "./types";

export interface SchoolData {
    loading: boolean;
    school: School | null;
    ctx: Context | null;
    /** Parts shown from sample data because the school has no records for them yet. */
    sampled: LivePart[];
    /** The records could not be read at all, so everything shown is sample data. */
    offline: boolean;
}

const STALE = 60_000;

/**
 * The chosen session's school (real records, with sample data only for the parts that have
 * none) plus the session before it, for the "vs last year" comparison.
 */
export function useSchools(requestedYear: string): SchoolData {
    const current = useApiQuery<RosterResponse>(
        ["analytics", "roster", requestedYear || "current"],
        () => fetchRoster(requestedYear || undefined),
        { staleTime: STALE, placeholderData: keepPreviousData, retry: 1 },
    );

    const years = useMemo(
        () => Array.from(new Set(current.data?.years ?? [])),
        [current.data?.years],
    );
    const at = current.data ? years.indexOf(current.data.year) : -1;
    const previousYear = at >= 0 ? years[at + 1] : undefined;
    const previous = useApiQuery<RosterResponse>(
        ["analytics", "roster", previousYear ?? "none"],
        () => fetchRoster(previousYear),
        { enabled: !!previousYear, staleTime: STALE },
    );

    const live = useMemo(
        () => (current.data && current.data.students.length ? completeSchool(current.data) : null),
        [current.data],
    );
    const livePrevious = useMemo(
        () =>
            previous.data && previous.data.students.length
                ? completeSchool(previous.data).school
                : null,
        [previous.data],
    );

    return useMemo(() => {
        const failed = current.isError || (!!current.data && !current.data.students.length);
        if (current.isPending) {
            return { loading: true, school: null, ctx: null, sampled: [], offline: false };
        }
        if (failed || !live) {
            const year = requestedYear || academicYears()[0];
            const school = sampleSchool(year);
            return {
                loading: false,
                school,
                ctx: { school, schoolOf: sampleSchool },
                sampled: [],
                offline: true,
            };
        }
        const schoolOf = (year: string) =>
            year === live.school.year
                ? live.school
                : livePrevious?.year === year
                  ? livePrevious
                  : undefined;
        return {
            loading: false,
            school: live.school,
            ctx: { school: live.school, schoolOf },
            sampled: live.sampled,
            offline: false,
        };
    }, [current.isError, current.isPending, current.data, live, livePrevious, requestedYear]);
}
