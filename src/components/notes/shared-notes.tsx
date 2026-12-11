import { Check } from "lucide-react";
import { EmptyState } from "@/components/ui/card";
import type { SharedNote } from "@/lib/validation/notes";
import { cn } from "@/lib/utils";
import { formatNoteDay, formatNoteTime } from "@/lib/notes-format";

/** Read-only list of colleagues' notes, shown as statuses. */
export function SharedNoteList({ notes, today, compact }: { notes: SharedNote[]; today: string; compact?: boolean }) {
  if (!notes.length) return <EmptyState title="No colleague notes yet">When a colleague adds a note, it appears here.</EmptyState>;
  return (
    <ul className="divide-y divide-line">
      {notes.map((n) => {
        const initials = n.author.split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase();
        return (
          <li key={n.id} className={cn("flex gap-3 px-5", compact ? "py-3" : "py-4")}>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700 ring-1 ring-brand-100">{initials}</span>
            <div className="min-w-0 flex-1">
              <p className="text-sm text-ink">
                <span className="font-semibold">{n.author}</span>
                {n.done ? (
                  <span className="ml-2 inline-flex items-center gap-0.5 text-xs font-medium text-success-600"><Check className="size-3.5" aria-hidden />Done</span>
                ) : null}
              </p>
              <p className="text-sm text-ink">{n.title}</p>
              {!compact && n.body ? <p className="mt-0.5 whitespace-pre-line text-sm text-ink-muted">{n.body}</p> : null}
              <p className="mt-1 text-xs text-ink-subtle">{[formatNoteDay(n.note_date, today), formatNoteTime(n.note_time)].filter(Boolean).join(" · ")}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
