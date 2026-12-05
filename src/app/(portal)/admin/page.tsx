import { QuickActions } from "@/components/shell/quick-actions";
import { NotesCard } from "@/components/notes/notes-card";
import { Card, CardHeader, StatCard } from "@/components/ui/card";
import { CompanyList } from "@/components/company-list";
import Link from "next/link";
import { WelcomeBanner } from "@/components/shell/welcome-banner";
import { TodayPanel } from "@/components/shell/today-panel";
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
      <WelcomeBanner name={ctx.fullName.split(" ")[0] || "Admin"} subtitle="Your assigned companies and the people in your scope."
        actions={
          <div className="hidden flex-wrap gap-2 lg:flex">
            <Link href="/attendance" className="rounded-lg bg-white px-3.5 py-2 text-sm font-medium text-brand-700 shadow-sm hover:bg-brand-50">My attendance</Link>
            <Link href="/tickets" className="rounded-lg border border-white/40 px-3.5 py-2 text-sm font-medium text-white hover:bg-white/10">Tickets</Link>
          </div>
        }
      />
      <QuickActions tasksHref="/admin/tasks" />
      <TodayPanel userId={ctx.userId} tasksHref="/admin/tasks?view=review" />
      <NotesCard userId={ctx.userId} className="mb-6" />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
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
