// Builds each tab's data (KPIs, insights, charts, table) from the school's facts.
// Same shape as the live API will return, so a tab can switch from "sample" to "live" by
// swapping the provider and nothing in the UI changes.

import { courses } from "./courses";
import { dataset } from "./compute";
import { fees } from "./finance";
import { monthDetail, overview } from "./overview";
import { incomeExpenses, payroll, staffDetail } from "./payroll";
import { round1 } from "./shared";
import { attendance, results, students } from "./students";
import { teacherDetail, teachers } from "./teachers";
import { lessons } from "./teaching";
import { filtersFor, restrict } from "../config";
import { num, pct } from "../format";
import type { Context, DetailData, Filters, School, TabData, TabId } from "../types";

export { DEFAULT_FILTERS } from "./shared";

/**
 * @param view the view inside the tab (Students: Enrolment, Attendance, Results; Finance:
 *             Fees, Payroll, Income & expenses). A filter the view does not answer to is ignored.
 */
export function computeTab(tab: TabId, view: string, input: Filters, ctx: Context): TabData {
    const filters = restrict(input, filtersFor(tab, view));
    switch (tab) {
        case "Overview":
            return overview(filters, ctx);
        case "Students":
            if (view === "Attendance") return attendance(filters, ctx);
            if (view === "Results") return results(filters, ctx);
            return students(filters, ctx);
        case "Teachers":
            return teachers(filters, ctx);
        case "Courses":
            return courses(filters, ctx);
        case "Finance":
            if (view === "Payroll") return payroll(filters, ctx);
            if (view === "Income & expenses") return incomeExpenses(filters, ctx);
            return fees(filters, ctx);
    }
}

/** Side panel for a course row (`lesson:<room>|<subject>`). */
function lessonDetail(key: string, filters: Filters, school: School): DetailData | null {
    const lesson = lessons(school, {
        ...filters,
        month: "all",
        teacher: "all",
        subject: "all",
    }).find((l) => l.key === key);
    if (!lesson) return null;
    return {
        title: `${lesson.subject} - ${lesson.classSection}`,
        subtitle: `Taught by ${lesson.teacher}`,
        stats: [
            { label: "Students", value: num(lesson.students) },
            { label: "Periods / week", value: num(lesson.periods) },
            { label: "Syllabus covered", value: pct(lesson.completion) },
            { label: "Plan", value: pct(lesson.planned) },
            { label: "Avg marks", value: pct(lesson.marks) },
            { label: "Pass rate", value: pct(lesson.pass) },
        ],
        chart: {
            id: "lesson-progress",
            title: "Covered against plan",
            kind: "bar",
            switchable: ["bar"],
            format: "pct",
            index: "label",
            categories: ["Percent"],
            data: [
                { label: "Covered", Percent: lesson.completion },
                { label: "Plan", Percent: lesson.planned },
            ],
        },
    };
}

/** The side panel for one table row: a teacher, course, staff member, month, student or class. */
export function computeDetail(id: string, filters: Filters, school: School): DetailData | null {
    if (id.startsWith("teacher:"))
        return teacherDetail(id.slice("teacher:".length), filters, school);
    if (id.startsWith("lesson:")) return lessonDetail(id.slice("lesson:".length), filters, school);
    if (id.startsWith("staff:")) return staffDetail(id.slice("staff:".length), school);
    if (id.startsWith("month:")) return monthDetail(id.slice("month:".length), school);

    const ds = dataset(school, { ...filters, month: "all" });
    const student = ds.scoped.find((d) => d.id === id);
    if (student) {
        return {
            title: student.name,
            subtitle: `${student.classSection} · ${student.admissionNo}`,
            stats: [
                { label: "Status", value: student.status },
                { label: "Gender", value: student.gender },
                { label: "Attendance", value: pct(student.attendancePct) },
                { label: "Absent days", value: num(student.absentDays) },
                { label: "Avg marks", value: student.marks === null ? "-" : pct(student.marks) },
                { label: "Risk", value: `${student.risk} (${student.riskScore})` },
            ],
            chart: {
                id: "student-att",
                title: "Attendance by month",
                kind: "bar",
                switchable: ["bar", "line"],
                format: "pct",
                index: "label",
                categories: ["Attendance"],
                data: student.attendance
                    .slice(0, ds.school.elapsed)
                    .flatMap((v, i) =>
                        v === null ? [] : [{ label: school.months[i], Attendance: round1(v) }],
                    ),
            },
        };
    }
    return null;
}
