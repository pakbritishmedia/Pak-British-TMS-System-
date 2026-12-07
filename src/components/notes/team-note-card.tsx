"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Building2, Check, Clock3, MessageSquareText, Pencil, Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/field";
import { Textarea } from "@/components/ui/select";
import { formatNoteDay, formatNoteTime } from "@/lib/notes-format";
import { cn, formatDateTime } from "@/lib/utils";
import type { TeamNote } from "@/lib/validation/notes";
import { addNoteRemark, adminUpdateNote, deleteNoteRemark } from "@/server/actions/notes";

/**
 * One shared note in the team feed. Super Admin (canModerate) can edit it and add
 * remarks; the note's owner sees the remarks; colleagues see the note only.
 */
export function TeamNoteCard({ note, today, me, canModerate, inGroup = false }: { note: TeamNote; today: string; me: string; canModerate: boolean; inGroup?: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [remarking, setRemarking] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const mine = note.user_id === me;
  const initials = note.author.split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase();

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    startTransition(async () => {
      setError(undefined);
      const r = await fn();
      if (!r.ok) return setError(r.error);
      after?.();
      router.refresh();
    });

  return (
    <li className={cn(inGroup ? "px-4 py-3.5 sm:px-5" : "rounded-2xl border border-line bg-surface p-4", pending && "opacity-70")}>
      <div className="flex gap-3">
        {inGroup ? null : <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700 ring-1 ring-brand-100">{initials}</span>}
        <div className="min-w-0 flex-1">
          <div className={cn("flex flex-wrap items-center gap-x-2 gap-y-1", inGroup && "hidden")}>
            <span className="text-sm font-semibold text-ink">{mine ? `${note.author} (you)` : note.author}</span>
            {note.companies.length ? (
              <span className="inline-flex items-center gap-1 text-xs text-ink-subtle">
                <Building2 className="size-3.5" aria-hidden />
                {note.companies.join(", ")}
              </span>
            ) : null}
          </div>

          {editing ? (
            <form
              className="mt-3 space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                const f = Object.fromEntries(new FormData(e.currentTarget));
                run(() => adminUpdateNote({ ...f, id: note.id, done: f.done === "on" }), () => setEditing(false));
              }}
            >
              <div>
                <Label htmlFor={`t-${note.id}-title`}>Note</Label>
                <Input id={`t-${note.id}-title`} name="title" required maxLength={200} defaultValue={note.title} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor={`t-${note.id}-date`}>Date</Label>
                  <Input id={`t-${note.id}-date`} name="noteDate" type="date" required defaultValue={note.note_date} />
                </div>
                <div>
                  <Label htmlFor={`t-${note.id}-time`}>Time (optional)</Label>
                  <Input id={`t-${note.id}-time`} name="noteTime" type="time" defaultValue={note.note_time?.slice(0, 5) ?? ""} />
                </div>
              </div>
              <div>
                <Label htmlFor={`t-${note.id}-body`}>Details (optional)</Label>
                <Textarea id={`t-${note.id}-body`} name="body" rows={3} maxLength={5000} defaultValue={note.body ?? ""} />
              </div>
              <label className="flex items-center gap-2 text-sm text-ink">
                <input type="checkbox" name="done" defaultChecked={note.done} className="size-4 accent-brand-600" />
                Done
              </label>
              <p className="text-xs text-ink-subtle">{mine ? "Saving marks the note as edited." : `${note.author.split(" ")[0]} will be notified, and the note shows that you edited it.`}</p>
              <div className="flex gap-2">
                <Button type="submit" size="sm" disabled={pending}>{pending ? "Saving…" : "Save changes"}</Button>
                <Button type="button" size="sm" variant="secondary" onClick={() => setEditing(false)}>Cancel</Button>
              </div>
            </form>
          ) : (
            <>
              <p className={cn("text-[15px] font-medium text-ink sm:text-sm", !inGroup && "mt-1", note.done && "text-ink-muted")}>{note.title}</p>
              {note.body ? <p className="mt-0.5 whitespace-pre-line text-sm text-ink-muted">{note.body}</p> : null}
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-subtle">
                <span className="inline-flex items-center gap-1">
                  <Clock3 className="size-3.5" aria-hidden />
                  {[formatNoteDay(note.note_date, today), formatNoteTime(note.note_time)].filter(Boolean).join(" · ")}
                </span>
                {note.done ? (
                  <span className="inline-flex items-center gap-0.5 font-medium text-success-600"><Check className="size-3.5" aria-hidden />Done</span>
                ) : null}
                {note.edited_at ? <Badge tone="warning">Edited by {note.edited_by_name ?? "Super Admin"}</Badge> : null}
              </div>
            </>
          )}

          {note.remarks.length ? (
            <ul className="mt-3 space-y-2" aria-label="Remarks">
              {note.remarks.map((r) => (
                <li key={r.id} className="rounded-xl border border-gold-400/40 bg-warning-50 px-3 py-2">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold text-ink">
                      <MessageSquareText className="mr-1 inline size-3.5 text-gold-500" aria-hidden />
                      Remark from {r.author}
                      <span className="ml-1 font-normal text-ink-subtle">· {formatDateTime(r.created_at)}</span>
                    </p>
                    {canModerate && r.author_id === me ? (
                      <button
                        type="button"
                        onClick={() => run(() => deleteNoteRemark(r.id))}
                        className="rounded p-0.5 text-ink-subtle hover:bg-surface hover:text-danger-600"
                        aria-label="Remove this remark"
                      >
                        <Trash2 className="size-3.5" aria-hidden />
                      </button>
                    ) : null}
                  </div>
                  <p className="mt-0.5 whitespace-pre-line text-sm text-ink">{r.body}</p>
                </li>
              ))}
            </ul>
          ) : null}

          {canModerate && remarking ? (
            <form
              className="mt-3 space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const body = String(new FormData(form).get("body") ?? "");
                run(() => addNoteRemark({ noteId: note.id, body }), () => {
                  form.reset();
                  setRemarking(false);
                });
              }}
            >
              <Label htmlFor={`r-${note.id}`}>Your remark</Label>
              <Textarea id={`r-${note.id}`} name="body" rows={2} maxLength={2000} required autoFocus placeholder="e.g. Good progress, please share the report by Friday" />
              <div className="flex gap-2">
                <Button type="submit" size="sm" disabled={pending}>{pending ? "Sending…" : "Add remark"}</Button>
                <Button type="button" size="sm" variant="secondary" onClick={() => setRemarking(false)}>Cancel</Button>
              </div>
            </form>
          ) : null}

          {canModerate && !editing && !remarking ? (
            <div className="mt-3 flex gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => setRemarking(true)}>
                <MessageSquareText className="size-4" aria-hidden /> Remark
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(true)}>
                <Pencil className="size-4" aria-hidden /> Edit
              </Button>
            </div>
          ) : null}

          {error ? <div className="mt-3"><Alert tone="danger">{error}</Alert></div> : null}
        </div>
      </div>
    </li>
  );
}
