import { Card, CardHeader, StatCard } from "@/components/ui/card";
import { CompanyList } from "@/components/company-list";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shell/portal-shell";
import { requireRole } from "@/lib/auth/context";
import { companySummaries } from "@/lib/data/scope";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "HR dashboard" };

export default async function HrDashboard() {
  const ctx = await requireRole("hr");
  const supabase = await createClient();
  const head = () => supabase.from("profiles").select("id", { count: "exact", head: true }).neq("id", ctx.userId);
  const [companies, total, active, pending] = await Promise.all([
    companySummaries(supabase, ctx.hrCompanyIds),
    head(),
    head().eq("account_status", "active"),
    head().eq("onboarding_status", "submitted"),
  ]);

  return (
    <>
      <PageHeader
        title="HR Dashboard"
        description={ctx.hrCentralised ? "Central HR: you cover every company in the group." : "Company HR: you cover the companies listed below."}
        actions={<Badge tone="info">{ctx.hrCentralised ? "Central HR" : "Company HR"}</Badge>}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total employees" value={total.count ?? 0} />
        <StatCard label="Active accounts" value={active.count ?? 0} />
        <StatCard label="Pending registrations" value={pending.count ?? 0} hint="Verification opens in Phase 2" />
        <StatCard label="Companies covered" value={companies.length} />
      </div>
      <Card className="mt-6">
        <CardHeader title="Companies in your scope" />
        <CompanyList companies={companies} empty="No companies are assigned to you yet" />
      </Card>
    </>
  );
}
