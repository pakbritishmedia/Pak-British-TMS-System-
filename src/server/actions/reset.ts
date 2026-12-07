"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/context";
import { appUrl } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "../action-result";

// Every action here is Super Admin only. requireRole checks it on the server,
// and each database function checks it again before changing anything.

type Files = Record<string, string[] | undefined>;

/** Removes files the database no longer points to. Best effort: a leftover file is harmless. */
async function removeFiles(files: Files | undefined) {
  const buckets = Object.entries(files ?? {}).filter(([, paths]) => paths && paths.length);
  if (!buckets.length) return;
  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return;
  }
  for (const [bucket, paths] of buckets) {
    for (let i = 0; i < paths!.length; i += 100) {
      await admin.storage.from(bucket).remove(paths!.slice(i, i + 100));
    }
  }
}

const factorySchema = z.object({ confirm: z.literal("RESET EVERYTHING", { error: "Type RESET EVERYTHING to confirm." }) });

/** Deletes every company, every account except Super Admins, and all work data. Settings go back to defaults. */
export async function factoryReset(input: unknown): Promise<ActionResult> {
  await requireRole("super_admin");
  const parsed = factorySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Type RESET EVERYTHING to confirm." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("super_admin_factory_reset", { p_confirm: parsed.data.confirm });
  if (error) return { ok: false, error: friendlyError(error) };
  const result = data as { counts: Record<string, number>; files: Files };
  await removeFiles(result.files);
  revalidatePath("/", "layout");
  const c = result.counts;
  return {
    ok: true,
    message: `Reset complete. Removed ${c.people} accounts, ${c.companies} companies, ${c.tasks} tasks and ${c.attendance_days} attendance days. Only Super Admins remain.`,
  };
}

const personSchema = z.object({ userId: z.uuid(), confirm: z.string().trim().min(1, "Type their email address to confirm.") });

/**
 * Resets one person: deletes their tasks, attendance, notes and tickets, signs them out everywhere,
 * clears their app PIN and phone notifications, replaces their password and emails a set-password link.
 */
export async function resetPerson(input: unknown): Promise<ActionResult> {
  const ctx = await requireRole("super_admin");
  const parsed = personSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form." };
  if (parsed.data.userId === ctx.userId) return { ok: false, error: "You cannot reset your own account." };

  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("account_status").eq("id", parsed.data.userId).maybeSingle();
  if (!profile) return { ok: false, error: "Account not found." };

  const { data, error } = await supabase.rpc("super_admin_reset_person", { p_user: parsed.data.userId, p_confirm: parsed.data.confirm });
  if (error) return { ok: false, error: friendlyError(error) };
  const result = data as { counts: Record<string, number>; files: Files; email: string };
  await removeFiles(result.files);
  revalidatePath("/", "layout");

  // A fresh login: the old password stops working and they choose a new one from the email.
  const redirectTo = `${appUrl()}/auth/confirm?next=/set-password`;
  let emailNote: string;
  try {
    const admin = createAdminClient();
    if (profile.account_status === "invited") {
      const { error: e } = await admin.auth.admin.inviteUserByEmail(result.email, { redirectTo });
      if (e) throw e;
    } else {
      const { error: e1 } = await admin.auth.admin.updateUserById(parsed.data.userId, { password: randomBytes(24).toString("base64url") });
      if (e1) throw e1;
      const { error: e2 } = await supabase.auth.resetPasswordForEmail(result.email, { redirectTo });
      if (e2) throw e2;
    }
    emailNote = `A set-password link was emailed to ${result.email}.`;
  } catch (e) {
    emailNote = `Their data was cleared, but the set-password email could not be sent (${(e as Error).message}). Set a password for them below instead.`;
  }
  const c = result.counts;
  return {
    ok: true,
    message: `Reset done. Deleted ${c.tasks_created} tasks they created, ${c.attendance_days} attendance days, ${c.tickets} tickets and ${c.notes} notes, and removed them from ${c.tasks_assigned} tasks. They are signed out everywhere. ${emailNote}`,
  };
}

/** Deletes one task, with its comments, files and history. */
export async function deleteTaskForever(input: unknown): Promise<ActionResult> {
  await requireRole("super_admin");
  const parsed = z.object({ taskId: z.uuid() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Unknown task." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("super_admin_delete_task", { p_task: parsed.data.taskId });
  if (error) return { ok: false, error: friendlyError(error) };
  await removeFiles((data as { files: Files }).files);
  revalidatePath("/", "layout");
  return { ok: true, message: "Task deleted." };
}

const attendanceEditSchema = z
  .object({
    id: z.uuid(),
    checkIn: z.iso.datetime({ offset: true, error: "Enter the check-in time." }),
    checkOut: z.iso.datetime({ offset: true }).nullable(),
    status: z.enum(["open", "submitted", "approved", "flagged"]),
    note: z.string().trim().max(1000).optional(),
  })
  .refine((v) => !v.checkOut || new Date(v.checkOut) > new Date(v.checkIn), { message: "Check-out must be after check-in.", path: ["checkOut"] });

/** Corrects one attendance day: times, status and an optional note. */
export async function editAttendance(input: unknown): Promise<ActionResult> {
  await requireRole("super_admin");
  const parsed = attendanceEditSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the times." };
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("super_admin_edit_attendance", {
    p_id: v.id,
    p_check_in: v.checkIn,
    p_check_out: v.checkOut,
    p_status: v.status,
    p_note: v.note ?? null,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/", "layout");
  return { ok: true, message: "Attendance updated." };
}

/** Deletes one attendance day. */
export async function deleteAttendance(input: unknown): Promise<ActionResult> {
  await requireRole("super_admin");
  const parsed = z.object({ id: z.uuid() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Unknown record." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("super_admin_delete_attendance", { p_id: parsed.data.id });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/", "layout");
  return { ok: true, message: "Attendance day deleted." };
}
