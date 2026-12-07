import Link from "next/link";
import { PageHeader } from "@/components/shell/portal-shell";
import { MyTaskList, type MyTask } from "@/components/tasks/my-task-list";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/context";
import { delegateCompanies } from "@/lib/data/tasks";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import { STATUS_LABELS, STATUS_TONES, type TaskPriority, type TaskStatus } from "@/lib/validation/tasks";

export const metadata = { title: "My tasks" };

type Row = {
  sort_order: number;
  tasks: { id: string; title: string; status: TaskStatus; priority: TaskPriority; due_at: string | null; completed_at: string | null; archived_at: string | null; companies: { name: string } | null } | null;
};

export default async function MyTasksPage() {
  const ctx = await requireRole("employee");
  const supabase = await createClient();
  const [{ data, error }, assignerAt] = await Promise.all([supabase
    .from("task_assignees")
    .select("sort_order, tasks!inner(id, title, status, priority, due_at, completed_at, archived_at, companies(name))")
    .eq("user_id", ctx.userId)
    .is("tasks.archived_at", null)
    .order("sort_order"), delegateCompanies(supabase)]);
  if (error) throw new Error(error.message);
  const rows = ((data ?? []) as unknown as Row[]).filter((r) => r.tasks);
  const open: MyTask[] = rows
    .filter((r) => !["completed", "cancelled"].includes(r.tasks!.status))
    .map((r) => ({ id: r.tasks!.id, title: r.tasks!.title, status: r.tasks!.status, priority: r.tasks!.priority, dueAt: r.tasks!.due_at, company: r.tasks!.companies?.name ?? "" }));
  const done = rows
    .filter((r) => r.tasks!.status === "completed" || r.tasks!.status === "cancelled")
    .sort((a, b) => (b.tasks!.completed_at ?? "").localeCompare(a.tasks!.completed_at ?? ""))
    .slice(0, 20);

  return (
    <>
      <PageHeader
        title="My tasks"
        description="Put your open tasks in the order you plan to do them. Drag a row or use the arrows."
        actions={
          assignerAt.length ? (
            <div className="flex gap-2">
              <Link href="/tasks/assigned" className={buttonVariants({ variant: "secondary" })}>Tasks I assigned</Link>
              <Link href="/tasks/new" className={buttonVariants()}>Assign a task</Link>
            </div>
          ) : undefined
        }
      />
      <Card className="overflow-hidden">
        <CardHeader title={`Open (${open.length})`} />
        {open.length ? <MyTaskList key={open.map((t) => t.id).join()} tasks={open} /> : <EmptyState title="No open tasks. You're all caught up." />}
      </Card>
      <Card className="mt-6 overflow-hidden">
        <CardHeader title="Recently finished" />
        {done.length ? (
          <ul className="divide-y divide-line">
            {done.map((r) => (
              <li key={r.tasks!.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                <Link href={`/tasks/${r.tasks!.id}`} className="truncate text-ink hover:underline">{r.tasks!.title}</Link>
                <span className="flex shrink-0 items-center gap-2 text-xs text-ink-subtle">
                  {r.tasks!.completed_at ? formatDateTime(r.tasks!.completed_at) : null}
                  <Badge tone={STATUS_TONES[r.tasks!.status]}>{STATUS_LABELS[r.tasks!.status]}</Badge>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="Nothing finished yet" />
        )}
      </Card>
    </>
  );
}
