import { notFound } from "next/navigation";
import { z } from "zod";
import { AnyPortalShell, requirePortalUser } from "@/components/shell/any-portal-shell";
import { PageHeader } from "@/components/shell/portal-shell";
import { TaskForm } from "@/components/tasks/task-form";
import { Card } from "@/components/ui/card";
import { companyOptions } from "@/lib/data/companies";
import { assignableEmployees, delegateAssignablePeople, delegateCompanies } from "@/lib/data/tasks";
import { createClient } from "@/lib/supabase/server";
import { isoToPkt, type TaskPriority } from "@/lib/validation/tasks";

export const metadata = { title: "Edit task" };

export default async function EditTaskPage({ params }: PageProps<"/tasks/[id]/edit">) {
  const { ctx, role } = await requirePortalUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const { data: access } = await supabase.rpc("my_task_access", { p_task: id });
  if (!(access as { manage?: boolean } | null)?.manage) notFound();

  const { data: t } = await supabase.from("tasks").select("id, company_id, department_id, title, description, priority, due_at, archived_at, task_assignees(user_id)").eq("id", id).single();
  if (!t || t.archived_at) notFound();
  // Admins read people directly; a chosen task assigner gets names through a narrow RPC.
  const isAdmin = ctx.roles.includes("super_admin") || ctx.adminCompanyIds.includes(t.company_id);
  const [companies, people] = isAdmin
    ? await Promise.all([companyOptions(supabase, [t.company_id]), assignableEmployees(supabase, [t.company_id], ctx.roles.includes("super_admin"))])
    : await Promise.all([delegateCompanies(supabase).then((cs) => cs.filter((c) => c.id === t.company_id)), delegateAssignablePeople(supabase, [t.company_id])]);
  const current = (t.task_assignees as { user_id: string }[]).map((a) => a.user_id);

  return (
    <AnyPortalShell ctx={ctx} role={role}>
      <PageHeader title="Edit task" description={companies[0]?.name} />
      <Card className="max-w-3xl p-5 sm:p-6">
        <TaskForm
          taskId={id}
          cancelHref={`/tasks/${id}`}
          companies={companies}
          people={people}
          initial={{
            companyId: t.company_id,
            departmentId: t.department_id ?? "",
            title: t.title,
            description: t.description ?? "",
            priority: t.priority as TaskPriority,
            dueAt: isoToPkt(t.due_at),
            assignees: current,
          }}
        />
      </Card>
    </AnyPortalShell>
  );
}
