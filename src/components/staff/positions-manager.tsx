"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldHint, Input, Label } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import type { CompanyOption } from "@/components/forms/invite-form";
import { WEEK_DAYS, daysText, hhmm } from "@/lib/validation/staff";
import { endPosition, savePosition } from "@/server/actions/staff";

export type Position = {
  id: string;
  company_id: string;
  department_id: string | null;
  designation: string | null;
  is_primary: boolean;
  reports_to: string | null;
  work_start: string | null;
  work_end: string | null;
  work_days: number[];
  grace_minutes: number;
  company_name: string;
  department_name: string | null;
  senior_name: string | null;
};
export type PersonOption = { id: string; name: string };

type Draft = {
  id?: string;
  companyId: string;
  departmentId: string;
  designation: string;
  isPrimary: boolean;
  reportsTo: string;
  workStart: string;
  workEnd: string;
  workDays: number[];
  graceMinutes: number;
};

const blank = (companyId = ""): Draft => ({
  companyId,
  departmentId: "",
  designation: "",
  isPrimary: false,
  reportsTo: "",
  workStart: "",
  workEnd: "",
  workDays: [1, 2, 3, 4, 5, 6],
  graceMinutes: 15,
});

/**
 * A person's positions: one or more companies, a title for each, a senior who reviews
 * their day, and working hours. Empty hours fall back to the company's, then the system default.
 */
export function PositionsManager({
  userId,
  positions,
  companies,
  people,
  canEdit,
}: {
  userId: string;
  positions: Position[];
  companies: CompanyOption[];
  people: PersonOption[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>();
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [confirmEnd, setConfirmEnd] = useState<string>();
  const [pending, startTransition] = useTransition();
  const departments = companies.find((c) => c.id === draft?.companyId)?.departments ?? [];
  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  const save = () =>
    startTransition(async () => {
      if (!draft) return;
      setMessage(undefined);
      const r = await savePosition({ ...draft, userId });
      if (!r.ok) return setMessage({ ok: false, text: r.error });
      setDraft(undefined);
      setMessage({ ok: true, text: r.message ?? "Saved." });
      router.refresh();
    });

  const end = (id: string) =>
    startTransition(async () => {
      setMessage(undefined);
      const r = await endPosition({ id });
      setConfirmEnd(undefined);
      if (!r.ok) return setMessage({ ok: false, text: r.error });
      setMessage({ ok: true, text: r.message ?? "Ended." });
      router.refresh();
    });

  return (
    <div className="space-y-4">
      {message ? <Alert tone={message.ok ? "success" : "danger"}>{message.text}</Alert> : null}
      {positions.length === 0 ? (
        <p className="text-sm text-ink-subtle">No positions yet. Add one so this person can be given tasks and check in.</p>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {positions.map((p) => (
            <li key={p.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 text-sm">
                <p className="font-medium text-ink">
                  {p.designation || "No title"} <span className="font-normal text-ink-muted">at {p.company_name}</span>
                  {p.is_primary ? <Badge tone="brand" className="ml-2">Primary</Badge> : null}
                </p>
                <p className="mt-0.5 text-ink-muted">
                  {[
                    p.department_name,
                    p.work_start ? `${hhmm(p.work_start)} to ${hhmm(p.work_end)}, ${daysText(p.work_days)}` : "Company hours",
                    `${p.grace_minutes} min grace`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <p className="text-ink-subtle">Reports to {p.senior_name ?? "the company's admins"}</p>
              </div>
              {canEdit ? (
                <div className="flex shrink-0 gap-2">
                  {confirmEnd === p.id ? (
                    <>
                      <Button size="sm" variant="secondary" onClick={() => end(p.id)} disabled={pending}>End position</Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirmEnd(undefined)} disabled={pending}>Keep</Button>
                    </>
                  ) : (
                    <>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          setDraft({
                            id: p.id,
                            companyId: p.company_id,
                            departmentId: p.department_id ?? "",
                            designation: p.designation ?? "",
                            isPrimary: p.is_primary,
                            reportsTo: p.reports_to ?? "",
                            workStart: hhmm(p.work_start),
                            workEnd: hhmm(p.work_end),
                            workDays: p.work_days,
                            graceMinutes: p.grace_minutes,
                          })
                        }
                      >
                        <Pencil className="size-3.5" aria-hidden /> Edit
                      </Button>
                      {positions.length > 1 ? (
                        <Button size="sm" variant="ghost" onClick={() => setConfirmEnd(p.id)}>End</Button>
                      ) : null}
                    </>
                  )}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {canEdit && !draft ? (
        <Button variant="secondary" onClick={() => setDraft(blank(companies[0]?.id))} disabled={!companies.length}>
          <Plus className="size-4" aria-hidden /> Add a position
        </Button>
      ) : null}

      {draft ? (
        <form
          className="space-y-4 rounded-lg border border-line bg-canvas p-4"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <p className="text-sm font-semibold text-ink">{draft.id ? "Edit position" : "New position"}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="pos-company">Company</Label>
              <Select id="pos-company" value={draft.companyId} onChange={(e) => set({ companyId: e.target.value, departmentId: "" })} required>
                <option value="" disabled>Choose a company</option>
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </div>
            <div>
              <Label htmlFor="pos-dept">Department (optional)</Label>
              <Select id="pos-dept" value={draft.departmentId} onChange={(e) => set({ departmentId: e.target.value })} disabled={!departments.length}>
                <option value="">Whole company</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </div>
            <div>
              <Label htmlFor="pos-title">Position</Label>
              <Input id="pos-title" value={draft.designation} onChange={(e) => set({ designation: e.target.value })} placeholder="e.g. HR Officer, Developer" maxLength={120} required />
            </div>
            <div>
              <Label htmlFor="pos-senior">Reports to (reviews their day)</Label>
              <Select id="pos-senior" value={draft.reportsTo} onChange={(e) => set({ reportsTo: e.target.value })}>
                <option value="">The company&apos;s admins</option>
                {people.filter((p) => p.id !== userId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            </div>
            <div>
              <Label htmlFor="pos-start">Starts at</Label>
              <Input id="pos-start" type="time" value={draft.workStart} onChange={(e) => set({ workStart: e.target.value })} aria-describedby="pos-hours-hint" />
            </div>
            <div>
              <Label htmlFor="pos-end">Ends at</Label>
              <Input id="pos-end" type="time" value={draft.workEnd} onChange={(e) => set({ workEnd: e.target.value })} aria-describedby="pos-hours-hint" />
            </div>
          </div>
          <FieldHint id="pos-hours-hint">Leave both times empty to use the company&apos;s working hours. Times are Pakistan time.</FieldHint>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-ink">Working days</legend>
            <div className="flex flex-wrap gap-2">
              {WEEK_DAYS.map((d) => {
                const on = draft.workDays.includes(d.value);
                return (
                  <label key={d.value} className={`cursor-pointer rounded-lg border px-3 py-1.5 text-sm focus-within:ring-2 focus-within:ring-brand-100 ${on ? "border-brand-600 bg-brand-50 text-brand-700" : "border-line bg-surface text-ink-muted"}`}>
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={on}
                      onChange={() => set({ workDays: on ? draft.workDays.filter((x) => x !== d.value) : [...draft.workDays, d.value].sort() })}
                    />
                    {d.short}
                  </label>
                );
              })}
            </div>
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="pos-grace">Grace period (minutes)</Label>
              <Input id="pos-grace" type="number" min={0} max={180} value={draft.graceMinutes} onChange={(e) => set({ graceMinutes: Number(e.target.value) })} aria-describedby="pos-grace-hint" />
              <FieldHint id="pos-grace-hint">Check-ins within this time after the start are on time.</FieldHint>
            </div>
            <label className="flex items-center gap-2 self-center text-sm text-ink">
              <input type="checkbox" checked={draft.isPrimary} onChange={(e) => set({ isPrimary: e.target.checked })} className="size-4 accent-brand-600" />
              Main (primary) position
            </label>
          </div>
          <div className="flex gap-2">
            <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save position"}</Button>
            <Button type="button" variant="secondary" onClick={() => setDraft(undefined)} disabled={pending}>Cancel</Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
