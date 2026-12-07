"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { MAX_TASK_FILE_BYTES, commentSchema, pktToIso, statusChangeSchema, taskSchema, taskUpdateSchema } from "@/lib/validation/tasks";
import { friendlyError, type ActionResult } from "../action-result";

const firstIssue = (e: z.ZodError) => e.issues[0]?.message ?? "Check the form.";

// Every action below re-checks permissions in the database RPC it calls.

export async function createTask(input: unknown): Promise<ActionResult<{ id: string }>> {
  await requireUser();
  const parsed = taskSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const v = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_task", {
    p_company: v.companyId,
    p_department: v.departmentId ?? null,
    p_title: v.title,
    p_description: v.description ?? null,
    p_priority: v.priority,
    p_due_at: pktToIso(v.dueAt),
    p_assignees: v.assignees,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/", "layout");
  return { ok: true, data: { id: data as string }, message: "Task created." };
}

export async function updateTask(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = taskUpdateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_task", {
    p_task: v.taskId,
    p_title: v.title,
    p_description: v.description ?? null,
    p_priority: v.priority,
    p_due_at: pktToIso(v.dueAt),
    p_assignees: v.assignees,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/", "layout");
  return { ok: true, message: "Task updated." };
}

export async function changeTaskStatus(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = statusChangeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase.rpc("change_task_status", {
    p_task: parsed.data.taskId,
    p_status: parsed.data.status,
    p_note: parsed.data.note ?? null,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function reorderMyTasks(ids: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = z.array(z.uuid()).max(500).safeParse(ids);
  if (!parsed.success) return { ok: false, error: "Invalid order." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("reorder_my_tasks", { p_task_ids: parsed.data });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/employee/tasks");
  return { ok: true };
}

export async function addTaskComment(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = commentSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_task_comment", { p_task: parsed.data.taskId, p_body: parsed.data.body });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/tasks/${parsed.data.taskId}`);
  return { ok: true };
}

const attachmentSchema = z.object({
  taskId: z.uuid(),
  path: z.string().min(40).max(400),
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().max(200).default("application/octet-stream"),
  size: z.number().int().positive().max(MAX_TASK_FILE_BYTES, "Files must be 10 MB or smaller"),
});

export async function recordTaskAttachment(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = attachmentSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("register_task_attachment", {
    p_task: v.taskId,
    p_path: v.path,
    p_name: v.fileName,
    p_mime: v.mimeType || "application/octet-stream",
    p_size: v.size,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/tasks/${v.taskId}`);
  return { ok: true };
}

export async function setTaskArchived(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = z.object({ taskId: z.uuid(), archived: z.boolean() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_task_archived", { p_task: parsed.data.taskId, p_archived: parsed.data.archived });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/", "layout");
  return { ok: true, message: parsed.data.archived ? "Task archived." : "Task restored." };
}

const delegateSchema = z.object({ userId: z.uuid(), companyId: z.uuid(), allowed: z.boolean() });

/** Super Admin or a company's Admin chooses who may assign tasks there (the RPC checks this). */
export async function setTaskDelegate(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = delegateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Choose a person and a company." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_task_delegate", {
    p_user: parsed.data.userId,
    p_company: parsed.data.companyId,
    p_allowed: parsed.data.allowed,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/", "layout");
  return { ok: true, message: parsed.data.allowed ? "They can now assign tasks." : "They can no longer assign tasks." };
}
