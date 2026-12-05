"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Paperclip } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError, Label } from "@/components/ui/field";
import { Textarea } from "@/components/ui/select";
import { createClient } from "@/lib/supabase/client";
import { MAX_TASK_FILE_BYTES, type TaskStatus } from "@/lib/validation/tasks";
import { addTaskComment, changeTaskStatus, recordTaskAttachment, setTaskArchived } from "@/server/actions/tasks";

type Move = { to: TaskStatus; label: string; variant?: "primary" | "secondary"; needsNote?: string };

/** The moves the database allows for this person, mirrored here only to choose which buttons to show. */
function movesFor(status: TaskStatus, manage: boolean, assignee: boolean): Move[] {
  const moves: Move[] = [];
  if (assignee) {
    if (["todo", "changes_requested", "blocked"].includes(status)) moves.push({ to: "in_progress", label: status === "blocked" ? "Unblock and resume" : "Start work" });
    if (status === "in_progress" || status === "todo") moves.push({ to: "submitted", label: "Submit for review" });
    if (status === "in_progress") moves.push({ to: "blocked", label: "Mark blocked", variant: "secondary", needsNote: "What is blocking the task?" });
  }
  if (manage) {
    if (status === "submitted") {
      moves.push({ to: "completed", label: "Approve and complete" });
      moves.push({ to: "changes_requested", label: "Request changes", variant: "secondary", needsNote: "What needs to change?" });
    }
    if (["completed", "cancelled"].includes(status)) moves.push({ to: "todo", label: "Reopen", variant: "secondary" });
    else {
      if (status !== "submitted") moves.push({ to: "completed", label: "Mark completed", variant: "secondary" });
      moves.push({ to: "cancelled", label: "Cancel task", variant: "secondary" });
    }
  }
  const seen = new Set<string>();
  return moves.filter((m) => (seen.has(m.to) ? false : (seen.add(m.to), true)));
}

export function StatusActions({ taskId, status, manage, assignee }: { taskId: string; status: TaskStatus; manage: boolean; assignee: boolean }) {
  const router = useRouter();
  const [noteFor, setNoteFor] = useState<Move>();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const moves = movesFor(status, manage, assignee);
  if (!moves.length) return null;

  const run = (m: Move, n?: string) =>
    startTransition(async () => {
      setError(undefined);
      const r = await changeTaskStatus({ taskId, status: m.to, note: n });
      if (!r.ok) return setError(r.error);
      setNoteFor(undefined);
      setNote("");
      router.refresh();
    });

  return (
    <div className="space-y-3">
      {error ? <Alert tone="danger" title="Could not update the task">{error}</Alert> : null}
      {noteFor ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (note.trim().length < 2) return setError(noteFor.needsNote);
            run(noteFor, note);
          }}
        >
          <Label htmlFor="status-note">{noteFor.needsNote}</Label>
          <Textarea id="status-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} autoFocus />
          <div className="flex gap-2">
            <Button type="submit" disabled={pending}>{noteFor.label}</Button>
            <Button type="button" variant="secondary" onClick={() => setNoteFor(undefined)} disabled={pending}>Back</Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          {moves.map((m) => (
            <Button key={m.to} variant={m.variant ?? "primary"} disabled={pending} onClick={() => (m.needsNote ? setNoteFor(m) : run(m))}>
              {m.label}
            </Button>
          ))}
          {pending ? <Loader2 className="size-4 animate-spin self-center text-ink-subtle" aria-label="Saving" /> : null}
        </div>
      )}
    </div>
  );
}

export function CommentForm({ taskId }: { taskId: string }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          setError(undefined);
          const r = await addTaskComment({ taskId, body });
          if (!r.ok) return setError(r.error);
          setBody("");
          router.refresh();
        });
      }}
    >
      <Label htmlFor="comment">Add a comment</Label>
      <Textarea id="comment" rows={3} value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} aria-invalid={Boolean(error)} aria-describedby={error ? "comment-error" : undefined} />
      <FieldError id="comment-error" message={error} />
      <Button type="submit" disabled={pending || !body.trim()}>Post comment</Button>
    </form>
  );
}

export function AttachmentUpload({ taskId }: { taskId: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const upload = async (file: File) => {
    setError(undefined);
    if (file.size > MAX_TASK_FILE_BYTES) return setError("Files must be 10 MB or smaller.");
    setBusy(true);
    try {
      const safe = file.name.replace(/[^\w.\- ]+/g, "_").slice(-120);
      const path = `${taskId}/${crypto.randomUUID()}-${safe}`;
      const { error: upErr } = await createClient().storage.from("task-attachments").upload(path, file, { contentType: file.type || "application/octet-stream" });
      if (upErr) return setError(`Upload failed: ${upErr.message}`);
      const r = await recordTaskAttachment({ taskId, path, fileName: file.name, mimeType: file.type, size: file.size });
      if (!r.ok) return setError(r.error);
      router.refresh();
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div>
      <label htmlFor="task-file" className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm font-medium text-ink hover:bg-canvas focus-within:ring-2 focus-within:ring-brand-100">
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Paperclip className="size-4" aria-hidden />}
        {busy ? "Uploading…" : "Attach a file"}
        <input ref={input} id="task-file" type="file" className="sr-only" disabled={busy} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      </label>
      <p className="mt-1 text-xs text-ink-subtle">Up to 10 MB.</p>
      <FieldError id="task-file-error" message={error} />
    </div>
  );
}

export function ArchiveButton({ taskId, archived }: { taskId: string; archived: boolean }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const run = () =>
    startTransition(async () => {
      const r = await setTaskArchived({ taskId, archived: !archived });
      if (!r.ok) return setError(r.error);
      setConfirming(false);
      router.refresh();
    });
  if (archived) return <Button variant="secondary" onClick={run} disabled={pending}>Restore task</Button>;
  return (
    <div className="space-y-2">
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-ink-muted">Archived tasks become read-only.</span>
          <Button variant="secondary" onClick={run} disabled={pending}>Archive</Button>
          <Button variant="secondary" onClick={() => setConfirming(false)} disabled={pending}>Keep</Button>
        </div>
      ) : (
        <Button variant="secondary" onClick={() => setConfirming(true)}>Archive task</Button>
      )}
      <FieldError id="archive-error" message={error} />
    </div>
  );
}
