import Link from "next/link";
import { ClipboardCheck } from "lucide-react";
import { AnyPortalShell, requirePortalUser } from "@/components/shell/any-portal-shell";
import { PageHeader } from "@/components/shell/portal-shell";
import { AttendancePanel } from "@/components/staff/attendance-panel";
import { Stars } from "@/components/staff/star-rating";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { loadPositions, loadSettings } from "@/lib/data/staff";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatTime, karachiToday } from "@/lib/utils";
import { ATTENDANCE_LABELS, ATTENDANCE_TONES, daysText, hhmm, minutesText, type AttendanceStatus } from "@/lib/validation/staff";

export const metadata = { title: "Attendance" };

type Day = {
  id: string;
  work_date: string;
  check_in_at: string;
  check_out_at: string | null;
  late_minutes: number;
  worked_minutes: number | null;
  status: AttendanceStatus;
  behaviour_rating: number | null;
  review_note: string | null;
  expected_start: string | null;
  expected_end: string | null;
};

export default async function AttendancePage() {
  const { ctx, role } = await requirePortalUser();
  const supabase = await createClient();
  const today = karachiToday();
  const [days, positions, settings, waiting] = await Promise.all([
    supabase
      .from("attendance_days")
      .select("id, work_date, check_in_at, check_out_at, late_minutes, worked_minutes, status, behaviour_rating, review_note, expected_start, expected_end")
      .eq("user_id", ctx.userId)
      .order("work_date", { ascending: false })
      .limit(45),
    loadPositions(supabase, ctx.userId),
    loadSettings(supabase),
    supabase.from("attendance_days").select("id", { count: "exact", head: true }).eq("status", "submitted").neq("user_id", ctx.userId),
  ]);
  if (days.error) throw new Error(days.error.message);
  const history = (days.data ?? []) as Day[];
  const todayRow = history.find((d) => d.work_date === today);
  const open = history.find((d) => !d.check_out_at);
  const state = open ? "in" : todayRow ? "out" : "none";
  const toReview = waiting.count ?? 0;

  return (
    <AnyPortalShell ctx={ctx} role={role}>
      <PageHeader
        title="Attendance"
        description={`Today is ${formatDate(today)}. Check in when you start and check out when you leave; your senior reviews each day.`}
        actions={
          toReview > 0 || role !== "employee" ? (
            <Link href="/attendance/review" className={buttonVariants({ variant: "secondary" })}>
              <ClipboardCheck className="size-4" aria-hidden /> Review team{toReview ? ` (${toReview})` : ""}
            </Link>
          ) : null
        }
      />
      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Today" />
          <div className="space-y-5 p-5">
            {positions.length === 0 ? (
              <Alert tone="warning" title="No position yet">
                Attendance is recorded against your position and working hours. Ask your admin to add your position first.
              </Alert>
            ) : (
              <>
                {open || todayRow ? (
                  <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
                    <Item label="Checked in">{formatTime((open ?? todayRow)!.check_in_at)}</Item>
                    <Item label="Checked out">{formatTime((open ?? todayRow)!.check_out_at)}</Item>
                    <Item label="Late">{(open ?? todayRow)!.late_minutes ? minutesText((open ?? todayRow)!.late_minutes) : "On time"}</Item>
                    <Item label="Status">
                      <Badge tone={ATTENDANCE_TONES[(open ?? todayRow)!.status]}>{ATTENDANCE_LABELS[(open ?? todayRow)!.status]}</Badge>
                    </Item>
                  </dl>
                ) : (
                  <p className="text-sm text-ink-muted">You have not checked in yet today.</p>
                )}
                {open && open.work_date !== today ? (
                  <Alert tone="warning" title="You did not check out last time">Check out now to close {formatDate(open.work_date)}.</Alert>
                ) : null}
                <AttendancePanel state={state} lateNoteRequired={Boolean(settings?.late_note_required)} />
                {state === "out" ? <p className="text-sm text-ink-muted">You have finished for today. See you tomorrow.</p> : null}
              </>
            )}
          </div>
        </Card>
        <Card>
          <CardHeader title="Your working hours" />
          <ul className="divide-y divide-line">
            {positions.map((p) => (
              <li key={p.id} className="px-5 py-3 text-sm">
                <p className="font-medium text-ink">{p.designation || "Position"} · {p.company_name}</p>
                <p className="text-ink-muted">
                  {p.work_start ? `${hhmm(p.work_start)} to ${hhmm(p.work_end)}, ${daysText(p.work_days)}` : "Company working hours"} · {p.grace_minutes} min grace
                </p>
                <p className="text-ink-subtle">Reviewed by {p.senior_name ?? "the company's admins"}</p>
              </li>
            ))}
            {positions.length === 0 ? <li className="px-5 py-3 text-sm text-ink-subtle">No positions yet.</li> : null}
          </ul>
        </Card>
      </div>
      <Card>
        <CardHeader title="History" description="Your last 45 days." />
        {history.length === 0 ? (
          <EmptyState title="No attendance yet">Your days appear here after you check in.</EmptyState>
        ) : (
          <>
          <ul className="divide-y divide-line sm:hidden">
            {history.map((d) => (
              <li key={d.id} className="px-4 py-3 text-sm">
                <span className="flex items-center justify-between gap-3">
                  <span className="font-medium text-ink">{formatDate(d.work_date)}</span>
                  <Badge tone={ATTENDANCE_TONES[d.status]}>{ATTENDANCE_LABELS[d.status]}</Badge>
                </span>
                <span className="mt-1 block text-ink-muted tabular-nums">
                  {formatTime(d.check_in_at)} to {formatTime(d.check_out_at)} · {minutesText(d.worked_minutes)}
                </span>
                <span className="mt-1 flex items-center gap-3 text-xs">
                  <span className={d.late_minutes ? "font-medium text-danger-600" : "text-success-600"}>{d.late_minutes ? `${minutesText(d.late_minutes)} late` : "On time"}</span>
                  <Stars value={d.behaviour_rating} />
                </span>
                {d.review_note ? <span className="mt-1 block text-xs text-ink-subtle">“{d.review_note}”</span> : null}
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line text-xs uppercase tracking-wide text-ink-subtle">
                <tr>
                  <th className="px-5 py-2 font-medium">Date</th>
                  <th className="px-3 py-2 font-medium">In</th>
                  <th className="px-3 py-2 font-medium">Out</th>
                  <th className="px-3 py-2 font-medium">Worked</th>
                  <th className="px-3 py-2 font-medium">Late</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 font-medium">Behaviour</th>
                  <th className="px-5 py-2 font-medium">Senior&apos;s note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {history.map((d) => (
                  <tr key={d.id}>
                    <td className="whitespace-nowrap px-5 py-2 text-ink">{formatDate(d.work_date)}</td>
                    <td className="px-3 py-2 tabular-nums">{formatTime(d.check_in_at)}</td>
                    <td className="px-3 py-2 tabular-nums">{formatTime(d.check_out_at)}</td>
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums">{minutesText(d.worked_minutes)}</td>
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums">{d.late_minutes ? minutesText(d.late_minutes) : "On time"}</td>
                    <td className="px-3 py-2"><Badge tone={ATTENDANCE_TONES[d.status]}>{ATTENDANCE_LABELS[d.status]}</Badge></td>
                    <td className="px-3 py-2"><Stars value={d.behaviour_rating} /></td>
                    <td className="px-5 py-2 text-ink-muted">{d.review_note ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </Card>
    </AnyPortalShell>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-ink-subtle">{label}</dt>
      <dd className="mt-1 font-medium text-ink">{children}</dd>
    </div>
  );
}
