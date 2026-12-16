// Which tabs there are, the views inside them and the filters each one answers to.

import { DEFAULT_FILTERS } from "./sample/shared";
import type { FilterKey, Filters, TabId } from "./types";

export const TABS: TabId[] = ["Overview", "Students", "Teachers", "Courses", "Finance"];

/** Tabs that split into views; the first is the default. */
export const VIEWS: Partial<Record<TabId, string[]>> = {
    Students: ["Enrolment", "Attendance", "Results"],
    Finance: ["Fees", "Payroll", "Income & expenses"],
};

const STUDENT_SCOPE: FilterKey[] = ["year", "month", "className", "section"];
const STUDENT_FACETS: FilterKey[] = ["studentStatus", "gender", "risk"];

/** The filters a tab (and view) answers to, in the order they are shown. */
export function filtersFor(tab: TabId, view: string): FilterKey[] {
    switch (tab) {
        case "Overview":
            return ["year", "month"];
        case "Students":
            return view === "Attendance"
                ? [...STUDENT_SCOPE, ...STUDENT_FACETS, "attBand"]
                : [...STUDENT_SCOPE, ...STUDENT_FACETS];
        case "Teachers":
            return ["year", "month", "department", "subject", "teacher", "className", "section"];
        case "Courses":
            return ["year", "month", "className", "section", "department", "subject"];
        case "Finance":
            if (view === "Payroll") return ["year", "month", "department", "teacher"];
            if (view === "Income & expenses") return ["year", "month", "flow", "category"];
            return [...STUDENT_SCOPE, "feeType", "paymentMode", "feeStatus"];
    }
}

export const defaultView = (tab: TabId) => VIEWS[tab]?.[0] ?? "";

/** A filter the tab does not answer to is switched off, even if it was set on another tab. */
export function restrict(filters: Filters, keys: FilterKey[]): Filters {
    const next = { ...filters };
    for (const key of Object.keys(DEFAULT_FILTERS) as FilterKey[])
        if (key !== "year" && !keys.includes(key)) next[key] = DEFAULT_FILTERS[key];
    return next;
}
