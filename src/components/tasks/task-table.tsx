import Link from "next/link";
import { Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { createClient } from "@/lib/supabase/server";
import { cn, formatDateTime, isPast } from "@/lib/utils";
import { PRIORITY_LABELS, PRIORITY_TONES, STATUS_LABELS, STATUS_TONES, TASK_STATUSES, type TaskPriority, type TaskStatus } from "@/lib/validation/tasks";

const PAGE_SIZE = 25;
const VIEWS = { open: "Open", review: "Awaiting review", overdue: "Overdue", done: "Completed", archived: "Archived", all: "All" } as const;
type View = keyof typeof VIEWS;

type Row = {
  id: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  due_at: string | null;
  archived_at: string | null;
  companies: { name: string } | null;
  task_assignees: { user_id: string; profiles: { full_name: string; email: string } | null }[];
};

/**
 * Tasks the caller can see (RLS decides), with view filters, search and paging.
 * createdBy limits the list to one creator; names fills in assignee names for
 * callers who cannot read profiles (chosen task assigners).
 */
export async function TaskTable({
  basePath,
  searchParams,
  createdBy,
  names: knownNames,
  splitFor,
}: {
  basePath: string;
  searchParams: Record<string, string | string[] | undefined>;
  createdBy?: string;
  names?: Record<string, string>;
  /** Show "Employee tasks" and "My tasks" tabs, where My tasks are the ones assigned to this person. */
  splitFor?: string;
}) {
  const view: View = typeof searchParams.view === "string" && searchParams.view in VIEWS ? (searchParams.view as View) : "open";
  const q = typeof searchParams.q === "string" ? searchParams.q.trim().slice(0, 80) : "";
  const status = typeof searchParams.status === "string" && (TASK_STATUSES as readonly string[]).includes(searchParams.status) ? searchParams.status : "";
  const page = Math.max(1, Number(searchParams.page) || 1);
  const scope = splitFor && searchParams.scope === "mine" ? "mine" : "team";
  const supabase = await createClient();
  let myTaskIds: string[] = [];
  if (splitFor) {
    const { data: mine, error: mineError } = await supabase.from("task_assignees").select("task_id").eq("user_id", splitFor);
    if (mineError) throw new Error(mineError.message);
    myTaskIds = (mine ?? []).map((r) => r.task_id as string);
  }

  let query = supabase
    .from("tasks")
    .select("id, title, status, priority, due_at, archived_at, companies(name), task_assignees(user_id, profiles!task_assignees_user_id_fkey(full_name, email))", { count: "exact" })
    .order("due_at", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (createdBy) query = query.eq("created_by", createdBy);
  if (splitFor && scope === "mine") query = query.in("id", myTaskIds.length ? myTaskIds : ["00000000-0000-0000-0000-000000000000"]);
  if (splitFor && scope === "team" && myTaskIds.length) query = query.not("id", "in", `(${myTaskIds.join(",")})`);
  if (view === "archived") query = query.not("archived_at", "is", null);
  else query = query.is("archived_at", null);
  if (view === "open") query = query.not("status", "in", "(completed,cancelled)");
  if (view === "review") query = query.eq("status", "submitted");
  if (view === "done") query = query.eq("status", "completed");
  if (view === "overdue") query = query.not("status", "in", "(completed,cancelled)").lt("due_at", new Date().toISOString());
  if (status) query = query.eq("status", status);
  if (q) query = query.ilike("title", `%${q.replace(/[%_]/g, " ")}%`);

  const { data, count, error } = await query;
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as Row[];
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const scopeParam: Record<string, string> = splitFor && scope === "mine" ? { scope } : {};
  const link = (params: Record<string, string>) => `${basePath}?${new URLSearchParams({ view, ...scopeParam, ...(q && { q }), ...(status && { status }), ...params })}`;

  return (
    <>
      {splitFor ? (
        <nav aria-label="Whose tasks" className="mb-4 grid grid-cols-2 gap-1 rounded-2xl border border-line bg-surface p-1 sm:inline-grid sm:w-auto">
          {([["team", "Employee tasks"], ["mine", "My tasks"]] as const).map(([key, label]) => (
            <Link
              key={key}
              href={key === "mine" ? `${basePath}?scope=mine` : basePath}
              aria-current={scope === key ? "page" : undefined}
              className={cn(
                "flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-medium",
                scope === key ? "bg-brand-600 text-white shadow-sm" : "text-ink-muted hover:bg-canvas hover:text-ink",
              )}
            >
              {label}
              {key === "mine" ? <span className={cn("rounded-full px-1.5 text-xs tabular-nums", scope === key ? "bg-white/20" : "bg-canvas")}>{myTaskIds.length}</span> : null}
            </Link>
          ))}
        </nav>
      ) : null}
      <nav aria-label="Task views" className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {(Object.keys(VIEWS) as View[]).map((v) => (
          <Link
            key={v}
            href={`${basePath}?${new URLSearchParams({ view: v, ...scopeParam })}`}
            aria-current={v === view ? "page" : undefined}
            className={v === view ? "shrink-0 rounded-full bg-ink px-3 py-1.5 text-sm font-medium text-white" : "shrink-0 rounded-full border border-line bg-surface px-3 py-1.5 text-sm text-ink-muted hover:text-ink"}
          >
            {VIEWS[v]}
          </Link>
        ))}
      </nav>
      <form className="mb-4 flex flex-col gap-2 sm:flex-row" role="search">
        <input type="hidden" name="view" value={view} />
        {scope === "mine" && splitFor ? <input type="hidden" name="scope" value="mine" /> : null}
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-subtle" aria-hidden />
          <Input name="q" defaultValue={q} placeholder="Search task titles" className="pl-9" aria-label="Search tasks" />
        </div>
        <Select name="status" defaultValue={status} aria-label="Filter by status" className="sm:w-48">
          <option value="">Any status</option>
          {TASK_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
        </Select>
        <Button type="submit" variant="secondary">Apply</Button>
      </form>
      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState title={q || status ? "No tasks match these filters" : `No ${VIEWS[view].toLowerCase()} tasks`} />
        ) : (
          <>
          <ul className="divide-y divide-line sm:hidden">
            {rows.map((r) => {
              const overdue = isPast(r.due_at) && !["completed", "cancelled"].includes(r.status);
              const names = r.task_assignees.map((a) => a.profiles?.full_name || a.profiles?.email || knownNames?.[a.user_id] || "Colleague");
              return (
                <li key={r.id}>
                  <Link href={`/tasks/${r.id}`} className="block px-4 py-3.5 active:bg-canvas">
                    <span className="flex items-start justify-between gap-3">
                      <span className="font-medium text-ink">{r.title}</span>
                      <Badge tone={STATUS_TONES[r.status]} className="shrink-0">{STATUS_LABELS[r.status]}</Badge>
                    </span>
                    <span className="mt-1 block text-xs text-ink-subtle">
                      {[r.companies?.name, names.length ? names.slice(0, 2).join(", ") + (names.length > 2 ? ` +${names.length - 2}` : "") : "Unassigned"].filter(Boolean).join(" · ")}
                    </span>
                    <span className="mt-1.5 flex items-center gap-2 text-xs">
                      <Badge tone={PRIORITY_TONES[r.priority]}>{PRIORITY_LABELS[r.priority]}</Badge>
                      <span className={overdue ? "font-medium text-danger-600" : "text-ink-muted"}>
                        {r.due_at ? `Due ${formatDateTime(r.due_at)}` : "No due date"}{overdue ? " · Overdue" : ""}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-canvas text-xs uppercase tracking-wide text-ink-subtle">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium">Task</th>
                  <th scope="col" className="px-5 py-3 font-medium">Assigned to</th>
                  <th scope="col" className="px-5 py-3 font-medium">Due</th>
                  <th scope="col" className="px-5 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => {
                  const overdue = isPast(r.due_at) && !["completed", "cancelled"].includes(r.status);
                  const names = r.task_assignees.map((a) => a.profiles?.full_name || a.profiles?.email || knownNames?.[a.user_id] || "Colleague");
                  return (
                    <tr key={r.id}>
                      <td className="px-5 py-3">
                        <Link href={`/tasks/${r.id}`} className="font-medium text-ink hover:underline">{r.title}</Link>
                        <span className="mt-0.5 flex items-center gap-2 text-xs text-ink-subtle">
                          {r.companies?.name}
                          <Badge tone={PRIORITY_TONES[r.priority]}>{PRIORITY_LABELS[r.priority]}</Badge>
                        </span>
                      </td>
                      <td className="px-5 py-3 text-ink-muted">{names.length ? names.slice(0, 3).join(", ") + (names.length > 3 ? ` +${names.length - 3}` : "") : "Unassigned"}</td>
                      <td className={cn("px-5 py-3 whitespace-nowrap", overdue ? "font-medium text-danger-600" : "text-ink-muted")}>
                        {r.due_at ? formatDateTime(r.due_at) : "—"}
                        {overdue ? <span className="block text-xs">Overdue</span> : null}
                      </td>
                      <td className="px-5 py-3"><Badge tone={STATUS_TONES[r.status]}>{STATUS_LABELS[r.status]}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
        <div className="flex items-center justify-between border-t border-line px-5 py-3 text-sm text-ink-muted">
          <span>{total} {total === 1 ? "task" : "tasks"}</span>
          <span className="flex items-center gap-3">
            {page > 1 ? <Link href={link({ page: String(page - 1) })} className="font-medium text-ink hover:underline">Previous</Link> : null}
            <span>Page {page} of {pages}</span>
            {page < pages ? <Link href={link({ page: String(page + 1) })} className="font-medium text-ink hover:underline">Next</Link> : null}
          </span>
        </div>
      </Card>
    </>
  );
}
