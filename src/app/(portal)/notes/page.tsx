import Link from "next/link";
import { Globe2 } from "lucide-react";
import { AnyPortalShell, requirePortalUser } from "@/components/shell/any-portal-shell";
import { PageHeader } from "@/components/shell/portal-shell";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { NoteForm } from "@/components/notes/note-form";
import { NoteItem } from "@/components/notes/note-item";
import { SharedNoteList } from "@/components/notes/shared-notes";
import { createClient } from "@/lib/supabase/server";
import { cn, karachiToday } from "@/lib/utils";
import type { Note, SharedNote } from "@/lib/validation/notes";

export const metadata = { title: "Notes" };

const VIEWS = [
  { key: "today", label: "Today" },
  { key: "upcoming", label: "Upcoming" },
  { key: "previous", label: "Previous" },
] as const;
type View = (typeof VIEWS)[number]["key"];

const COLUMNS = "id, title, body, note_date, note_time, done, is_shared, updated_at";

export default async function NotesPage({ searchParams }: PageProps<"/notes">) {
  const { ctx, role } = await requirePortalUser();
  const sp = await searchParams;
  const view: View = VIEWS.find((v) => v.key === sp.view)?.key ?? "today";
  const today = karachiToday();
  const supabase = await createClient();

  const base = () => supabase.from("personal_notes").select(COLUMNS).eq("user_id", ctx.userId);
  const [todayRes, overdueRes, upcomingRes, previousRes, sharedRes] = await Promise.all([
    base().eq("note_date", today).order("done").order("note_time", { nullsFirst: false }).order("created_at"),
    base().lt("note_date", today).eq("done", false).order("note_date").order("note_time", { nullsFirst: false }).limit(50),
    base().gt("note_date", today).order("note_date").order("note_time", { nullsFirst: false }).limit(200),
    base().lt("note_date", today).order("note_date", { ascending: false }).order("note_time", { ascending: false, nullsFirst: false }).limit(200),
    supabase.rpc("shared_notes", { p_limit: 5 }),
  ]);
  for (const r of [todayRes, overdueRes, upcomingRes, previousRes]) if (r.error) throw new Error(r.error.message);

  const todayNotes = (todayRes.data ?? []) as Note[];
  const overdue = (overdueRes.data ?? []) as Note[];
  const upcoming = (upcomingRes.data ?? []) as Note[];
  const previous = (previousRes.data ?? []) as Note[];
  const shared = (sharedRes.data ?? []) as SharedNote[];
  const counts: Record<View, number> = { today: todayNotes.length + overdue.length, upcoming: upcoming.length, previous: previous.length };

  return (
    <AnyPortalShell ctx={ctx} role={role}>
      <PageHeader title="Notes" description="Plan your routine and keep a record of what you did. Notes are private unless you share one as a status." />
      <div className="grid items-start gap-6 lg:grid-cols-[22rem_1fr]">
        <Card className="p-5 lg:sticky lg:top-24">
          <h2 className="mb-4 text-sm font-semibold text-ink">Add a note</h2>
          <NoteForm today={today} />
        </Card>

        <div className="min-w-0 space-y-6">
          <Card>
            <nav aria-label="Which notes" className="flex gap-1 overflow-x-auto border-b border-line px-3 py-2 sm:px-5">
              {VIEWS.map((v) => (
                <Link
                  key={v.key}
                  href={`/notes?view=${v.key}`}
                  aria-current={v.key === view ? "page" : undefined}
                  className={cn(
                    "flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-sm",
                    v.key === view ? "bg-brand-50 font-medium text-brand-700" : "text-ink-muted hover:bg-canvas",
                  )}
                >
                  {v.label}
                  <span className={cn("rounded-full px-1.5 text-xs tabular-nums", v.key === view ? "bg-brand-100" : "bg-canvas")}>{counts[v.key]}</span>
                </Link>
              ))}
            </nav>
            <div className="p-3 sm:p-5">
              {view === "today" ? (
                <div className="space-y-5">
                  {overdue.length ? (
                    <section aria-labelledby="overdue-h">
                      <h3 id="overdue-h" className="mb-2 text-xs font-semibold uppercase tracking-wide text-danger-600">Earlier, not done yet</h3>
                      <ul className="space-y-2">{overdue.map((n) => <NoteItem key={n.id} note={n} today={today} />)}</ul>
                    </section>
                  ) : null}
                  <section aria-labelledby="today-h">
                    {overdue.length ? <h3 id="today-h" className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-subtle">Today</h3> : <h3 id="today-h" className="sr-only">Today</h3>}
                    {todayNotes.length ? (
                      <ul className="space-y-2">{todayNotes.map((n) => <NoteItem key={n.id} note={n} today={today} showDate={false} />)}</ul>
                    ) : (
                      <EmptyState title="Nothing planned for today">Add a note to plan your day.</EmptyState>
                    )}
                  </section>
                </div>
              ) : (
                <GroupedNotes notes={view === "upcoming" ? upcoming : previous} today={today} empty={view === "upcoming" ? "Nothing scheduled yet. Pick a later date to plan ahead." : "No earlier notes yet. Pick an earlier date to record what you did."} />
              )}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Shared by colleagues"
              description="Latest statuses people chose to share."
              action={<Link href="/team-notes" className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline"><Globe2 className="size-4" aria-hidden />All team notes</Link>}
            />
            <SharedNoteList notes={shared.slice(0, 5)} today={today} compact />
          </Card>
        </div>
      </div>
    </AnyPortalShell>
  );
}

function GroupedNotes({ notes, today, empty }: { notes: Note[]; today: string; empty: string }) {
  if (!notes.length) return <EmptyState title={empty} />;
  const groups = new Map<string, Note[]>();
  for (const n of notes) groups.set(n.note_date, [...(groups.get(n.note_date) ?? []), n]);
  return (
    <div className="space-y-5">
      {[...groups.entries()].map(([date, items]) => (
        <section key={date} aria-label={date}>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
            {new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`))}
          </h3>
          <ul className="space-y-2">{items.map((n) => <NoteItem key={n.id} note={n} today={today} showDate={false} />)}</ul>
        </section>
      ))}
    </div>
  );
}
