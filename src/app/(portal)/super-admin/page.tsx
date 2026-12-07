import { QuickActions } from "@/components/shell/quick-actions";
import { NotesCard } from "@/components/notes/notes-card";
import Link from "next/link";
import { Card, CardHeader, EmptyState, StatCard } from "@/components/ui/card";
import { IntegrationList } from "@/components/integration-list";
import { WelcomeBanner } from "@/components/shell/welcome-banner";
import { TodayPanel } from "@/components/shell/today-panel";
import { requireRole } from "@/lib/auth/context";
import { actorNames, describeAction, type AuditRow } from "@/lib/data/audit";
import { integrationStatuses } from "@/lib/integrations";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";

export const metadata = { title: "Super Admin dashboard" };

export default async function SuperAdminDashboard() {
  const ctx = await requireRole("super_admin");
  const supabase = await createClient();

  const count = async (q: PromiseLike<{ count: number | null; error: { message: string } | null }>) => {
    const { count, error } = await q;
    if (error) throw new Error(error.message);
    return count ?? 0;
  };
  const roleCount = (role: string) =>
    count(supabase.from("user_roles").select("id", { count: "exact", head: true }).eq("role", role));

  const [companies, people, admins, hrOfficers, employees, pending, recent] = await Promise.all([
    count(supabase.from("companies").select("id", { count: "exact", head: true }).eq("status", "active")),
    count(supabase.from("profiles").select("id", { count: "exact", head: true })),
    roleCount("admin"),
    roleCount("hr"),
    roleCount("employee"),
    count(supabase.from("profiles").select("id", { count: "exact", head: true }).eq("onboarding_status", "submitted")),
    supabase.from("audit_logs").select("id, actor_id, action, entity_type, entity_id, created_at").order("created_at", { ascending: false }).limit(8),
  ]);

  const recentRows = (recent.data ?? []) as AuditRow[];
  const names = await actorNames(supabase, recentRows);

  return (
    <>
      <WelcomeBanner name={ctx.fullName.split(" ")[0] || "Super Admin"} subtitle="Group-wide overview. Every figure is read live from the database."
        actions={
          <div className="hidden flex-wrap gap-2 lg:flex">
            <Link href="/attendance" className="rounded-lg bg-white px-3.5 py-2 text-sm font-medium text-brand-700 shadow-sm hover:bg-brand-50">My attendance</Link>
            <Link href="/tickets" className="rounded-lg border border-white/40 px-3.5 py-2 text-sm font-medium text-white hover:bg-white/10">Tickets</Link>
          </div>
        }
      />
      <QuickActions tasksHref="/super-admin/tasks" />
      <TodayPanel userId={ctx.userId} tasksHref="/super-admin/tasks?view=review" />
      <NotesCard userId={ctx.userId} className="mb-6" />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Active companies" value={companies} />
        <StatCard label="People with accounts" value={people} href="/super-admin/people" />
        <StatCard label="Admins" value={admins} href="/super-admin/people?role=admin" />
        <StatCard label="HR officers" value={hrOfficers} href="/super-admin/people?role=hr" />
        <StatCard label="Employees" value={employees} href="/super-admin/people?role=employee" />
        <StatCard label="Pending registrations" value={pending} hint="Awaiting verification" href="/super-admin/registrations" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader title="Recent activity" action={<Link href="/super-admin/audit-logs" className="text-sm font-medium text-brand-700 hover:underline">View all</Link>} />
          {recentRows.length === 0 ? (
            <EmptyState title="No activity recorded yet" />
          ) : (
            <ul className="divide-y divide-line">
              {recentRows.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
                  <span className="min-w-0">
                    <span className="font-medium text-ink">{r.actor_id ? names.get(r.actor_id) ?? "A user" : "System"}</span>{" "}
                    <span className="text-ink-muted">{describeAction(r.action)}</span>
                  </span>
                  <time className="shrink-0 text-xs text-ink-subtle" dateTime={r.created_at}>{formatDateTime(r.created_at)}</time>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="System status" description="What this deployment is connected to." />
          <IntegrationList items={integrationStatuses({ ok: !recent.error, message: recent.error?.message })} />
        </Card>
      </div>
    </>
  );
}
