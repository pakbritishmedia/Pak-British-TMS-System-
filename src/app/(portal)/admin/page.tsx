import { Card, CardHeader, StatCard } from "@/components/ui/card";
import { CompanyList } from "@/components/company-list";
import { PageHeader } from "@/components/shell/portal-shell";
import { requireRole } from "@/lib/auth/context";
import { companySummaries } from "@/lib/data/scope";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Admin dashboard" };

export default async function AdminDashboard() {
  const ctx = await requireRole("admin");
  const supabase = await createClient();
  const companies = await companySummaries(supabase, ctx.adminCompanyIds);
  // People this admin can see (RLS applies department scope), excluding themself.
  const { count } = await supabase.from("profiles").select("id", { count: "exact", head: true }).neq("id", ctx.userId);

  return (
    <>
      <PageHeader title={`Welcome, ${ctx.fullName.split(" ")[0] || "Admin"}`} description="Your assigned companies and the people in your scope." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="Assigned companies" value={companies.length} />
        <StatCard label="People in your scope" value={count ?? 0} hint="Based on your company and department assignments" />
      </div>
      <Card className="mt-6">
        <CardHeader title="Your companies" />
        <CompanyList companies={companies} empty="You are not assigned to a company yet" />
      </Card>
    </>
  );
}
