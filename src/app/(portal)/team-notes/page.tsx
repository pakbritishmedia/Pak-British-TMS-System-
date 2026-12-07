import Link from "next/link";
import { Building2, Search } from "lucide-react";
import { AnyPortalShell, requirePortalUser } from "@/components/shell/any-portal-shell";
import { PageHeader } from "@/components/shell/portal-shell";
import { StoriesRail } from "@/components/notes/stories-rail";
import { TeamNoteCard } from "@/components/notes/team-note-card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { createClient } from "@/lib/supabase/server";
import { cn, karachiToday } from "@/lib/utils";
import type { Story, TeamNote } from "@/lib/validation/notes";

export const metadata = { title: "Team notes" };

const VIEWS = [
  { key: "today", label: "Today" },
  { key: "upcoming", label: "Upcoming" },
  { key: "previous", label: "Previous" },
  { key: "all", label: "All" },
] as const;
type View = (typeof VIEWS)[number]["key"];

export default async function TeamNotesPage({ searchParams }: PageProps<"/team-notes">) {
  const { ctx, role } = await requirePortalUser();
  const sp = await searchParams;
  const view: View = VIEWS.find((v) => v.key === sp.view)?.key ?? "today";
  const company = typeof sp.company === "string" ? sp.company : "";
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const today = karachiToday();
  const isSuperAdmin = ctx.roles.includes("super_admin");

  const supabase = await createClient();
  const [{ data, error }, storiesRes] = await Promise.all([supabase.rpc("team_notes", { p_limit: 500 }), supabase.rpc("story_feed")]);
  if (error) throw new Error(error.message);
  if (storiesRes.error) throw new Error(storiesRes.error.message);
  const all = (data ?? []) as TeamNote[];
  const stories = await withPhotos(supabase, (storiesRes.data ?? []) as RawStory[]);

  // Companies to filter by: every company that appears in the feed.
  const companies = new Map<string, string>();
  for (const n of all) n.company_ids.forEach((id, i) => companies.set(id, n.companies[i]));
  const companyList = [...companies.entries()].sort((a, b) => a[1].localeCompare(b[1]));

  const inView = (n: TeamNote) =>
    view === "all" ? true : view === "today" ? n.note_date === today : view === "upcoming" ? n.note_date > today : n.note_date < today;
  const filtered = all.filter(
    (n) =>
      (!company || n.company_ids.includes(company)) &&
      (!q || `${n.author} ${n.title} ${n.body ?? ""}`.toLowerCase().includes(q.toLowerCase())),
  );
  const counts = Object.fromEntries(VIEWS.map((v) => [v.key, filtered.filter((n) => (v.key === "all" ? true : v.key === "today" ? n.note_date === today : v.key === "upcoming" ? n.note_date > today : n.note_date < today)).length])) as Record<View, number>;
  const notes = filtered.filter(inView);
  if (view === "upcoming") notes.reverse();
  const link = (params: Record<string, string>) => `/team-notes?${new URLSearchParams({ view, ...(company && { company }), ...(q && { q }), ...params })}`;

  return (
    <AnyPortalShell ctx={ctx} role={role}>
      <PageHeader
        title="Team notes"
        description={
          isSuperAdmin
            ? "Statuses people shared from their notes, across every company. Add a remark or correct a note; the person is notified."
            : "Statuses your colleagues shared from their notes. Share one of yours from Notes."
        }
        actions={<Link href="/notes" className={buttonVariants({ variant: "secondary" })}>My notes</Link>}
      />

      <StoriesRail stories={stories} me={ctx.userId} myName={ctx.fullName || ctx.email} canModerate={isSuperAdmin} />

      <nav aria-label="Which notes" className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        {VIEWS.map((v) => (
          <Link
            key={v.key}
            href={link({ view: v.key })}
            aria-current={v.key === view ? "page" : undefined}
            className={cn(
              "flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm",
              v.key === view ? "bg-ink font-medium text-white" : "border border-line bg-surface text-ink-muted hover:text-ink",
            )}
          >
            {v.label}
            <span className={cn("rounded-full px-1.5 text-xs tabular-nums", v.key === view ? "bg-white/20" : "bg-canvas")}>{counts[v.key]}</span>
          </Link>
        ))}
      </nav>

      <form className="mb-4 flex flex-col gap-2 sm:flex-row" role="search">
        <input type="hidden" name="view" value={view} />
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-subtle" aria-hidden />
          <Input name="q" defaultValue={q} placeholder="Search by person or note" className="pl-9" aria-label="Search team notes" />
        </div>
        {companyList.length > 1 ? (
          <Select name="company" defaultValue={company} aria-label="Filter by company" className="sm:w-64">
            <option value="">All companies</option>
            {companyList.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </Select>
        ) : null}
        <Button type="submit" variant="secondary">Apply</Button>
      </form>

      {notes.length ? (
        <div className="space-y-4">
          {byPerson(notes, ctx.userId).map((g) => (
            <section key={g.userId} aria-label={`Notes from ${g.author}`} className="overflow-hidden rounded-2xl border border-line bg-surface">
              <header className="flex items-center gap-3 border-b border-line bg-canvas/60 px-4 py-3 sm:px-5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-semibold text-white">
                  {g.author.split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">{g.userId === ctx.userId ? `${g.author} (you)` : g.author}</p>
                  {g.companies.length ? (
                    <p className="flex items-center gap-1 truncate text-xs text-ink-subtle"><Building2 className="size-3.5 shrink-0" aria-hidden />{g.companies.join(", ")}</p>
                  ) : null}
                </div>
                <span className="shrink-0 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-700">{g.notes.length} {g.notes.length === 1 ? "note" : "notes"}</span>
              </header>
              <ul className="divide-y divide-line">
                {g.notes.map((n) => <TeamNoteCard key={`${n.id}-${n.updated_at}`} note={n} today={today} me={ctx.userId} canModerate={isSuperAdmin} inGroup />)}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState title={q || company ? "No team notes match these filters" : view === "today" ? "No one has shared a note for today yet" : "No team notes here yet"}>
            People choose &quot;Share as status&quot; on a note to show it here.
          </EmptyState>
        </Card>
      )}
    </AnyPortalShell>
  );
}

/** One block per person, so several people's notes don't run together. Me first, then most recent. */
function byPerson(notes: TeamNote[], me: string) {
  const groups = new Map<string, { userId: string; author: string; companies: string[]; notes: TeamNote[] }>();
  for (const n of notes) {
    const g = groups.get(n.user_id) ?? { userId: n.user_id, author: n.author, companies: n.companies, notes: [] };
    g.notes.push(n);
    groups.set(n.user_id, g);
  }
  return [...groups.values()].sort((a, b) => (a.userId === me ? -1 : b.userId === me ? 1 : 0));
}

type RawStory = Omit<Story, "image_url" | "ago"> & { image_path: string | null };

/** Short-lived signed URLs for story photos (the bucket is private), plus "5m ago" labels. */
async function withPhotos(supabase: Awaited<ReturnType<typeof createClient>>, raw: RawStory[]): Promise<Story[]> {
  const paths = raw.map((s) => s.image_path).filter((p): p is string => Boolean(p));
  const urls = new Map<string, string>();
  if (paths.length) {
    const { data } = await supabase.storage.from("status-stories").createSignedUrls(paths, 60 * 60);
    for (const d of data ?? []) if (d.path && d.signedUrl) urls.set(d.path, d.signedUrl);
  }
  const now = Date.now();
  return raw.map(({ image_path, ...s }) => ({ ...s, image_url: image_path ? urls.get(image_path) ?? null : null, ago: ago(now - new Date(s.created_at).getTime()) }));
}

function ago(ms: number) {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 1) return "Just now";
  if (m < 60) return `${m}m ago`;
  return `${Math.round(m / 60)}h ago`;
}
