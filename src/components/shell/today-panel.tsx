import Link from "next/link";
import { ClipboardCheck, Clock3, LifeBuoy, ListChecks, type LucideIcon } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { karachiToday } from "@/lib/utils";

/** Today's team picture for managers: attendance, reviews waiting, tickets. Rows are limited by RLS. */
export async function TodayPanel({ userId, tasksHref }: { userId: string; tasksHref: string }) {
  const supabase = await createClient();
  const today = karachiToday();
  const head = { count: "exact" as const, head: true };
  const [checkedIn, late, toReview, tickets, tasks] = await Promise.all([
    supabase.from("attendance_days").select("id", head).eq("work_date", today).neq("user_id", userId),
    supabase.from("attendance_days").select("id", head).eq("work_date", today).gt("late_minutes", 0).neq("user_id", userId),
    supabase.from("attendance_days").select("id", head).eq("status", "submitted").neq("user_id", userId),
    supabase.from("tickets").select("id", head).in("status", ["open", "in_progress"]).neq("raised_by", userId),
    supabase.from("tasks").select("id", head).is("archived_at", null).eq("status", "submitted"),
  ]);
  const items: { label: string; value: number; hint: string; href: string; icon: LucideIcon; alert?: boolean }[] = [
    { label: "Checked in today", value: checkedIn.count ?? 0, hint: `${late.count ?? 0} late`, href: "/attendance/review", icon: Clock3 },
    { label: "Days to review", value: toReview.count ?? 0, hint: "Approve and rate behaviour", href: "/attendance/review", icon: ClipboardCheck, alert: (toReview.count ?? 0) > 0 },
    { label: "Tasks to approve", value: tasks.count ?? 0, hint: "Marked done by staff", href: tasksHref, icon: ListChecks, alert: (tasks.count ?? 0) > 0 },
    { label: "Open tickets", value: tickets.count ?? 0, hint: "Waiting for a response", href: "/tickets", icon: LifeBuoy, alert: (tickets.count ?? 0) > 0 },
  ];
  return (
    <section aria-labelledby="today-heading" className="mb-6">
      <h2 id="today-heading" className="mb-3 text-sm font-semibold text-ink">Today</h2>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {items.map(({ label, value, hint, href, icon: Icon, alert }) => (
          <Link
            key={label}
            href={href}
            className="group flex flex-col items-start gap-3 rounded-2xl border border-line bg-surface p-4 transition active:scale-[0.98] sm:flex-row sm:items-center sm:gap-4 hover:border-brand-600/40 hover:bg-brand-50/40"
          >
            <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${alert ? "bg-brand-600 text-white" : "bg-brand-50 text-brand-600"}`}>
              <Icon className="size-5" aria-hidden />
            </span>
            <span>
              <span className="block text-2xl font-semibold tabular-nums text-ink">{value}</span>
              <span className="block text-sm font-medium text-ink">{label}</span>
              <span className="block text-xs text-ink-subtle">{hint}</span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
