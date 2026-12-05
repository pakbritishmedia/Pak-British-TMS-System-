import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { InviteForm } from "@/components/forms/invite-form";
import { PageHeader } from "@/components/shell/portal-shell";
import { requireRole } from "@/lib/auth/context";
import { companyOptions, invitationsReady } from "@/lib/data/companies";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Admins & HR" };

type Row = { id: string; full_name: string; email: string; account_status: string };

export default async function StaffPage() {
  await requireRole("super_admin");
  const supabase = await createClient();
  const [companies, admins, hr, adminAssign, hrAssign] = await Promise.all([
    companyOptions(supabase),
    supabase.from("profiles").select("id, full_name, email, account_status, user_roles!user_roles_user_id_fkey!inner(role)").eq("user_roles.role", "admin").order("full_name"),
    supabase.from("profiles").select("id, full_name, email, account_status, user_roles!user_roles_user_id_fkey!inner(role)").eq("user_roles.role", "hr").order("full_name"),
    supabase.from("admin_assignments").select("admin_id, companies(name), departments(name)").eq("status", "active"),
    supabase.from("hr_assignments").select("hr_id, company_id, companies(name)").eq("status", "active"),
  ]);
  const scopeOf = new Map<string, string[]>();
  for (const a of adminAssign.data ?? []) {
    const c = (a.companies as unknown as { name: string } | null)?.name ?? "?";
    const d = (a.departments as unknown as { name: string } | null)?.name;
    scopeOf.set(a.admin_id as string, [...(scopeOf.get(a.admin_id as string) ?? []), d ? `${c} · ${d}` : c]);
  }
  for (const h of hrAssign.data ?? []) {
    const c = h.company_id ? (h.companies as unknown as { name: string } | null)?.name ?? "?" : "All companies (central)";
    scopeOf.set(h.hr_id as string, [...(scopeOf.get(h.hr_id as string) ?? []), c]);
  }

  const list = (rows: Row[], empty: string) =>
    rows.length === 0 ? (
      <EmptyState title={empty} />
    ) : (
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.id}>
            <Link
              href={`/super-admin/people/${r.id}`}
              className="flex items-start justify-between gap-4 px-5 py-3 text-sm hover:bg-canvas focus-visible:bg-canvas focus-visible:outline-none"
            >
            <span>
              <span className="block font-medium text-ink">{r.full_name || r.email}</span>
              <span className="block text-xs text-ink-subtle">{r.email}</span>
              <span className="mt-1 block text-xs text-ink-muted">{(scopeOf.get(r.id) ?? ["No scope assigned"]).join(", ")}</span>
            </span>
            <span className="flex items-center gap-2">
              <Badge tone={r.account_status === "active" ? "success" : r.account_status === "invited" ? "info" : "warning"}>{r.account_status}</Badge>
              <ChevronRight className="size-4 text-ink-subtle" aria-hidden />
            </span>
            </Link>
          </li>
        ))}
      </ul>
    );

  return (
    <>
      <PageHeader title="Admins & HR" description="Invite Admins, Company Heads and HR officers. Click a name to see their details, edit them or set a password." />
      <div className="grid gap-6 xl:grid-cols-[1fr_1.2fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Admins" />
            {list((admins.data ?? []) as Row[], "No Admins yet")}
          </Card>
          <Card>
            <CardHeader title="HR officers" />
            {list((hr.data ?? []) as Row[], "No HR officers yet")}
          </Card>
        </div>
        <Card>
          <CardHeader title="Invite Admin or HR" />
          <div className="p-5">
            <InviteForm roles={["admin", "hr"]} companies={companies} invitationsReady={invitationsReady()} />
          </div>
        </Card>
      </div>
    </>
  );
}
