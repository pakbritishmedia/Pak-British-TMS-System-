import Link from "next/link";
import { Search } from "lucide-react";
import { AnyPortalShell, requirePortalUser } from "@/components/shell/any-portal-shell";
import { PageHeader } from "@/components/shell/portal-shell";
import { TeamNoteCard } from "@/components/notes/team-note-card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { createClient } from "@/lib/supabase/server";
import { cn, karachiToday } from "@/lib/utils";
import type { TeamNote } from "@/lib/validation/notes";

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
  const { data, error } = await supabase.rpc("team_notes", { p_limit: 500 });
  if (error) throw new Error(error.message);
  const all = (data ?? []) as TeamNote[];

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
        <ul className="space-y-3">
          {notes.map((n) => <TeamNoteCard key={`${n.id}-${n.updated_at}`} note={n} today={today} me={ctx.userId} canModerate={isSuperAdmin} />)}
        </ul>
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
