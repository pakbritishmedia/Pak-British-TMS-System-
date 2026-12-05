"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Clock3, Globe2, Pencil, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Note } from "@/lib/validation/notes";
import { deleteNote, setNoteDone, setNoteShared } from "@/server/actions/notes";
import { NoteForm } from "./note-form";
import { formatNoteDay, formatNoteTime } from "@/lib/notes-format";

/** One note: tick it off, edit, share as a status, or delete. */
export function NoteItem({ note, today, showDate = true }: { note: Note; today: string; showDate?: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const overdue = !note.done && note.note_date < today;

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    startTransition(async () => {
      setError(undefined);
      const r = await fn();
      if (!r.ok) return setError(r.error);
      router.refresh();
    });

  if (editing) {
    return (
      <li className="rounded-xl border border-brand-100 bg-surface p-4">
        <NoteForm today={today} note={note} onDone={() => setEditing(false)} />
      </li>
    );
  }

  return (
    <li className={cn("group flex gap-3 rounded-xl border border-line bg-surface p-3 sm:p-4", pending && "opacity-60")}>
      <button
        type="button"
        onClick={() => run(() => setNoteDone(note.id, !note.done))}
        aria-pressed={note.done}
        aria-label={note.done ? `Mark "${note.title}" as not done` : `Mark "${note.title}" as done`}
        className={cn(
          "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors",
          note.done ? "border-success-600 bg-success-600 text-white" : "border-line hover:border-brand-600",
        )}
      >
        {note.done ? <Check className="size-3.5" strokeWidth={3} aria-hidden /> : null}
      </button>
      <div className="min-w-0 flex-1">
        <p className={cn("text-[15px] font-medium text-ink sm:text-sm", note.done && "text-ink-subtle line-through")}>{note.title}</p>
        {note.body ? <p className="mt-0.5 whitespace-pre-line text-sm text-ink-muted">{note.body}</p> : null}
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-subtle">
          {showDate || note.note_time ? (
            <span className={cn("inline-flex items-center gap-1", overdue && "font-medium text-danger-600")}>
              <Clock3 className="size-3.5" aria-hidden />
              {[showDate ? formatNoteDay(note.note_date, today) : null, formatNoteTime(note.note_time)].filter(Boolean).join(" · ")}
              {overdue ? " · not done" : ""}
            </span>
          ) : null}
          {note.is_shared ? (
            <span className="inline-flex items-center gap-1 font-medium text-brand-700">
              <Globe2 className="size-3.5" aria-hidden />
              Shared as status
            </span>
          ) : null}
        </div>
        {error ? <p role="alert" className="mt-1 text-xs text-danger-600">{error}</p> : null}
        <div className="mt-2 flex flex-wrap gap-1">
          {confirmDelete ? (
            <>
              <span className="self-center pr-1 text-xs text-ink-muted">Delete this note?</span>
              <button type="button" onClick={() => run(() => deleteNote(note.id))} className="rounded-md bg-danger-600 px-2.5 py-1.5 text-xs font-medium text-white hover:opacity-90">Delete</button>
              <button type="button" onClick={() => setConfirmDelete(false)} className="rounded-md px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:bg-canvas">Keep</button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => setEditing(true)} className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-ink-muted hover:bg-canvas hover:text-ink">
                <Pencil className="size-3.5" aria-hidden /> Edit
              </button>
              <button type="button" onClick={() => run(() => setNoteShared(note.id, !note.is_shared))} className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-ink-muted hover:bg-canvas hover:text-ink">
                <Globe2 className="size-3.5" aria-hidden /> {note.is_shared ? "Make private" : "Share as status"}
              </button>
              <button type="button" onClick={() => setConfirmDelete(true)} className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-ink-muted hover:bg-danger-50 hover:text-danger-600">
                <Trash2 className="size-3.5" aria-hidden /> Delete
              </button>
            </>
          )}
        </div>
      </div>
    </li>
  );
}
