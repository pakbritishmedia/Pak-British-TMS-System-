import { Card, CardHeader, EmptyState, StatCard } from "@/components/ui/card";
import { PageHeader } from "@/components/shell/portal-shell";
import { requireRole } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { isPast } from "@/lib/utils";

export const metadata = { title: "My dashboard" };

type Assignment = {
  id: string;
  designation: string | null;
  is_primary: boolean;
  companies: { name: string } | null;
  departments: { name: string } | null;
};

export default async function EmployeeDashboard() {
  const ctx = await requireRole("employee");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("company_assignments")
    .select("id, designation, is_primary, companies(name), departments(name)")
    .eq("user_id", ctx.userId)
    .eq("status", "active")
    .order("is_primary", { ascending: false });
  if (error) throw new Error(error.message);
  const mine = await supabase
    .from("task_assignees")
    .select("tasks!inner(status, due_at, archived_at)")
    .eq("user_id", ctx.userId)
    .is("tasks.archived_at", null);
  const myTasks = ((mine.data ?? []) as unknown as { tasks: { status: string; due_at: string | null } }[]).map((r) => r.tasks);
  const openTasks = myTasks.filter((t) => !["completed", "cancelled"].includes(t.status));
  const overdue = openTasks.filter((t) => isPast(t.due_at)).length;
  const assignments = (data ?? []) as unknown as Assignment[];

  return (
    <>
      <PageHeader title={`Welcome, ${ctx.fullName.split(" ")[0] || "there"}`} description="Your tasks, profile and company assignments." />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label="Open tasks" value={openTasks.length} href="/employee/tasks" />
        <StatCard label="Overdue" value={overdue} href="/employee/tasks" />
        <StatCard label="Changes requested" value={openTasks.filter((t) => t.status === "changes_requested").length} href="/employee/tasks" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Profile" />
          <dl className="grid grid-cols-3 gap-x-4 gap-y-3 px-5 py-4 text-sm">
            <dt className="text-ink-subtle">Name</dt>
            <dd className="col-span-2 text-ink">{ctx.fullName || "—"}</dd>
            <dt className="text-ink-subtle">Employee ID</dt>
            <dd className="col-span-2 text-ink">{ctx.employeeCode ?? "—"}</dd>
            <dt className="text-ink-subtle">Email</dt>
            <dd className="col-span-2 text-ink">{ctx.email}</dd>
          </dl>
        </Card>
        <Card>
          <CardHeader title="Company assignments" />
          {assignments.length === 0 ? (
            <EmptyState title="No company assignment yet" />
          ) : (
            <ul className="divide-y divide-line">
              {assignments.map((a) => (
                <li key={a.id} className="px-5 py-3 text-sm">
                  <p className="font-medium text-ink">
                    {a.companies?.name}
                    {a.is_primary ? <span className="ml-2 text-xs font-normal text-ink-subtle">Primary</span> : null}
                  </p>
                  <p className="text-ink-muted">{[a.designation, a.departments?.name].filter(Boolean).join(" · ") || "—"}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
