"use client";

import { useState } from "react";
import { getDashboard } from "@/services";
import { useApiQuery } from "@/lib/api/use-api-query";
import { Card, Spinner } from "@/components/ui";
import Icon from "@/components/ui/Icon";
import { useAuth } from "@/providers/auth-context";
import KpiGrid from "./KpiGrid";
import CourseCompletionChart from "./CourseCompletionChart";
import FeeDuesCard from "./FeeDuesCard";
import ClassFeeDuesChart from "./ClassFeeDuesChart";
import ClassFeeCollectionChart from "./ClassFeeCollectionChart";
import TeacherWorkloadCard from "./TeacherWorkloadCard";
import StaffAttendanceCard from "./StaffAttendanceCard";
import AttendanceByClassModal from "./AttendanceByClassModal";
import AttendanceChart from "./AttendanceChart";
import DashboardFeeds from "./DashboardFeeds";
import AiInsightsCard from "./AiInsightsCard";
import TopStudentsCard from "./TopStudentsCard";

// Director dashboard: school-wide metrics, trends, and operational updates.
export default function DirectorDashboard() {
    const { user } = useAuth();
    const [attendanceDetailsOpen, setAttendanceDetailsOpen] = useState(false);
    const dashboardQuery = useApiQuery(["dashboard"], getDashboard);
    const data = dashboardQuery.data ?? null;

    if (!data) return <Spinner />;

    const now = new Date();
    // "Monday, 15 Apr 2024"
    const today = now.toLocaleDateString("en-GB", {
        weekday: "long",
        day: "numeric",
        month: "short",
        year: "numeric",
    });
    const firstName = user?.fullName.trim().split(/\s+/)[0] || "there";

    return (
        <div className="dashboard-page mx-auto w-full max-w-[1440px] space-y-6">
            <section className="dashboard-hero">
                <div className="dashboard-hero-content">
                    {/* Just the day and a greeting: the box used to carry a tagline, three
                        action buttons and a "School snapshot" panel. */}
                    <div className="relative z-10 col-span-full flex flex-wrap items-center justify-between gap-3">
                        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
                            Welcome {firstName}
                        </h1>
                        <span className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/15 px-3 py-1.5 text-sm font-medium text-white">
                            <Icon name="calendar" size={16} />
                            {today}
                        </span>
                    </div>
                </div>
                <span className="dashboard-hero-orb dashboard-hero-orb--teal" aria-hidden="true" />
                <span className="dashboard-hero-orb dashboard-hero-orb--coral" aria-hidden="true" />
            </section>

            <KpiGrid kpis={data.kpis} />

            <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
                <Card
                    title="Attendance this week"
                    className="dashboard-card xl:col-span-8"
                    action={
                        <button
                            type="button"
                            onClick={() => setAttendanceDetailsOpen(true)}
                            className="text-primary cursor-pointer text-sm font-medium hover:underline"
                        >
                            View details
                        </button>
                    }
                >
                    <AttendanceChart trend={data.attendanceTrend} />
                </Card>
                <AttendanceByClassModal
                    open={attendanceDetailsOpen}
                    onClose={() => setAttendanceDetailsOpen(false)}
                    items={data.attendanceByClass ?? []}
                />

                <StaffAttendanceCard data={data.staffAttendance} />

                <div className="flex flex-col gap-5 xl:col-span-4 xl:col-start-9 xl:row-span-2 xl:row-start-1">
                    <AiInsightsCard />
                    <TeacherWorkloadCard items={data.teacherWorkload} />
                </div>

                <FeeDuesCard items={data.feeDues} />
                <ClassFeeDuesChart items={data.feeDues} />
                <ClassFeeCollectionChart data={data.feeCollection} />

                <CourseCompletionChart items={data.courseCompletion} />

                <TopStudentsCard data={data.topStudents} />

                <DashboardFeeds upcoming={data.upcoming} notices={data.notices} />
            </div>
        </div>
    );
}
