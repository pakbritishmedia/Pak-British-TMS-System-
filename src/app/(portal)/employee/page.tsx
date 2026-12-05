import { QuickActions } from "@/components/shell/quick-actions";
import { NotesCard } from "@/components/notes/notes-card";
import { Card, CardHeader, EmptyState, StatCard } from "@/components/ui/card";
import { WelcomeBanner } from "@/components/shell/welcome-banner";
import { requireRole } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { Clock3 } from "lucide-react";
import { PerformanceSection } from "@/components/staff/performance-section";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { loadPerformance, loadSettings } from "@/lib/data/staff";
import { formatTime, isPast, karachiToday } from "@/lib/utils";
import { ATTENDANCE_LABELS, ATTENDANCE_TONES, minutesText, type AttendanceStatus } from "@/lib/validation/staff";

export const metadata = { title: "My dashboard" };

type Assignment = {
  id: string;
  designation: string | null;
  is_primary: boolean;
  companies: { name: string } | null;
  departments: { name: string } | null;
};

export default async function EmployeeDashboard() {
  const ctx = await requireRole("employee");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("company_assignments")
    .select("id, designation, is_primary, companies(name), departments(name)")
    .eq("user_id", ctx.userId)
    .eq("status", "active")
    .order("is_primary", { ascending: false });
  if (error) throw new Error(error.message);
  const mine = await supabase
    .from("task_assignees")
    .select("tasks!inner(status, due_at, archived_at)")
    .eq("user_id", ctx.userId)
    .is("tasks.archived_at", null);
  const myTasks = ((mine.data ?? []) as unknown as { tasks: { status: string; due_at: string | null } }[]).map((r) => r.tasks);
  const openTasks = myTasks.filter((t) => !["completed", "cancelled"].includes(t.status));
  const overdue = openTasks.filter((t) => isPast(t.due_at)).length;
  const assignments = (data ?? []) as unknown as Assignment[];
  const [settings, today] = await Promise.all([
    loadSettings(supabase),
    supabase
      .from("attendance_days")
      .select("check_in_at, check_out_at, late_minutes, status")
      .eq("user_id", ctx.userId)
      .eq("work_date", karachiToday())
      .maybeSingle(),
  ]);
  const showPerformance = settings?.employees_see_performance ?? true;
  const weeks = showPerformance ? await loadPerformance(supabase, ctx.userId, 8) : null;
  const day = today.data as { check_in_at: string; check_out_at: string | null; late_minutes: number; status: AttendanceStatus } | null;

  return (
    <>
      <WelcomeBanner name={ctx.fullName.split(" ")[0] || "there"} subtitle="Your tasks, profile and company assignments." />
      <QuickActions tasksHref="/employee/tasks" />
      <div className="mb-6 grid grid-cols-3 gap-3 sm:gap-4">
        <StatCard label="Open tasks" value={openTasks.length} href="/employee/tasks" />
        <StatCard label="Overdue" value={overdue} href="/employee/tasks" />
        <StatCard label="Changes requested" value={openTasks.filter((t) => t.status === "changes_requested").length} href="/employee/tasks" />
      </div>
      <Card className="mb-6 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <span className="flex size-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><Clock3 className="size-5" aria-hidden /></span>
          <div>
            <p className="text-sm font-semibold text-ink">Today&apos;s attendance</p>
            {day ? (
              <p className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
                In at {formatTime(day.check_in_at)}
                {day.check_out_at ? `, out at ${formatTime(day.check_out_at)}` : ""}
                {day.late_minutes ? ` · ${minutesText(day.late_minutes)} late` : " · on time"}
                <Badge tone={ATTENDANCE_TONES[day.status]}>{ATTENDANCE_LABELS[day.status]}</Badge>
              </p>
            ) : (
              <p className="text-sm text-ink-muted">You have not checked in yet.</p>
            )}
          </div>
        </div>
        {!day || !day.check_out_at ? (
          <Link href="/attendance" className={buttonVariants({ variant: day ? "dark" : "primary" })}>{day ? "Check out" : "Check in"}</Link>
        ) : null}
      </Card>
      {weeks ? (
        <div className="mb-6">
          <PerformanceSection
            weeks={weeks}
            action={<Link href="/performance" className="text-sm font-medium text-brand-700 hover:underline">Details</Link>}
          />
        </div>
      ) : null}
      <NotesCard userId={ctx.userId} className="mb-6" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Profile" />
          <dl className="grid grid-cols-3 gap-x-4 gap-y-3 px-5 py-4 text-sm">
            <dt className="text-ink-subtle">Name</dt>
            <dd className="col-span-2 text-ink">{ctx.fullName || "—"}</dd>
            <dt className="text-ink-subtle">Employee ID</dt>
            <dd className="col-span-2 text-ink">{ctx.employeeCode ?? "—"}</dd>
            <dt className="text-ink-subtle">Email</dt>
            <dd className="col-span-2 text-ink">{ctx.email}</dd>
          </dl>
        </Card>
        <Card>
          <CardHeader title="My positions" />
          {assignments.length === 0 ? (
            <EmptyState title="No company assignment yet" />
          ) : (
            <ul className="divide-y divide-line">
              {assignments.map((a) => (
                <li key={a.id} className="px-5 py-3 text-sm">
                  <p className="font-medium text-ink">
                    {a.companies?.name}
                    {a.is_primary ? <span className="ml-2 text-xs font-normal text-ink-subtle">Primary</span> : null}
                  </p>
                  <p className="text-ink-muted">{[a.designation, a.departments?.name].filter(Boolean).join(" · ") || "—"}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
