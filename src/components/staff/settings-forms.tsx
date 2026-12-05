"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldHint, Input, Label } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import type { AppSettings } from "@/lib/data/staff";
import { WEEK_DAYS, hhmm } from "@/lib/validation/staff";
import { syncSheetNow, updateAppSettings, updateCompanySettings } from "@/server/actions/staff";

function DayPicker({ value, onChange, id }: { value: number[]; onChange: (v: number[]) => void; id: string }) {
  return (
    <fieldset>
      <legend id={id} className="mb-1.5 text-sm font-medium text-ink">Working days</legend>
      <div className="flex flex-wrap gap-2">
        {WEEK_DAYS.map((d) => {
          const on = value.includes(d.value);
          return (
            <label key={d.value} className={`cursor-pointer rounded-lg border px-3 py-1.5 text-sm focus-within:ring-2 focus-within:ring-brand-100 ${on ? "border-brand-600 bg-brand-50 text-brand-700" : "border-line bg-surface text-ink-muted"}`}>
              <input type="checkbox" className="sr-only" checked={on} onChange={() => onChange(on ? value.filter((x) => x !== d.value) : [...value, d.value].sort())} />
              {d.short}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function Toggle({ id, label, hint, checked, onChange }: { id: string; label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-6 py-3">
      <div>
        <label htmlFor={id} className="text-sm font-medium text-ink">{label}</label>
        <p id={`${id}-hint`} className="text-sm text-ink-subtle">{hint}</p>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={`${id}-hint`}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-brand-100 ${checked ? "bg-brand-600" : "bg-zinc-300"}`}
      >
        <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-5" : "translate-x-0.5"}`} />
      </button>
    </div>
  );
}

/** Super Admin: system-wide rules. */
export function SystemSettingsForm({ initial, googleReady }: { initial: AppSettings; googleReady: boolean }) {
  const router = useRouter();
  const [v, setV] = useState({
    defaultWorkStart: hhmm(initial.default_work_start),
    defaultWorkEnd: hhmm(initial.default_work_end),
    defaultWorkDays: initial.default_work_days,
    defaultGraceMinutes: initial.default_grace_minutes,
    attendanceReviewRequired: initial.attendance_review_required,
    lateNoteRequired: initial.late_note_required,
    taskRatingRequired: initial.task_rating_required,
    adminCanInviteEmployees: initial.admin_can_invite_employees,
    adminCanEditEmployees: initial.admin_can_edit_employees,
    adminCanSuspendEmployees: initial.admin_can_suspend_employees,
    adminCanRateTasks: initial.admin_can_rate_tasks,
    employeesSeePerformance: initial.employees_see_performance,
    googleSheetId: initial.google_sheet_id ?? "",
    googleSyncEnabled: initial.google_sync_enabled,
  });
  const set = (patch: Partial<typeof v>) => setV((s) => ({ ...s, ...patch }));
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [syncMessage, setSyncMessage] = useState<{ ok: boolean; text: string }>();
  const [pending, startTransition] = useTransition();
  const [syncing, startSync] = useTransition();

  return (
    <form
      className="space-y-8"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          setMessage(undefined);
          const r = await updateAppSettings(v);
          setMessage(r.ok ? { ok: true, text: r.message ?? "Saved." } : { ok: false, text: r.error });
          if (r.ok) router.refresh();
        });
      }}
    >
      <section>
        <h2 className="text-base font-semibold text-ink">Default working hours</h2>
        <p className="mb-4 text-sm text-ink-muted">Used when neither the position nor its company has its own hours. Pakistan time.</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <Label htmlFor="s-start">Starts at</Label>
            <Input id="s-start" type="time" value={v.defaultWorkStart} onChange={(e) => set({ defaultWorkStart: e.target.value })} required />
          </div>
          <div>
            <Label htmlFor="s-end">Ends at</Label>
            <Input id="s-end" type="time" value={v.defaultWorkEnd} onChange={(e) => set({ defaultWorkEnd: e.target.value })} required />
          </div>
          <div>
            <Label htmlFor="s-grace">Grace period (minutes)</Label>
            <Input id="s-grace" type="number" min={0} max={180} value={v.defaultGraceMinutes} onChange={(e) => set({ defaultGraceMinutes: Number(e.target.value) })} />
          </div>
        </div>
        <div className="mt-4"><DayPicker id="s-days" value={v.defaultWorkDays} onChange={(d) => set({ defaultWorkDays: d })} /></div>
      </section>

      <section>
        <h2 className="text-base font-semibold text-ink">Attendance and tasks</h2>
        <div className="divide-y divide-line">
          <Toggle id="s-review" label="Seniors review every day" hint="When off, a day is approved automatically at check-out." checked={v.attendanceReviewRequired} onChange={(x) => set({ attendanceReviewRequired: x })} />
          <Toggle id="s-late" label="Late check-ins need a reason" hint="People checking in after the grace period must write a short note." checked={v.lateNoteRequired} onChange={(x) => set({ lateNoteRequired: x })} />
          <Toggle id="s-rating" label="Rating required to approve a task" hint="Approving a submitted task asks for 1 to 5 stars." checked={v.taskRatingRequired} onChange={(x) => set({ taskRatingRequired: x })} />
          <Toggle id="s-perf" label="Employees see their own performance" hint="Shows the performance page and charts to employees." checked={v.employeesSeePerformance} onChange={(x) => set({ employeesSeePerformance: x })} />
        </div>
      </section>

      <section>
        <h2 className="text-base font-semibold text-ink">What Admins may do</h2>
        <p className="mb-2 text-sm text-ink-muted">Admins always manage tasks, positions and attendance in their own companies. Only a Super Admin assigns tasks to Admins.</p>
        <div className="divide-y divide-line">
          <Toggle id="s-a-invite" label="Add employees" hint="Admins can create employee accounts in their companies." checked={v.adminCanInviteEmployees} onChange={(x) => set({ adminCanInviteEmployees: x })} />
          <Toggle id="s-a-edit" label="Edit employee details" hint="Name, email, username, employee ID and phone of their employees." checked={v.adminCanEditEmployees} onChange={(x) => set({ adminCanEditEmployees: x })} />
          <Toggle id="s-a-suspend" label="Suspend or reactivate employees" hint="Admins can block and unblock sign-in for their employees." checked={v.adminCanSuspendEmployees} onChange={(x) => set({ adminCanSuspendEmployees: x })} />
          <Toggle id="s-a-rate" label="Rate tasks" hint="When off, only the Super Admin rates finished work." checked={v.adminCanRateTasks} onChange={(x) => set({ adminCanRateTasks: x })} />
        </div>
      </section>

      <section>
        <h2 className="text-base font-semibold text-ink">Google Sheet</h2>
        <p className="mb-2 text-sm text-ink-muted">Attendance of the last 120 days is copied to an &quot;Attendance&quot; tab after each check-in, check-out and review. No CNIC or documents are sent.</p>
        {!googleReady ? (
          <Alert tone="warning" title="Google credentials are not set">
            Add GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY in Vercel, then share the sheet with that email as an editor.
          </Alert>
        ) : null}
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="s-sheet">Sheet ID</Label>
            <Input id="s-sheet" value={v.googleSheetId} onChange={(e) => set({ googleSheetId: e.target.value.trim() })} placeholder="The long ID in the sheet's link" aria-describedby="s-sheet-hint" />
            <FieldHint id="s-sheet-hint">From docs.google.com/spreadsheets/d/<strong>this-part</strong>/edit</FieldHint>
          </div>
        </div>
        <Toggle id="s-sync" label="Keep the sheet updated" hint="Turn on after the sheet ID is saved and shared." checked={v.googleSyncEnabled} onChange={(x) => set({ googleSyncEnabled: x })} />
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="secondary"
            disabled={syncing || !googleReady}
            onClick={() =>
              startSync(async () => {
                setSyncMessage(undefined);
                const r = await syncSheetNow();
                setSyncMessage(r.ok ? { ok: true, text: r.message ?? "Done." } : { ok: false, text: r.error });
              })
            }
          >
            <RefreshCw className={`size-4 ${syncing ? "animate-spin" : ""}`} aria-hidden /> Sync now
          </Button>
          <span className="text-xs text-ink-subtle">Save first, then sync to test the connection.</span>
        </div>
        {syncMessage ? <div className="mt-3"><Alert tone={syncMessage.ok ? "success" : "danger"}>{syncMessage.text}</Alert></div> : null}
      </section>

      {message ? <Alert tone={message.ok ? "success" : "danger"}>{message.text}</Alert> : null}
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save settings"}</Button>
    </form>
  );
}

export type CompanySettings = {
  id: string;
  name: string;
  work_start: string | null;
  work_end: string | null;
  work_days: number[] | null;
  grace_minutes: number | null;
  default_reviewer: string | null;
};

/** Admin or Super Admin: one company's working hours and default reviewer. */
export function CompanySettingsForm({ company, people, fallback }: { company: CompanySettings; people: { id: string; name: string }[]; fallback: string }) {
  const router = useRouter();
  const [v, setV] = useState({
    workStart: hhmm(company.work_start),
    workEnd: hhmm(company.work_end),
    workDays: company.work_days ?? [],
    graceMinutes: company.grace_minutes == null ? "" : String(company.grace_minutes),
    defaultReviewer: company.default_reviewer ?? "",
  });
  const set = (patch: Partial<typeof v>) => setV((s) => ({ ...s, ...patch }));
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [pending, startTransition] = useTransition();
  const p = `c-${company.id.slice(0, 8)}`;
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          setMessage(undefined);
          const r = await updateCompanySettings({ companyId: company.id, ...v });
          setMessage(r.ok ? { ok: true, text: r.message ?? "Saved." } : { ok: false, text: r.error });
          if (r.ok) router.refresh();
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <Label htmlFor={`${p}-start`}>Starts at</Label>
          <Input id={`${p}-start`} type="time" value={v.workStart} onChange={(e) => set({ workStart: e.target.value })} />
        </div>
        <div>
          <Label htmlFor={`${p}-end`}>Ends at</Label>
          <Input id={`${p}-end`} type="time" value={v.workEnd} onChange={(e) => set({ workEnd: e.target.value })} />
        </div>
        <div>
          <Label htmlFor={`${p}-grace`}>Grace (minutes)</Label>
          <Input id={`${p}-grace`} type="number" min={0} max={180} value={v.graceMinutes} placeholder="Default" onChange={(e) => set({ graceMinutes: e.target.value })} />
        </div>
      </div>
      <FieldHint id={`${p}-hint`}>Leave empty to use the system default ({fallback}).</FieldHint>
      <DayPicker id={`${p}-days`} value={v.workDays} onChange={(d) => set({ workDays: d })} />
      <div className="max-w-md">
        <Label htmlFor={`${p}-reviewer`}>Default attendance reviewer</Label>
        <Select id={`${p}-reviewer`} value={v.defaultReviewer} onChange={(e) => set({ defaultReviewer: e.target.value })} aria-describedby={`${p}-reviewer-hint`}>
          <option value="">The company&apos;s Admins</option>
          {people.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </Select>
        <FieldHint id={`${p}-reviewer-hint`}>Reviews days of people who have no senior set on their position.</FieldHint>
      </div>
      {message ? <Alert tone={message.ok ? "success" : "danger"}>{message.text}</Alert> : null}
      <Button type="submit" variant="secondary" disabled={pending}>{pending ? "Saving…" : "Save company settings"}</Button>
    </form>
  );
}
