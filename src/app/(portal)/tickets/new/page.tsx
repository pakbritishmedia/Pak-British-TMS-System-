import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AnyPortalShell, requirePortalUser } from "@/components/shell/any-portal-shell";
import { PageHeader } from "@/components/shell/portal-shell";
import { NewTicketForm } from "@/components/tickets/ticket-forms";
import { Card } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Raise a ticket" };

export default async function NewTicketPage() {
  const { ctx, role } = await requirePortalUser();
  const supabase = await createClient();
  let q = supabase.from("companies").select("id, name").eq("status", "active").order("name");
  if (!ctx.roles.includes("super_admin")) {
    const ids = [...new Set([...ctx.memberCompanyIds, ...ctx.adminCompanyIds, ...ctx.hrCompanyIds])];
    q = q.in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
  }
  const { data } = await q;
  return (
    <AnyPortalShell ctx={ctx} role={role}>
      <Link href="/tickets" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Tickets
      </Link>
      <PageHeader title="Raise a ticket" description="Only you, the company's Admins and the Super Admin can see it." />
      <Card className="max-w-2xl p-6">
        <NewTicketForm companies={(data ?? []) as { id: string; name: string }[]} />
      </Card>
    </AnyPortalShell>
  );
}
