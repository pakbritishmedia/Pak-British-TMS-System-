import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AnyPortalShell, requirePortalUser } from "@/components/shell/any-portal-shell";
import { PageHeader } from "@/components/shell/portal-shell";
import { AttendanceFixer } from "@/components/admin/reset-controls";
import { AttendanceReviewForm } from "@/components/staff/attendance-review";
import { Stars } from "@/components/staff/star-rating";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatTime } from "@/lib/utils";
import { ATTENDANCE_LABELS, ATTENDANCE_TONES, minutesText, type AttendanceStatus } from "@/lib/validation/staff";

export const metadata = { title: "Review attendance" };

type Row = {
  id: string;
  user_id: string;
  work_date: string;
  check_in_at: string;
  check_out_at: string | null;
  check_in_note: string | null;
  check_out_note: string | null;
  late_minutes: number;
  worked_minutes: number | null;
  expected_start: string | null;
  expected_end: string | null;
  status: AttendanceStatus;
  behaviour_rating: number | null;
  review_note: string | null;
  person: { full_name: string; employee_code: string | null } | null;
};

const SELECT =
  "id, user_id, work_date, check_in_at, check_out_at, check_in_note, check_out_note, late_minutes, worked_minutes, expected_start, expected_end, status, behaviour_rating, review_note, person:profiles!attendance_days_user_id_fkey(full_name, employee_code)";

export default async function ReviewAttendancePage() {
  const { ctx, role } = await requirePortalUser();
  const supabase = await createClient();
  const [waiting, recent] = await Promise.all([
    supabase.from("attendance_days").select(SELECT).neq("user_id", ctx.userId).in("status", ["submitted", "open"]).order("work_date", { ascending: false }).limit(200),
    supabase.from("attendance_days").select(SELECT).neq("user_id", ctx.userId).in("status", ["approved", "flagged"]).order("reviewed_at", { ascending: false }).limit(30),
  ]);
  if (waiting.error) throw new Error(waiting.error.message);
  const rows = (waiting.data ?? []) as unknown as Row[];
  const submitted = rows.filter((r) => r.status === "submitted");
  const stillIn = rows.filter((r) => r.status === "open");
  const done = (recent.data ?? []) as unknown as Row[];
  const isSuper = ctx.roles.includes("super_admin");
  const fixer = (r: Row) =>
    isSuper ? <AttendanceFixer id={r.id} workDate={r.work_date} checkIn={r.check_in_at} checkOut={r.check_out_at} status={r.status} /> : null;

  return (
    <AnyPortalShell ctx={ctx} role={role}>
      <Link href="/attendance" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Attendance
      </Link>
      <PageHeader title="Review attendance" description="Days your team has closed. Approve each one and rate behaviour, or flag it with a note." />
      <Card className="mb-6">
        <CardHeader title={`Waiting for you (${submitted.length})`} />
        {submitted.length === 0 ? (
          <EmptyState title="Nothing to review">Days appear here when someone you supervise checks out.</EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {submitted.map((r) => (
              <li key={r.id} className="grid gap-4 px-5 py-4 lg:grid-cols-[1fr_22rem]">
                <div className="text-sm">
                  <p className="font-medium text-ink">
                    {r.person?.full_name ?? "Team member"}
                    {r.person?.employee_code ? <span className="ml-2 font-normal text-ink-subtle">{r.person.employee_code}</span> : null}
                  </p>
                  <p className="text-ink-muted">{formatDate(r.work_date)}</p>
                  <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <Item label="In">{formatTime(r.check_in_at)}</Item>
                    <Item label="Out">{formatTime(r.check_out_at)}</Item>
                    <Item label="Worked">{minutesText(r.worked_minutes)}</Item>
                    <Item label="Late">{r.late_minutes ? <span className="text-danger-600">{minutesText(r.late_minutes)}</span> : "On time"}</Item>
                  </dl>
                  {r.expected_start ? <p className="mt-2 text-xs text-ink-subtle">Expected {r.expected_start.slice(0, 5)} to {r.expected_end?.slice(0, 5)}</p> : null}
                  {r.check_in_note ? <p className="mt-2 text-ink-muted"><span className="text-ink-subtle">Check-in note:</span> {r.check_in_note}</p> : null}
                  {r.check_out_note ? <p className="mt-1 text-ink-muted"><span className="text-ink-subtle">Work summary:</span> {r.check_out_note}</p> : null}
                  {fixer(r)}
                </div>
                <AttendanceReviewForm id={r.id} />
              </li>
            ))}
          </ul>
        )}
      </Card>
      {stillIn.length ? (
        <Card className="mb-6">
          <CardHeader title={`Checked in, not out yet (${stillIn.length})`} />
          <ul className="divide-y divide-line text-sm">
            {stillIn.map((r) => (
              <li key={r.id} className="flex flex-wrap justify-between gap-2 px-5 py-2">
                <span className="text-ink">{r.person?.full_name ?? "Team member"} · {formatDate(r.work_date)}</span>
                <span className="text-ink-muted">In at {formatTime(r.check_in_at)}{r.late_minutes ? `, ${minutesText(r.late_minutes)} late` : ""}</span>
                {fixer(r)}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      <Card>
        <CardHeader title="Recently reviewed" />
        {done.length === 0 ? (
          <EmptyState title="No reviews yet" />
        ) : (
          <ul className="divide-y divide-line text-sm">
            {done.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2">
                <span className="text-ink">{r.person?.full_name ?? "Team member"} · {formatDate(r.work_date)}</span>
                <span className="flex items-center gap-3">
                  <Stars value={r.behaviour_rating} />
                  <Badge tone={ATTENDANCE_TONES[r.status]}>{ATTENDANCE_LABELS[r.status]}</Badge>
                </span>
                {fixer(r)}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </AnyPortalShell>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-ink-subtle">{label}</dt>
      <dd className="mt-0.5 tabular-nums text-ink">{children}</dd>
    </div>
  );
}
