"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { deleteAttendance, deleteTaskForever, editAttendance, factoryReset, resetPerson } from "@/server/actions/reset";

type Result = { ok: boolean; text: string } | undefined;

/** A destructive action that only unlocks once the exact phrase is typed. */
function TypedConfirm({
  id,
  phrase,
  label,
  button,
  run,
  caseInsensitive,
}: {
  id: string;
  phrase: string;
  label: React.ReactNode;
  button: string;
  run: (typed: string) => Promise<{ ok: true; message?: string } | { ok: false; error: string }>;
  caseInsensitive?: boolean;
}) {
  const [typed, setTyped] = useState("");
  const [result, setResult] = useState<Result>();
  const [pending, startTransition] = useTransition();
  const norm = (s: string) => (caseInsensitive ? s.trim().toLowerCase() : s.trim());
  const ready = norm(typed) === norm(phrase);
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        startTransition(async () => {
          setResult(undefined);
          const r = await run(typed.trim());
          setResult(r.ok ? { ok: true, text: r.message ?? "Done." } : { ok: false, text: r.error });
          if (r.ok) setTyped("");
        });
      }}
    >
      {result ? <Alert tone={result.ok ? "success" : "danger"}>{result.text}</Alert> : null}
      <div className="max-w-sm">
        <Label htmlFor={id}>{label}</Label>
        <Input id={id} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} />
      </div>
      <Button type="submit" variant="danger" disabled={!ready || pending}>
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <AlertTriangle className="size-4" aria-hidden />}
        {button}
      </Button>
    </form>
  );
}

/** Settings: factory reset of the whole system. */
export function FactoryResetCard() {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="flex items-center gap-2 text-sm font-semibold text-danger-600">
          <AlertTriangle className="size-4" aria-hidden /> Reset everything
        </h2>
        <p className="mt-1 text-sm text-ink-muted">
          Deletes every company and department, every account that is not a Super Admin, and all tasks, attendance, tickets, notes,
          notifications and uploaded files. Settings go back to their defaults. Super Admin accounts and the audit log are kept.
        </p>
        <p className="mt-1 text-sm font-medium text-ink">This cannot be undone.</p>
      </div>
      <TypedConfirm
        id="factory-reset-confirm"
        phrase="RESET EVERYTHING"
        label={<>Type <span className="font-mono">RESET EVERYTHING</span> to confirm</>}
        button="Reset everything"
        run={(confirm) => factoryReset({ confirm })}
      />
    </div>
  );
}

/** Person page: reset one person's login and work data. */
export function ResetPersonCard({ userId, name, email }: { userId: string; name: string; email: string }) {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="flex items-center gap-2 text-sm font-semibold text-danger-600">
          <RotateCcw className="size-4" aria-hidden /> Reset this profile
        </h2>
        <p className="mt-1 text-sm text-ink-muted">
          Signs {name} out on every device, removes their app PIN and phone notifications, and emails them a link to choose a new
          password (the old one stops working). It also deletes the tasks they created, their attendance, notes and tickets, and
          takes them off tasks others gave them. Their account, role and positions stay.
        </p>
        <p className="mt-1 text-sm font-medium text-ink">This cannot be undone.</p>
      </div>
      <TypedConfirm
        id="reset-person-confirm"
        phrase={email}
        caseInsensitive
        label={<>Type their email, <span className="font-mono">{email}</span>, to confirm</>}
        button="Reset profile"
        run={(confirm) => resetPerson({ userId, confirm })}
      />
    </div>
  );
}

/** Task page: delete a task for good (two clicks). */
export function DeleteTaskButton({ taskId, backHref }: { taskId: string; backHref: string }) {
  const router = useRouter();
  const [armed, setArmed] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {error ? <span role="alert" className="text-sm text-danger-600">{error}</span> : null}
      {armed ? (
        <>
          <Button
            variant="danger"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const r = await deleteTaskForever({ taskId });
                if (r.ok) router.replace(backHref);
                else setError(r.error);
              })
            }
          >
            {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Trash2 className="size-4" aria-hidden />}
            Delete for good
          </Button>
          <Button variant="ghost" onClick={() => setArmed(false)} disabled={pending}>Keep task</Button>
        </>
      ) : (
        <Button variant="secondary" onClick={() => setArmed(true)}>
          <Trash2 className="size-4" aria-hidden /> Delete
        </Button>
      )}
    </span>
  );
}

const pkTime = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Karachi" }).format(new Date(iso)) : "";

/** Pakistan has no daylight saving, so local times are always UTC+05:00. */
function toIso(date: string, time: string, after?: string) {
  const d = new Date(`${date}T${time}:00+05:00`);
  if (after && d <= new Date(after)) d.setUTCDate(d.getUTCDate() + 1); // checked out after midnight
  return d.toISOString();
}

/** Review page: Super Admin correction of one attendance day. */
export function AttendanceFixer({
  id,
  workDate,
  checkIn,
  checkOut,
  status,
}: {
  id: string;
  workDate: string;
  checkIn: string;
  checkOut: string | null;
  status: "open" | "submitted" | "approved" | "flagged";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [inT, setIn] = useState(pkTime(checkIn));
  const [outT, setOut] = useState(pkTime(checkOut));
  const [st, setSt] = useState(status);
  const [note, setNote] = useState("");
  const [armDelete, setArmDelete] = useState(false);
  const [result, setResult] = useState<Result>();
  const [pending, startTransition] = useTransition();

  if (!open) {
    return (
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        <Pencil className="size-4" aria-hidden /> Fix
      </Button>
    );
  }
  const save = () =>
    startTransition(async () => {
      setResult(undefined);
      const inIso = toIso(workDate, inT);
      const r = await editAttendance({ id, checkIn: inIso, checkOut: outT ? toIso(workDate, outT, inIso) : null, status: outT ? st : "open", note: note || undefined });
      setResult(r.ok ? { ok: true, text: r.message ?? "Saved." } : { ok: false, text: r.error });
      if (r.ok) router.refresh();
    });
  const remove = () =>
    startTransition(async () => {
      const r = await deleteAttendance({ id });
      if (r.ok) router.refresh();
      else setResult({ ok: false, text: r.error });
    });

  return (
    <div className="mt-3 w-full space-y-3 rounded-lg border border-line bg-canvas p-4 text-sm">
      {result ? <Alert tone={result.ok ? "success" : "danger"}>{result.text}</Alert> : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <Label htmlFor={`in-${id}`}>Checked in</Label>
          <Input id={`in-${id}`} type="time" value={inT} onChange={(e) => setIn(e.target.value)} required />
        </div>
        <div>
          <Label htmlFor={`out-${id}`}>Checked out</Label>
          <Input id={`out-${id}`} type="time" value={outT} onChange={(e) => setOut(e.target.value)} />
        </div>
        <div>
          <Label htmlFor={`st-${id}`}>Status</Label>
          <Select id={`st-${id}`} value={outT ? st : "open"} disabled={!outT} onChange={(e) => setSt(e.target.value as typeof st)}>
            <option value="open">Open</option>
            <option value="submitted">Waiting for review</option>
            <option value="approved">Approved</option>
            <option value="flagged">Flagged</option>
          </Select>
        </div>
      </div>
      <div>
        <Label htmlFor={`note-${id}`}>Note (optional)</Label>
        <Input id={`note-${id}`} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder="Why it was changed" />
      </div>
      <p className="text-xs text-ink-subtle">Times are Pakistan time. Leave check-out empty if they are still in.</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={save} disabled={pending || !inT}>
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null} Save
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>Close</Button>
        {armDelete ? (
          <Button size="sm" variant="danger" onClick={remove} disabled={pending}>
            <Trash2 className="size-4" aria-hidden /> Delete this day for good
          </Button>
        ) : (
          <Button size="sm" variant="secondary" onClick={() => setArmDelete(true)} disabled={pending}>
            <Trash2 className="size-4" aria-hidden /> Delete day
          </Button>
        )}
      </div>
    </div>
  );
}
