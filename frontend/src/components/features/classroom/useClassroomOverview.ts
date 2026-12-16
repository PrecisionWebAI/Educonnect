"use client";

import { useMemo } from "react";
import { getClassroomOverview } from "@/services";
import { useApiQuery } from "@/lib/api/use-api-query";

/** The school-wide class grid (principal and above). */
export function useClassroomOverview() {
    // The grid changes slowly (a roster, a register a day): serve the cached copy for two
    // minutes and refresh it quietly, instead of making every visit wait on the server.
    const query = useApiQuery(["classroom", "overview"], getClassroomOverview, {
        staleTime: 2 * 60_000,
    });
    const groups = useMemo(
        () =>
            (query.data ?? []).map((group) => ({
                ...group,
                stage: group.stage
                    .trim()
                    .toLowerCase()
                    .replace(/[\s-]+/g, "_"),
            })),
        [query.data],
    );

    return {
        groups,
        loading: query.isPending,
        error: query.error,
        hasData: query.data !== undefined,
    };
}
