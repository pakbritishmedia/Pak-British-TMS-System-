import Link from "next/link";
import { DeleteTaskButton } from "@/components/admin/reset-controls";
import { notFound } from "next/navigation";
import { ArrowLeft, Download, Pencil } from "lucide-react";
import { z } from "zod";
import { AnyPortalShell, requirePortalUser } from "@/components/shell/any-portal-shell";
import { PageHeader } from "@/components/shell/portal-shell";
import { ArchiveButton, AttachmentUpload, CommentForm, RateTask, StatusActions } from "@/components/tasks/task-actions";
import { Stars } from "@/components/staff/star-rating";
import { loadSettings } from "@/lib/data/staff";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, isPast } from "@/lib/utils";
import { PRIORITY_LABELS, PRIORITY_TONES, STATUS_LABELS, STATUS_TONES, type TaskPriority, type TaskStatus } from "@/lib/validation/tasks";

export const metadata = { title: "Task" };

const EVENT_TEXT: Record<string, string> = {
  created: "created the task",
  edited: "edited the task",
  assigned: "assigned",
  unassigned: "removed",
  attachment: "attached",
  archived: "archived the task",
  restored: "restored the task",
  rated: "rated the work",
};

export default async function TaskPage({ params }: PageProps<"/tasks/[id]">) {
  const { ctx, role } = await requirePortalUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();

  const { data: access } = await supabase.rpc("my_task_access", { p_task: id });
  const can = (access ?? {}) as { view?: boolean; manage?: boolean; assignee?: boolean; work?: boolean };
  if (!can.view) notFound();

  const [task, assignees, comments, files, events, people, settings] = await Promise.all([
    supabase.from("tasks").select("*, companies(name), departments(name)").eq("id", id).single(),
    supabase.from("task_assignees").select("user_id").eq("task_id", id),
    supabase.from("task_comments").select("id, body, created_at, author_id").eq("task_id", id).order("created_at"),
    supabase.from("task_attachments").select("id, file_name, storage_path, size_bytes, created_at, uploaded_by").eq("task_id", id).order("created_at"),
    supabase.from("task_events").select("id, kind, from_status, to_status, detail, created_at, actor_id").eq("task_id", id).order("id", { ascending: false }).limit(100),
    supabase.rpc("task_people", { p_task: id }),
    loadSettings(supabase),
  ]);
  if (task.error || !task.data) notFound();
  const t = task.data as {
    title: string; description: string | null; status: TaskStatus; priority: TaskPriority; due_at: string | null;
    archived_at: string | null; completed_at: string | null; created_at: string; created_by: string;
    rating: number | null; rating_note: string | null; rated_by: string | null; rated_at: string | null;
    companies: { name: string } | null; departments: { name: string } | null;
  };
  const nameOf = new Map(((people.data ?? []) as { user_id: string; full_name: string }[]).map((p) => [p.user_id, p.full_name]));
  const who = (uid: string | null | undefined) => (uid && nameOf.get(uid)) || "Someone";
  const assigneeNames = (assignees.data ?? []).map((a) => who(a.user_id as string));
  const links = await Promise.all(
    (files.data ?? []).map(async (f) => {
      const { data } = await supabase.storage.from("task-attachments").createSignedUrl(f.storage_path, 300, { download: f.file_name });
      return { ...f, url: data?.signedUrl };
    }),
  );
  const overdue = isPast(t.due_at) && !["completed", "cancelled"].includes(t.status);
  const backHref = role === "employee" ? "/employee/tasks" : role === "hr" ? "/hr/tasks" : role === "super_admin" ? "/super-admin/tasks" : "/admin/tasks";

  return (
    <AnyPortalShell ctx={ctx} role={role}>
      <Link href={backHref} className="mb-3 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Tasks
      </Link>
      <PageHeader
        title={t.title}
        description={[t.companies?.name, t.departments?.name].filter(Boolean).join(" · ")}
        actions={
          (can.manage && !t.archived_at) || ctx.roles.includes("super_admin") ? (
            <div className="flex flex-wrap items-center gap-2">
              {can.manage && !t.archived_at ? (
                <Link href={`/tasks/${id}/edit`} className={buttonVariants({ variant: "secondary" })}>
                  <Pencil className="size-4" aria-hidden /> Edit
                </Link>
              ) : null}
              {ctx.roles.includes("super_admin") ? <DeleteTaskButton taskId={id} backHref={backHref} /> : null}
            </div>
          ) : null
        }
      />
      {t.archived_at ? <div className="mb-6"><Alert tone="info" title="This task is archived">It is read-only. An admin can restore it.</Alert></div> : null}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title="Details" />
            <div className="space-y-4 p-5">
              <div className="flex flex-wrap gap-2">
                <Badge tone={STATUS_TONES[t.status]}>{STATUS_LABELS[t.status]}</Badge>
                <Badge tone={PRIORITY_TONES[t.priority]}>{PRIORITY_LABELS[t.priority]} priority</Badge>
                {overdue ? <Badge tone="danger">Overdue</Badge> : null}
              </div>
              <p className="whitespace-pre-wrap text-sm text-ink">{t.description || <span className="text-ink-subtle">No description.</span>}</p>
              {!t.archived_at && (can.manage || can.assignee) ? (
                <div className="border-t border-line pt-4">
                  <StatusActions
                    taskId={id}
                    status={t.status}
                    manage={Boolean(can.manage)}
                    assignee={Boolean(can.assignee)}
                    ratingRequired={Boolean(settings?.task_rating_required && (ctx.roles.includes("super_admin") || settings?.admin_can_rate_tasks))}
                  />
                </div>
              ) : null}
            </div>
          </Card>
          {t.status === "completed" ? (
            <Card>
              <CardHeader title="Rating" />
              <div className="space-y-3 p-5 text-sm">
                {t.rating ? (
                  <>
                    <p className="flex items-center gap-3"><Stars value={t.rating} /> <span className="text-ink-muted">{t.rating}/5 from {who(t.rated_by)}{t.rated_at ? ` · ${formatDateTime(t.rated_at)}` : ""}</span></p>
                    {t.rating_note ? <p className="whitespace-pre-wrap text-ink">“{t.rating_note}”</p> : null}
                  </>
                ) : (
                  <p className="text-ink-subtle">Not rated yet.</p>
                )}
                {can.manage && !t.archived_at && !t.rating && (ctx.roles.includes("super_admin") || settings?.admin_can_rate_tasks) ? <RateTask taskId={id} /> : null}
              </div>
            </Card>
          ) : null}
          <Card>
            <CardHeader title={`Comments (${comments.data?.length ?? 0})`} />
            <div className="space-y-5 p-5">
              {(comments.data ?? []).map((c) => (
                <div key={c.id}>
                  <p className="text-sm font-medium text-ink">{who(c.author_id)} <span className="font-normal text-ink-subtle">· {formatDateTime(c.created_at)}</span></p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-ink-muted">{c.body}</p>
                </div>
              ))}
              {comments.data?.length ? null : <p className="text-sm text-ink-subtle">No comments yet.</p>}
              {can.work ? <div className="border-t border-line pt-4"><CommentForm taskId={id} /></div> : null}
            </div>
          </Card>
          <Card>
            <CardHeader title="Files" description="Download links expire after 5 minutes." />
            <div className="space-y-4 p-5">
              {links.length ? (
                <ul className="divide-y divide-line rounded-lg border border-line">
                  {links.map((f) => (
                    <li key={f.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-ink">{f.file_name}</span>
                        <span className="text-xs text-ink-subtle">{(f.size_bytes / 1024).toFixed(0)} KB · {who(f.uploaded_by)} · {formatDateTime(f.created_at)}</span>
                      </span>
                      {f.url ? (
                        <a href={f.url} className="inline-flex shrink-0 items-center gap-1 text-brand-700 hover:underline"><Download className="size-4" aria-hidden /> Download</a>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-ink-subtle">No files attached.</p>
              )}
              {can.work ? <AttachmentUpload taskId={id} /> : null}
            </div>
          </Card>
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Summary" />
            <dl className="grid grid-cols-3 gap-x-3 gap-y-3 p-5 text-sm">
              <dt className="text-ink-subtle">Assigned</dt>
              <dd className="col-span-2 text-ink">{assigneeNames.length ? assigneeNames.join(", ") : "Nobody yet"}</dd>
              <dt className="text-ink-subtle">Due</dt>
              <dd className={overdue ? "col-span-2 font-medium text-danger-600" : "col-span-2 text-ink"}>{t.due_at ? formatDateTime(t.due_at) : "No due date"}</dd>
              <dt className="text-ink-subtle">Created</dt>
              <dd className="col-span-2 text-ink">{formatDateTime(t.created_at)} by {who(t.created_by)}</dd>
              {t.completed_at ? (<><dt className="text-ink-subtle">Completed</dt><dd className="col-span-2 text-ink">{formatDateTime(t.completed_at)}</dd></>) : null}
            </dl>
            {can.manage ? <div className="border-t border-line p-5"><ArchiveButton taskId={id} archived={Boolean(t.archived_at)} /></div> : null}
          </Card>
          <Card>
            <CardHeader title="History" />
            <ol className="space-y-3 p-5 text-sm">
              {(events.data ?? []).map((e) => {
                const d = (e.detail ?? {}) as { user_id?: string; note?: string; file_name?: string; rating?: number };
                const text =
                  e.kind === "status"
                    ? `moved it to ${STATUS_LABELS[e.to_status as TaskStatus]}`
                    : `${EVENT_TEXT[e.kind] ?? e.kind}${d.user_id ? ` ${who(d.user_id)}` : ""}${d.file_name ? ` ${d.file_name}` : ""}${d.rating ? ` ${d.rating}/5` : ""}`;
                return (
                  <li key={e.id}>
                    <p className="text-ink"><span className="font-medium">{who(e.actor_id)}</span> {text}</p>
                    {d.note ? <p className="mt-0.5 text-ink-muted">“{d.note}”</p> : null}
                    <p className="text-xs text-ink-subtle">{formatDateTime(e.created_at)}</p>
                  </li>
                );
              })}
            </ol>
          </Card>
        </div>
      </div>
    </AnyPortalShell>
  );
}
