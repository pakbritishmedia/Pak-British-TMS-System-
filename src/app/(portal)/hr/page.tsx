import { QuickActions } from "@/components/shell/quick-actions";
import { NotesCard } from "@/components/notes/notes-card";
import { Card, CardHeader, StatCard } from "@/components/ui/card";
import { CompanyList } from "@/components/company-list";
import { WelcomeBanner } from "@/components/shell/welcome-banner";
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
      <WelcomeBanner
        name={ctx.fullName.split(" ")[0] || "there"}
        subtitle={ctx.hrCentralised ? "Central HR: you cover every company in the group." : "Company HR: you cover the companies listed below."}
        actions={<span className="rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-white ring-1 ring-white/25">{ctx.hrCentralised ? "Central HR" : "Company HR"}</span>}
      />
      <QuickActions tasksHref="/hr/tasks" />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Total employees" value={total.count ?? 0} />
        <StatCard label="Active accounts" value={active.count ?? 0} />
        <StatCard label="Pending registrations" value={pending.count ?? 0} href="/hr/registrations" />
        <StatCard label="Companies covered" value={companies.length} />
      </div>
      <NotesCard userId={ctx.userId} className="mt-6" />
      <Card className="mt-6">
        <CardHeader title="Companies in your scope" />
        <CompanyList companies={companies} empty="No companies are assigned to you yet" />
      </Card>
    </>
  );
}
