import Link from "next/link";
import { Globe2, NotebookPen, Plus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { formatNoteDay, formatNoteTime } from "@/lib/notes-format";
import { cn, karachiToday } from "@/lib/utils";
import type { SharedNote } from "@/lib/validation/notes";

/** Dashboard card: today's notes (and anything earlier not done), plus the latest shared statuses. */
export async function NotesCard({ userId, className }: { userId: string; className?: string }) {
  const supabase = await createClient();
  const today = karachiToday();
  const [mine, upcoming, shared] = await Promise.all([
    supabase
      .from("personal_notes")
      .select("id, title, note_date, note_time, done")
      .eq("user_id", userId)
      .lte("note_date", today)
      .or(`note_date.eq.${today},done.eq.false`)
      .order("done")
      .order("note_date")
      .order("note_time", { nullsFirst: false })
      .limit(6),
    supabase.from("personal_notes").select("id", { count: "exact", head: true }).eq("user_id", userId).gt("note_date", today),
    supabase.rpc("shared_notes", { p_limit: 3 }),
  ]);
  const notes = mine.data ?? [];
  const statuses = (shared.data ?? []) as SharedNote[];
  const open = notes.filter((n) => !n.done).length;

  return (
    <Card className={cn("overflow-hidden", className)}>
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div className="flex items-center gap-3">
          <span className="flex size-9 items-center justify-center rounded-xl bg-brand-50 ring-1 ring-brand-100">
            <NotebookPen className="size-4 text-brand-600" aria-hidden />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-ink">My notes</h2>
            <p className="text-xs text-ink-subtle">
              {open ? `${open} to do today` : "Nothing left for today"}
              {upcoming.count ? ` · ${upcoming.count} scheduled` : ""}
            </p>
          </div>
        </div>
        <Link href="/notes" className="inline-flex h-9 items-center gap-1 rounded-lg bg-brand-600 px-3 text-sm font-medium text-white hover:bg-brand-700">
          <Plus className="size-4" aria-hidden /> Add
        </Link>
      </div>
      {notes.length ? (
        <ul className="divide-y divide-line">
          {notes.map((n) => (
            <li key={n.id}>
              <Link href="/notes" className="flex items-center gap-3 px-5 py-2.5 hover:bg-canvas">
                <span className={cn("size-2.5 shrink-0 rounded-full", n.done ? "bg-success-600" : n.note_date < today ? "bg-danger-600" : "bg-brand-600")} aria-hidden />
                <span className={cn("min-w-0 flex-1 truncate text-sm", n.done ? "text-ink-subtle line-through" : "text-ink")}>{n.title}</span>
                <span className={cn("shrink-0 text-xs", !n.done && n.note_date < today ? "font-medium text-danger-600" : "text-ink-subtle")}>
                  {n.note_date === today ? formatNoteTime(n.note_time) ?? "Today" : formatNoteDay(n.note_date, today)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-5 py-4 text-sm text-ink-muted">Plan your day: add what you want to get done, or record what you did.</p>
      )}
      {statuses.length ? (
        <div className="border-t border-line bg-canvas/60 px-5 py-3">
          <p className="mb-1.5 flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
            <Globe2 className="size-3.5" aria-hidden /> Shared by colleagues
          </p>
          <ul className="space-y-1">
            {statuses.map((s) => (
              <li key={s.id} className="truncate text-sm text-ink">
                <span className="font-medium">{s.author}:</span> <span className="text-ink-muted">{s.title}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
}
