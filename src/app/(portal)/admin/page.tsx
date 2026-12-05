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
  const [{ count }, review, open] = await Promise.all([
    supabase.from("profiles").select("id", { count: "exact", head: true }).neq("id", ctx.userId),
    supabase.from("tasks").select("id", { count: "exact", head: true }).is("archived_at", null).eq("status", "submitted"),
    supabase.from("tasks").select("id", { count: "exact", head: true }).is("archived_at", null).not("status", "in", "(completed,cancelled)"),
  ]);

  return (
    <>
      <PageHeader title={`Welcome, ${ctx.fullName.split(" ")[0] || "Admin"}`} description="Your assigned companies and the people in your scope." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Assigned companies" value={companies.length} />
        <StatCard label="People in your scope" value={count ?? 0} hint="Based on your company and department assignments" />
        <StatCard label="Open tasks" value={open.count ?? 0} href="/admin/tasks" />
        <StatCard label="Awaiting your review" value={review.count ?? 0} href="/admin/tasks?view=review" />
      </div>
      <Card className="mt-6">
        <CardHeader title="Your companies" />
        <CompanyList companies={companies} empty="You are not assigned to a company yet" />
      </Card>
    </>
  );
}
