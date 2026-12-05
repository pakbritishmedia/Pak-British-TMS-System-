import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { CompanyForm } from "@/components/forms/company-forms";
import { PageHeader } from "@/components/shell/portal-shell";
import { requireRole } from "@/lib/auth/context";
import { companySummaries } from "@/lib/data/scope";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Companies" };

export default async function CompaniesPage() {
  await requireRole("super_admin");
  const supabase = await createClient();
  const { data: all } = await supabase.from("companies").select("id");
  const companies = await companySummaries(supabase, (all ?? []).map((c) => c.id as string));

  return (
    <>
      <PageHeader title="Companies" description="Every company in the group. Archiving keeps all historical records." />
      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <Card className="overflow-hidden">
          <CardHeader title={`${companies.length} ${companies.length === 1 ? "company" : "companies"}`} />
          {companies.length === 0 ? (
            <EmptyState title="No companies yet">Create the first one with the form.</EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {companies.map((c) => (
                <li key={c.id}>
                  <Link href={`/super-admin/companies/${c.id}`} className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-canvas">
                    <span>
                      <span className="block text-sm font-medium text-ink">{c.name}</span>
                      <span className="block text-xs text-ink-subtle">{c.activeStaff} active staff assignment{c.activeStaff === 1 ? "" : "s"}</span>
                    </span>
                    <Badge tone={c.status === "active" ? "success" : c.status === "suspended" ? "warning" : "neutral"}>{c.status}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="New company" />
          <div className="p-5">
            <CompanyForm />
          </div>
        </Card>
      </div>
    </>
  );
}
