import { redirect } from "next/navigation";
import { AnyPortalShell, requirePortalUser } from "@/components/shell/any-portal-shell";
import { PageHeader } from "@/components/shell/portal-shell";
import { TaskForm } from "@/components/tasks/task-form";
import { Card } from "@/components/ui/card";
import { delegateAssignablePeople, delegateCompanies } from "@/lib/data/tasks";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Assign a task" };

// For people an Admin or Super Admin has chosen to assign tasks. Admins use their own page.
export default async function DelegateNewTaskPage() {
  const { ctx, role } = await requirePortalUser();
  if (role === "super_admin") redirect("/super-admin/tasks/new");
  if (role === "admin") redirect("/admin/tasks/new");
  const supabase = await createClient();
  const [companies, people] = await Promise.all([delegateCompanies(supabase), delegateAssignablePeople(supabase)]);
  if (!companies.length) redirect("/tasks/assigned");
  return (
    <AnyPortalShell ctx={ctx} role={role}>
      <PageHeader title="Assign a task" description="Colleagues are notified as soon as the task is created. You can follow and review it from Tasks I assigned." />
      <Card className="max-w-3xl p-5 sm:p-6">
        <TaskForm companies={companies} people={people} cancelHref="/tasks/assigned" />
      </Card>
    </AnyPortalShell>
  );
}
