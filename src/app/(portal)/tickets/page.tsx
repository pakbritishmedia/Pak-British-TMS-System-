import Link from "next/link";
import { Plus } from "lucide-react";
import { AnyPortalShell, requirePortalUser } from "@/components/shell/any-portal-shell";
import { PageHeader } from "@/components/shell/portal-shell";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { cn, formatDateTime } from "@/lib/utils";
import { PRIORITY_LABELS, type TaskPriority } from "@/lib/validation/tasks";
import {
  TICKET_CATEGORY_LABELS,
  TICKET_STATUS_LABELS,
  TICKET_STATUS_TONES,
  type TicketCategory,
  type TicketStatus,
} from "@/lib/validation/staff";

export const metadata = { title: "Tickets" };

type Ticket = {
  id: string;
  number: number;
  subject: string;
  category: TicketCategory;
  priority: TaskPriority;
  status: TicketStatus;
  created_at: string;
  updated_at: string;
  raised_by: string;
  companies: { name: string } | null;
  raiser: { full_name: string } | null;
};

const FILTERS = [
  { key: "active", label: "Open and in progress", statuses: ["open", "in_progress"] },
  { key: "resolved", label: "Resolved", statuses: ["resolved"] },
  { key: "closed", label: "Closed", statuses: ["closed"] },
  { key: "all", label: "All", statuses: ["open", "in_progress", "resolved", "closed"] },
] as const;

export default async function TicketsPage({ searchParams }: PageProps<"/tickets">) {
  const { ctx, role } = await requirePortalUser();
  const sp = await searchParams;
  const filter = FILTERS.find((f) => f.key === sp.show) ?? FILTERS[0];
  const handler = ctx.roles.includes("super_admin") || ctx.roles.includes("admin");
  const supabase = await createClient();
  const select = "id, number, subject, category, priority, status, created_at, updated_at, raised_by, companies(name), raiser:profiles!tickets_raised_by_fkey(full_name)";
  const [mine, team] = await Promise.all([
    supabase.from("tickets").select(select).eq("raised_by", ctx.userId).order("created_at", { ascending: false }).limit(100),
    handler
      ? supabase.from("tickets").select(select).neq("raised_by", ctx.userId).in("status", [...filter.statuses]).order("created_at", { ascending: false }).limit(200)
      : Promise.resolve({ data: [] as unknown[], error: null }),
  ]);
  if (mine.error) throw new Error(mine.error.message);

  return (
    <AnyPortalShell ctx={ctx} role={role}>
      <PageHeader
        title="Tickets"
        description={handler ? "Requests from staff in your companies, and your own." : "Ask for help with equipment, HR, salary or anything else. Only Admins and the Super Admin see your tickets."}
        actions={
          <Link href="/tickets/new" className={buttonVariants()}>
            <Plus className="size-4" aria-hidden /> Raise a ticket
          </Link>
        }
      />
      {handler ? (
        <Card className="mb-6">
          <CardHeader title="Team tickets" />
          <nav aria-label="Filter tickets" className="flex flex-wrap gap-1 border-b border-line px-5 py-2">
            {FILTERS.map((f) => (
              <Link
                key={f.key}
                href={`/tickets?show=${f.key}`}
                aria-current={f.key === filter.key ? "page" : undefined}
                className={cn("rounded-md px-2.5 py-1 text-sm", f.key === filter.key ? "bg-brand-50 font-medium text-brand-700" : "text-ink-muted hover:bg-canvas")}
              >
                {f.label}
              </Link>
            ))}
          </nav>
          <TicketList tickets={(team.data ?? []) as unknown as Ticket[]} showRaiser empty="No tickets here." />
        </Card>
      ) : null}
      <Card>
        <CardHeader title="My tickets" />
        <TicketList tickets={(mine.data ?? []) as unknown as Ticket[]} empty="You have not raised any tickets." />
      </Card>
    </AnyPortalShell>
  );
}

function TicketList({ tickets, showRaiser, empty }: { tickets: Ticket[]; showRaiser?: boolean; empty: string }) {
  if (!tickets.length) return <EmptyState title={empty} />;
  return (
    <ul className="divide-y divide-line">
      {tickets.map((t) => (
        <li key={t.id}>
          <Link href={`/tickets/${t.id}`} className="flex flex-col gap-1 px-5 py-3 hover:bg-canvas sm:flex-row sm:items-center sm:justify-between">
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-ink">
                <span className="text-ink-subtle">#{t.number}</span> {t.subject}
              </span>
              <span className="block text-xs text-ink-subtle">
                {[showRaiser ? t.raiser?.full_name : null, TICKET_CATEGORY_LABELS[t.category], t.companies?.name, `${PRIORITY_LABELS[t.priority]} priority`, formatDateTime(t.created_at)]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
            <Badge tone={TICKET_STATUS_TONES[t.status]}>{TICKET_STATUS_LABELS[t.status]}</Badge>
          </Link>
        </li>
      ))}
    </ul>
  );
}
