"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole, requireUser } from "@/lib/auth/context";
import { syncAttendanceSheet } from "@/lib/google-sheets";
import { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "../action-result";

// Every action re-checks permissions in the database function it calls.

const firstIssue = (e: z.ZodError) => e.issues[0]?.message ?? "Check the form.";
const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 09:00")
  .optional()
  .or(z.literal("").transform(() => undefined));
const days = z.array(z.number().int().min(1).max(7)).min(1, "Choose at least one working day").max(7);
const optionalUuid = z.uuid().optional().or(z.literal("").transform(() => undefined));
const note = z.string().trim().max(1000).optional();

/** Mirror attendance to Google Sheets after the response is sent, when it is set up. */
function queueSheetSync() {
  after(async () => {
    try {
      await syncAttendanceSheet();
    } catch (error) {
      console.error("Google Sheets sync failed:", (error as Error).message);
    }
  });
}

// ------------------------------------------------------------------ positions
const positionSchema = z
  .object({
    id: optionalUuid,
    userId: z.uuid(),
    companyId: z.uuid({ message: "Choose a company" }),
    departmentId: optionalUuid,
    designation: z.string().trim().min(2, "Enter the position, e.g. HR Officer").max(120),
    isPrimary: z.boolean().default(false),
    reportsTo: optionalUuid,
    workStart: time,
    workEnd: time,
    workDays: days,
    graceMinutes: z.coerce.number().int().min(0).max(180).default(15),
  })
  .refine((v) => Boolean(v.workStart) === Boolean(v.workEnd), { message: "Enter both start and end time, or leave both empty", path: ["workEnd"] })
  .refine((v) => !v.workStart || v.workStart !== v.workEnd, { message: "Start and end time cannot be the same", path: ["workEnd"] });

export async function savePosition(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = positionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_assignment", {
    p_id: v.id ?? null,
    p_user: v.userId,
    p_company: v.companyId,
    p_department: v.departmentId ?? null,
    p_designation: v.designation,
    p_is_primary: v.isPrimary,
    p_reports_to: v.reportsTo ?? null,
    p_work_start: v.workStart ?? null,
    p_work_end: v.workEnd ?? null,
    p_work_days: v.workDays,
    p_grace_minutes: v.graceMinutes,
  });
  if (error) {
    if (error.code === "23505") return { ok: false, error: "They already hold this position in that company." };
    return { ok: false, error: friendlyError(error) };
  }
  revalidatePath("/", "layout");
  return { ok: true, message: v.id ? "Position updated." : "Position added." };
}

export async function endPosition(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = z.object({ id: z.uuid() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("end_assignment", { p_id: parsed.data.id });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/", "layout");
  return { ok: true, message: "Position ended." };
}

export async function setStaffCompanies(input: unknown): Promise<ActionResult> {
  await requireRole("super_admin");
  const parsed = z
    .object({ userId: z.uuid(), kind: z.enum(["hr", "admin"]), companyIds: z.array(z.uuid()).max(100) })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const { userId, kind, companyIds } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc(kind === "hr" ? "set_hr_companies" : "set_admin_companies", { p_user: userId, p_companies: companyIds });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/", "layout");
  return { ok: true, message: "Companies saved." };
}

// ----------------------------------------------------------------- attendance
export async function checkIn(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = z.object({ note }).safeParse(input ?? {});
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase.rpc("check_in", { p_note: parsed.data.note || null });
  if (error) return { ok: false, error: friendlyError(error) };
  queueSheetSync();
  revalidatePath("/attendance");
  return { ok: true, message: "Checked in." };
}

export async function checkOut(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = z.object({ note }).safeParse(input ?? {});
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase.rpc("check_out", { p_note: parsed.data.note || null });
  if (error) return { ok: false, error: friendlyError(error) };
  queueSheetSync();
  revalidatePath("/attendance");
  return { ok: true, message: "Checked out. Your day was sent for review." };
}

export async function reviewAttendance(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = z
    .object({
      id: z.uuid(),
      decision: z.enum(["approved", "flagged"]),
      behaviour: z.number().int().min(1).max(5).optional(),
      note,
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("review_attendance", {
    p_id: v.id,
    p_decision: v.decision,
    p_behaviour: v.behaviour ?? null,
    p_note: v.note || null,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  queueSheetSync();
  revalidatePath("/attendance/review");
  return { ok: true, message: v.decision === "approved" ? "Approved." : "Flagged." };
}

// --------------------------------------------------------------------- tasks
export async function approveTask(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = z
    .object({ taskId: z.uuid(), rating: z.number().int().min(1).max(5).optional(), note })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("approve_task", { p_task: v.taskId, p_rating: v.rating ?? null, p_note: v.note || null });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/", "layout");
  return { ok: true, message: "Task approved." };
}

export async function rateTask(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = z.object({ taskId: z.uuid(), rating: z.number().int().min(1).max(5), note }).safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase.rpc("rate_task", { p_task: parsed.data.taskId, p_rating: parsed.data.rating, p_note: parsed.data.note || null });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/tasks/${parsed.data.taskId}`);
  return { ok: true, message: "Rating saved." };
}

// ------------------------------------------------------------------ settings
const settingsSchema = z
  .object({
    defaultWorkStart: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 09:00"),
    defaultWorkEnd: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 17:00"),
    defaultWorkDays: days,
    defaultGraceMinutes: z.coerce.number().int().min(0).max(180),
    attendanceReviewRequired: z.boolean(),
    lateNoteRequired: z.boolean(),
    taskRatingRequired: z.boolean(),
    adminCanInviteEmployees: z.boolean(),
    adminCanEditEmployees: z.boolean(),
    adminCanSuspendEmployees: z.boolean(),
    adminCanRateTasks: z.boolean(),
    employeesSeePerformance: z.boolean(),
    googleSheetId: z
      .string()
      .trim()
      .max(100)
      .regex(/^([A-Za-z0-9_-]{20,100})?$/, "Paste only the ID part of the sheet link")
      .optional(),
    googleSyncEnabled: z.boolean(),
  })
  .refine((v) => v.defaultWorkStart !== v.defaultWorkEnd, { message: "Start and end time cannot be the same", path: ["defaultWorkEnd"] });

export async function updateAppSettings(input: unknown): Promise<ActionResult> {
  await requireRole("super_admin");
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_app_settings", {
    p: {
      default_work_start: v.defaultWorkStart,
      default_work_end: v.defaultWorkEnd,
      default_work_days: v.defaultWorkDays,
      default_grace_minutes: v.defaultGraceMinutes,
      attendance_review_required: v.attendanceReviewRequired,
      late_note_required: v.lateNoteRequired,
      task_rating_required: v.taskRatingRequired,
      admin_can_invite_employees: v.adminCanInviteEmployees,
      admin_can_edit_employees: v.adminCanEditEmployees,
      admin_can_suspend_employees: v.adminCanSuspendEmployees,
      admin_can_rate_tasks: v.adminCanRateTasks,
      employees_see_performance: v.employeesSeePerformance,
      google_sheet_id: v.googleSheetId ?? "",
      google_sync_enabled: v.googleSyncEnabled,
    },
  });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/", "layout");
  return { ok: true, message: "Settings saved." };
}

const companySettingsSchema = z
  .object({
    companyId: z.uuid(),
    workStart: time,
    workEnd: time,
    workDays: z.array(z.number().int().min(1).max(7)).max(7),
    graceMinutes: z.union([z.coerce.number().int().min(0).max(180), z.literal("").transform(() => undefined)]).optional(),
    defaultReviewer: optionalUuid,
  })
  .refine((v) => Boolean(v.workStart) === Boolean(v.workEnd), { message: "Enter both start and end time, or leave both empty", path: ["workEnd"] });

export async function updateCompanySettings(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = companySettingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_company_settings", {
    p_company: v.companyId,
    p_work_start: v.workStart ?? null,
    p_work_end: v.workEnd ?? null,
    p_work_days: v.workDays,
    p_grace_minutes: v.graceMinutes ?? null,
    p_default_reviewer: v.defaultReviewer ?? null,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/", "layout");
  return { ok: true, message: "Company settings saved." };
}

export async function syncSheetNow(): Promise<ActionResult> {
  await requireRole("super_admin");
  try {
    const r = await syncAttendanceSheet();
    if (!r.ran) return { ok: false, error: r.reason };
    return { ok: true, message: `Google Sheet updated with ${r.rows} attendance rows.` };
  } catch (error) {
    return { ok: false, error: `Google Sheets refused the update: ${(error as Error).message}` };
  }
}

// ------------------------------------------------------------------- tickets
const ticketSchema = z.object({
  category: z.enum(["it", "hr", "payroll", "facilities", "work", "other"], { message: "Choose a category" }),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
  companyId: optionalUuid,
  subject: z.string().trim().min(3, "Write a short subject").max(200),
  description: z.string().trim().min(3, "Describe the issue").max(5000),
});

export async function createTicket(input: unknown): Promise<ActionResult<{ id: string }>> {
  await requireUser();
  const parsed = ticketSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const v = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_ticket", {
    p_category: v.category,
    p_subject: v.subject,
    p_description: v.description,
    p_priority: v.priority,
    p_company: v.companyId ?? null,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/tickets");
  return { ok: true, data: { id: data as string }, message: "Ticket raised." };
}

export async function replyTicket(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = z.object({ ticketId: z.uuid(), body: z.string().trim().min(1, "Write a reply").max(5000) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase.rpc("reply_ticket", { p_ticket: parsed.data.ticketId, p_body: parsed.data.body });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/tickets/${parsed.data.ticketId}`);
  return { ok: true };
}

export async function setTicketStatus(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = z.object({ ticketId: z.uuid(), status: z.enum(["open", "in_progress", "resolved", "closed"]) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_ticket_status", { p_ticket: parsed.data.ticketId, p_status: parsed.data.status });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/tickets", "layout");
  return { ok: true };
}
