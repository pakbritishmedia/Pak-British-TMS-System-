"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Globe2, Lock } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldHint, Input, Label } from "@/components/ui/field";
import { Textarea } from "@/components/ui/select";
import type { Note } from "@/lib/validation/notes";
import { saveNote } from "@/server/actions/notes";

/** Add a note for any day (past to record, future to plan), or edit one. */
export function NoteForm({ today, note, onDone }: { today: string; note?: Note; onDone?: () => void }) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [shared, setShared] = useState(note?.is_shared ?? false);
  const [pending, startTransition] = useTransition();
  const p = note ? `n-${note.id}` : "n-new";

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = Object.fromEntries(new FormData(form));
        startTransition(async () => {
          setError(undefined);
          const r = await saveNote({ ...f, id: note?.id ?? "", isShared: shared });
          if (!r.ok) return setError(r.error);
          if (!note) {
            form.reset();
            setShared(false);
          }
          router.refresh();
          onDone?.();
        });
      }}
    >
      <div>
        <Label htmlFor={`${p}-title`}>Note</Label>
        <Input id={`${p}-title`} name="title" required maxLength={200} defaultValue={note?.title} placeholder="e.g. Call the printing supplier" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor={`${p}-date`}>Date</Label>
          <Input id={`${p}-date`} name="noteDate" type="date" required defaultValue={note?.note_date ?? today} />
        </div>
        <div>
          <Label htmlFor={`${p}-time`}>Time (optional)</Label>
          <Input id={`${p}-time`} name="noteTime" type="time" defaultValue={note?.note_time?.slice(0, 5) ?? ""} />
        </div>
      </div>
      <FieldHint id={`${p}-date-hint`}>Pick an earlier date to record something done, or a later date to plan ahead.</FieldHint>
      <div>
        <Label htmlFor={`${p}-body`}>Details (optional)</Label>
        <Textarea id={`${p}-body`} name="body" rows={3} maxLength={5000} defaultValue={note?.body ?? ""} placeholder="Anything to remember" />
      </div>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-ink">Who can see it</legend>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={!shared}
            onClick={() => setShared(false)}
            className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-sm ${!shared ? "border-brand-600 bg-brand-50 text-ink ring-1 ring-brand-600" : "border-line bg-surface text-ink-muted hover:bg-canvas"}`}
          >
            <Lock className="size-4 shrink-0" aria-hidden />
            <span><span className="block font-medium">Only me</span><span className="block text-xs text-ink-subtle">Private</span></span>
          </button>
          <button
            type="button"
            aria-pressed={shared}
            onClick={() => setShared(true)}
            className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-sm ${shared ? "border-brand-600 bg-brand-50 text-ink ring-1 ring-brand-600" : "border-line bg-surface text-ink-muted hover:bg-canvas"}`}
          >
            <Globe2 className="size-4 shrink-0" aria-hidden />
            <span><span className="block font-medium">Share as status</span><span className="block text-xs text-ink-subtle">My colleagues</span></span>
          </button>
        </div>
      </fieldset>
      {error ? <Alert tone="danger" title="Could not save the note">{error}</Alert> : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending} className="flex-1 sm:flex-none">{pending ? "Saving…" : note ? "Save changes" : "Add note"}</Button>
        {onDone && note ? <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button> : null}
      </div>
    </form>
  );
}
