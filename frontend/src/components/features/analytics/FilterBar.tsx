"use client";

import { Button, Select } from "@/components/ui";

import {
    ATT_BANDS,
    departmentOf,
    EXPENSE_CATEGORIES,
    FEE_STATUSES,
    NON_TEACHING_DEPARTMENTS,
    OTHER_INCOME,
    RISK_LEVELS,
    SALARY_NON_TEACHING,
    SALARY_TEACHING,
    STUDENT_STATUSES,
} from "./sample/catalog";
import { staffRoster } from "./sample/staff";
import type { FilterKey, Filters, School, TabId } from "./types";

const LABELS: Record<FilterKey, string> = {
    year: "Academic year",
    month: "Month",
    className: "Class",
    section: "Section",
    subject: "Subject",
    teacher: "Teacher",
    department: "Department",
    studentStatus: "Student status",
    gender: "Gender",
    risk: "Risk level",
    attBand: "Attendance band",
    feeType: "Fee type",
    paymentMode: "Payment mode",
    feeStatus: "Fee status",
    flow: "Money",
    category: "Category",
};

function optionsFor(key: FilterKey, f: Filters, school: School, tab: TabId): string[] {
    switch (key) {
        case "year":
            return school.years;
        case "month":
            // Only the months that have started in that session.
            return school.months.slice(0, school.elapsed);
        case "className": {
            const levels = new Map<string, number>();
            for (const c of school.classes) levels.set(c.className, c.level);
            return [...levels.entries()].sort((a, b) => a[1] - b[1]).map(([name]) => name);
        }
        case "section":
            return Array.from(
                new Set(
                    school.classes
                        .filter((c) => f.className === "all" || c.className === f.className)
                        .map((c) => c.section),
                ),
            ).sort();
        case "subject": {
            const rooms = new Set(
                school.classes
                    .filter((c) => f.className === "all" || c.className === f.className)
                    .map((c) => c.id),
            );
            return Array.from(
                new Set(
                    school.assignments
                        .filter((a) => rooms.has(a.room))
                        .filter(
                            (a) =>
                                f.department === "all" || departmentOf(a.subject) === f.department,
                        )
                        .map((a) => a.subject),
                ),
            ).sort();
        }
        case "department": {
            const teaching = school.assignments.map((a) => departmentOf(a.subject));
            return Array.from(
                new Set(tab === "Finance" ? [...teaching, ...NON_TEACHING_DEPARTMENTS] : teaching),
            ).sort();
        }
        case "teacher": {
            if (tab === "Finance")
                return staffRoster(school)
                    .filter((s) => f.department === "all" || s.department === f.department)
                    .map((s) => s.name)
                    .sort();
            const ids = new Set(
                school.assignments
                    .filter((a) => f.subject === "all" || a.subject === f.subject)
                    .filter(
                        (a) => f.department === "all" || departmentOf(a.subject) === f.department,
                    )
                    .map((a) => a.teacherId),
            );
            return school.teachers
                .filter((t) => ids.has(t.id))
                .map((t) => t.name)
                .sort();
        }
        case "flow":
            return ["Inflow", "Outflow"];
        case "category": {
            const inflow = [...school.feeTypes, ...OTHER_INCOME];
            const outflow = [SALARY_TEACHING, SALARY_NON_TEACHING, ...EXPENSE_CATEGORIES];
            return f.flow === "Inflow"
                ? inflow
                : f.flow === "Outflow"
                  ? outflow
                  : [...inflow, ...outflow];
        }
        case "studentStatus":
            return STUDENT_STATUSES;
        case "gender":
            return Array.from(new Set(school.students.map((s) => s.gender))).sort();
        case "risk":
            return RISK_LEVELS;
        case "attBand":
            return ATT_BANDS;
        case "feeType":
            return school.feeTypes;
        case "paymentMode":
            return school.paymentModes;
        case "feeStatus":
            return FEE_STATUSES;
    }
}

function FilterSelect({
    name,
    tab,
    filters,
    school,
    onChange,
}: {
    name: FilterKey;
    tab: TabId;
    filters: Filters;
    school: School;
    onChange: (key: FilterKey, value: string) => void;
}) {
    const options = optionsFor(name, filters, school, tab);
    return (
        <div className="min-w-[8.5rem]">
            <Select
                id={`analytics-${name}`}
                label={LABELS[name]}
                value={filters[name]}
                onChange={(e) => onChange(name, e.target.value)}
            >
                {name !== "year" && <option value="all">All</option>}
                {options.map((option) => (
                    <option key={option} value={option}>
                        {option}
                    </option>
                ))}
            </Select>
        </div>
    );
}

export default function FilterBar({
    tab,
    keys,
    filters,
    school,
    onChange,
    onClear,
}: {
    tab: TabId;
    /** The filters this tab (and view) answers to - only these are shown. */
    keys: FilterKey[];
    filters: Filters;
    school: School;
    onChange: (key: FilterKey, value: string) => void;
    onClear: () => void;
}) {
    const active = keys.filter((key) => key !== "year" && filters[key] !== "all");

    return (
        <div className="dashboard-card border-border space-y-3 rounded-xl border p-4">
            <div className="flex flex-wrap items-end gap-3">
                {keys.map((key) => (
                    <FilterSelect
                        key={key}
                        name={key}
                        tab={tab}
                        filters={filters}
                        school={school}
                        onChange={onChange}
                    />
                ))}
            </div>
            {active.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                    {active.map((key) => (
                        <span
                            key={key}
                            className="bg-muted text-foreground inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs"
                        >
                            <span className="text-muted-foreground">{LABELS[key]}:</span>{" "}
                            {filters[key]}
                            <button
                                type="button"
                                aria-label={`Remove ${LABELS[key]} filter`}
                                onClick={() => onChange(key, "all")}
                                className="text-muted-foreground hover:text-foreground cursor-pointer pl-1"
                            >
                                ×
                            </button>
                        </span>
                    ))}
                    <Button variant="ghost" size="sm" onClick={onClear}>
                        Clear all
                    </Button>
                </div>
            )}
        </div>
    );
}
