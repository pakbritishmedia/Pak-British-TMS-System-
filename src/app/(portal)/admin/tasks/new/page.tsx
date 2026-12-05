import { PageHeader } from "@/components/shell/portal-shell";
import { TaskForm } from "@/components/tasks/task-form";
import { Card } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/context";
import { companyOptions } from "@/lib/data/companies";
import { assignableEmployees } from "@/lib/data/tasks";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "New task" };

export default async function NewTaskPage() {
  const ctx = await requireRole("admin");
  const supabase = await createClient();
  const companies = await companyOptions(supabase, ctx.adminCompanyIds);
  const people = await assignableEmployees(supabase, companies.map((c) => c.id));
  return (
    <>
      <PageHeader title="New task" description="Assignees are notified as soon as the task is created." />
      <Card className="max-w-3xl p-5 sm:p-6">
        <TaskForm companies={companies} people={people} cancelHref="/admin/tasks" />
      </Card>
    </>
  );
}
