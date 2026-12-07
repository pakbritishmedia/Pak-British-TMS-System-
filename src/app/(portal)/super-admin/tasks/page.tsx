import Link from "next/link";
import { PageHeader } from "@/components/shell/portal-shell";
import { TaskTable } from "@/components/tasks/task-table";
import { buttonVariants } from "@/components/ui/button";
import { requireRole } from "@/lib/auth/context";

export const metadata = { title: "Tasks" };

export default async function TasksPage({ searchParams }: PageProps<"/super-admin/tasks">) {
  const ctx = await requireRole("super_admin");
  return (
    <>
      <PageHeader
        title="Tasks"
        description="Create, assign and review work across your companies."
        actions={<Link href="/super-admin/tasks/new" className={buttonVariants()}>New task</Link>}
      />
      <TaskTable basePath="/super-admin/tasks" searchParams={await searchParams} splitFor={ctx.userId} />
    </>
  );
}
