import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { z } from "zod";
import { AnyPortalShell, requirePortalUser } from "@/components/shell/any-portal-shell";
import { PageHeader } from "@/components/shell/portal-shell";
import { TicketReplyForm, TicketStatusControl } from "@/components/tickets/ticket-forms";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import { PRIORITY_LABELS, PRIORITY_TONES, type TaskPriority } from "@/lib/validation/tasks";
import { TICKET_CATEGORY_LABELS, TICKET_STATUS_LABELS, TICKET_STATUS_TONES, type TicketCategory, type TicketStatus } from "@/lib/validation/staff";

export const metadata = { title: "Ticket" };

export default async function TicketPage({ params }: PageProps<"/tickets/[id]">) {
  const { ctx, role } = await requirePortalUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const [ticket, messages] = await Promise.all([
    supabase
      .from("tickets")
      .select("*, companies(name), raiser:profiles!tickets_raised_by_fkey(full_name, email, employee_code), handler:profiles!tickets_handled_by_fkey(full_name)")
      .eq("id", id)
      .maybeSingle(),
    supabase.from("ticket_messages").select("id, body, created_at, author:profiles(full_name)").eq("ticket_id", id).order("created_at"),
  ]);
  if (!ticket.data) notFound();
  const t = ticket.data as {
    number: number; subject: string; description: string; category: TicketCategory; priority: TaskPriority; status: TicketStatus;
    created_at: string; resolved_at: string | null; raised_by: string;
    companies: { name: string } | null; raiser: { full_name: string; email: string; employee_code: string | null } | null; handler: { full_name: string } | null;
  };
  const isRaiser = t.raised_by === ctx.userId;
  const canHandle = !isRaiser && (ctx.roles.includes("super_admin") || ctx.roles.includes("admin"));
  const thread = (messages.data ?? []) as unknown as { id: string; body: string; created_at: string; author: { full_name: string } | null }[];

  return (
    <AnyPortalShell ctx={ctx} role={role}>
      <Link href="/tickets" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Tickets
      </Link>
      <PageHeader title={`#${t.number} ${t.subject}`} description={`${TICKET_CATEGORY_LABELS[t.category]}${t.companies ? ` · ${t.companies.name}` : ""}`} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title="Request" />
            <div className="p-5">
              <p className="text-xs text-ink-subtle">{t.raiser?.full_name ?? "Someone"} · {formatDateTime(t.created_at)}</p>
              <p className="mt-2 whitespace-pre-wrap text-sm text-ink">{t.description}</p>
            </div>
          </Card>
          <Card>
            <CardHeader title={`Conversation (${thread.length})`} />
            <div className="space-y-5 p-5">
              {thread.map((m) => (
                <div key={m.id}>
                  <p className="text-sm font-medium text-ink">{m.author?.full_name ?? "Someone"} <span className="font-normal text-ink-subtle">· {formatDateTime(m.created_at)}</span></p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-ink-muted">{m.body}</p>
                </div>
              ))}
              {thread.length === 0 ? <p className="text-sm text-ink-subtle">No replies yet.</p> : null}
              {t.status !== "closed" ? <div className="border-t border-line pt-4"><TicketReplyForm ticketId={id} /></div> : null}
            </div>
          </Card>
        </div>
        <Card className="h-fit">
          <CardHeader title="Status" />
          <div className="space-y-4 p-5 text-sm">
            <div className="flex flex-wrap gap-2">
              <Badge tone={TICKET_STATUS_TONES[t.status]}>{TICKET_STATUS_LABELS[t.status]}</Badge>
              <Badge tone={PRIORITY_TONES[t.priority]}>{PRIORITY_LABELS[t.priority]} priority</Badge>
            </div>
            <dl className="grid grid-cols-3 gap-y-2">
              <dt className="text-ink-subtle">Raised by</dt>
              <dd className="col-span-2 text-ink">{t.raiser?.full_name}{t.raiser?.employee_code ? ` (${t.raiser.employee_code})` : ""}</dd>
              <dt className="text-ink-subtle">Handled by</dt>
              <dd className="col-span-2 text-ink">{t.handler?.full_name ?? "Not picked up yet"}</dd>
              {t.resolved_at ? (<><dt className="text-ink-subtle">Resolved</dt><dd className="col-span-2 text-ink">{formatDateTime(t.resolved_at)}</dd></>) : null}
            </dl>
            <TicketStatusControl ticketId={id} status={t.status} canHandle={canHandle} />
          </div>
        </Card>
      </div>
    </AnyPortalShell>
  );
}
