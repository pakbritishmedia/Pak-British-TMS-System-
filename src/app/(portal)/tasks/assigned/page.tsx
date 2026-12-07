import Link from "next/link";
import { redirect } from "next/navigation";
import { AnyPortalShell, requirePortalUser } from "@/components/shell/any-portal-shell";
import { PageHeader } from "@/components/shell/portal-shell";
import { TaskTable } from "@/components/tasks/task-table";
import { buttonVariants } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/card";
import { delegateAssignablePeople, delegateCompanies } from "@/lib/data/tasks";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Tasks I assigned" };

export default async function AssignedTasksPage({ searchParams }: PageProps<"/tasks/assigned">) {
  const { ctx, role } = await requirePortalUser();
  if (role === "super_admin") redirect("/super-admin/tasks");
  if (role === "admin") redirect("/admin/tasks");
  const supabase = await createClient();
  const [companies, people] = await Promise.all([delegateCompanies(supabase), delegateAssignablePeople(supabase)]);
  const names = Object.fromEntries(people.map((p) => [p.id, p.name.split(" · ")[0]]));
  return (
    <AnyPortalShell ctx={ctx} role={role}>
      <PageHeader
        title="Tasks I assigned"
        description={companies.length ? `You can assign tasks at ${companies.map((c) => c.name).join(", ")}.` : "Tasks you gave to colleagues."}
        actions={companies.length ? <Link href="/tasks/new" className={buttonVariants()}>Assign a task</Link> : undefined}
      />
      {companies.length ? (
        <TaskTable basePath="/tasks/assigned" searchParams={await searchParams} createdBy={ctx.userId} names={names} />
      ) : (
        <Card>
          <EmptyState title="You can't assign tasks right now">Your Admin can turn this on for you.</EmptyState>
        </Card>
      )}
    </AnyPortalShell>
  );
}
