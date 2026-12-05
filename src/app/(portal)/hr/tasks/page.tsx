import { PageHeader } from "@/components/shell/portal-shell";
import { TaskTable } from "@/components/tasks/task-table";
import { requireRole } from "@/lib/auth/context";

export const metadata = { title: "Tasks" };

export default async function HrTasksPage({ searchParams }: PageProps<"/hr/tasks">) {
  await requireRole("hr");
  return (
    <>
      <PageHeader title="Tasks" description="Read-only view of tasks in the companies you cover." />
      <TaskTable basePath="/hr/tasks" searchParams={await searchParams} />
    </>
  );
}
