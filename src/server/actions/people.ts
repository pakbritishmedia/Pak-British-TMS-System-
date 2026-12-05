"use server";

import { revalidatePath } from "next/cache";
import { requireRole, requireUser } from "@/lib/auth/context";
import { appUrl } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { adminPasswordSchema, personEditSchema, inviteSchema, registrationDraftSchema, registrationSchema, reviewSchema, DOCUMENT_TYPES, ALLOWED_UPLOAD_TYPES, MAX_UPLOAD_BYTES } from "@/lib/validation/people";
import { friendlyError, type ActionResult } from "../action-result";
import { z } from "zod";

/**
 * Invites a person and sets up their role and company placement.
 * Permission is checked here first, then again by provision_account() in the database.
 */
export async function inviteAccount(input: unknown): Promise<ActionResult> {
  const ctx = await requireUser();
  const parsed = inviteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form." };
  const v = parsed.data;

  const isSuper = ctx.roles.includes("super_admin");
  if ((v.role === "admin" || v.role === "hr") && !isSuper) {
    return { ok: false, error: "Only a Super Admin can create Admin or HR accounts." };
  }
  if (v.role === "employee" && !isSuper && !(v.companyId && ctx.adminCompanyIds.includes(v.companyId))) {
    return { ok: false, error: "You can only add employees to companies you administer." };
  }
  if (!isSuper) {
    const { data: settings } = await (await createClient()).from("app_settings").select("admin_can_invite_employees").maybeSingle();
    if (!settings?.admin_can_invite_employees) {
      return { ok: false, error: "Adding employees is turned off for Admins. Ask a Super Admin." };
    }
  }

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return { ok: false, error: "Invitations are not configured yet: SUPABASE_SECRET_KEY is missing on the server." };
  }

  // Check the unique fields first so the person gets a clear message instead of a
  // generic "Database error creating new user" from Supabase Auth.
  const clash = await findClash(admin, v.email, v.employeeCode, v.username);
  if (clash) return { ok: false, error: clash };

  const metadata = { full_name: v.fullName, employee_code: v.employeeCode, username: v.username };
  const created =
    v.access === "password"
      ? await admin.auth.admin.createUser({ email: v.email, password: v.password, email_confirm: true, user_metadata: metadata })
      : await admin.auth.admin.inviteUserByEmail(v.email, {
          data: metadata,
          redirectTo: `${appUrl()}/auth/confirm?next=/set-password`,
        });
  const invited = created.data;
  const inviteError = created.error;
  if (inviteError || !invited.user) {
    const msg = inviteError?.message ?? "";
    if (/already been registered|already registered|exists/i.test(msg)) return { ok: false, error: "An account with this email already exists." };
    return { ok: false, error: `Creating the account failed: ${msg}. Check that the email, employee ID and username are not already used.` };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("provision_account", {
    p_user: invited.user.id,
    p_role: v.role,
    p_company: v.role === "hr" && v.hrScope === "central" ? null : v.companyId,
    p_department: v.departmentId ?? null,
    p_designation: v.designation ?? null,
    p_employee_code: v.employeeCode ?? null,
    p_username: v.username ?? null,
    p_full_name: v.fullName,
    p_employment_type: v.employmentType,
    p_joining_date: v.joiningDate ?? null,
    p_hr_company: v.role === "hr" && v.hrScope === "company" ? v.companyId : null,
  });
  if (error) return { ok: false, error: `The account was created, but setting it up failed: ${friendlyError(error)}` };

  revalidatePath("/", "layout");
  return {
    ok: true,
    message:
      v.access === "password"
        ? `Account created. ${v.email} can sign in now with the password you set${v.username ? ` (or the username ${v.username})` : ""}.`
        : `Invitation sent to ${v.email}.`,
  };
}

export async function saveRegistrationDraft(input: unknown): Promise<ActionResult> {
  await requireRole("employee");
  const parsed = registrationDraftSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_registration", { p: parsed.data });
  if (error) return { ok: false, error: friendlyError(error) };
  return { ok: true, message: "Draft saved." };
}

export async function submitRegistration(input: unknown): Promise<ActionResult> {
  await requireRole("employee");
  const parsed = registrationSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form." };
  const supabase = await createClient();
  const saved = await supabase.rpc("save_registration", { p: parsed.data });
  if (saved.error) return { ok: false, error: friendlyError(saved.error) };
  const { error } = await supabase.rpc("submit_registration");
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/onboarding");
  return { ok: true, message: "Submitted. HR has been notified." };
}

const documentSchema = z.object({
  docType: z.enum(DOCUMENT_TYPES),
  path: z.string().min(10).max(300),
  mimeType: z.string().refine((m) => ALLOWED_UPLOAD_TYPES.includes(m), "Unsupported file type"),
  size: z.number().int().positive().max(MAX_UPLOAD_BYTES, "Files must be 5 MB or smaller"),
});

export async function recordDocument(input: unknown): Promise<ActionResult> {
  await requireRole("employee");
  const parsed = documentSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid file." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("register_document", {
    p_doc_type: parsed.data.docType,
    p_path: parsed.data.path,
    p_mime: parsed.data.mimeType,
    p_size: parsed.data.size,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/onboarding");
  return { ok: true };
}

export async function reviewRegistration(input: unknown): Promise<ActionResult> {
  const ctx = await requireUser();
  if (!ctx.roles.includes("hr") && !ctx.roles.includes("super_admin")) return { ok: false, error: "Only HR can verify registrations." };
  const parsed = reviewSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("review_registration", {
    p_user: parsed.data.userId,
    p_decision: parsed.data.decision,
    p_comment: parsed.data.comment ?? null,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/", "layout");
  return { ok: true, message: parsed.data.decision === "approved" ? "Registration approved." : "Returned for corrections." };
}

export async function markAllNotificationsRead(): Promise<void> {
  await requireUser();
  const supabase = await createClient();
  await supabase.rpc("mark_notifications_read", { p_ids: null });
  revalidatePath("/", "layout");
}

/** Super Admin only: edits a person's account details (the database checks the role again). */
export async function updatePerson(input: unknown): Promise<ActionResult> {
  await requireUser(); // admin_update_person allows Super Admin, and Admins for their employees when settings allow
  const parsed = personEditSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form." };
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_update_person", {
    p_user: v.userId,
    p_full_name: v.fullName,
    p_email: v.email,
    p_username: v.username ?? null,
    p_employee_code: v.employeeCode ?? null,
    p_phone: v.phone ?? null,
    p_account_status: v.accountStatus,
    p_company: v.companyId ?? null,
    p_department: v.departmentId ?? null,
    p_designation: v.designation ?? null,
    p_employment_type: v.employmentType ?? null,
    p_joining_date: v.joiningDate ?? null,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/", "layout");
  return { ok: true, message: "Changes saved." };
}

/**
 * Super Admin only: sends a fresh invitation email to someone who has not signed in yet
 * (for example when the first link expired or was opened on the wrong address).
 */
export async function resendInvitation(input: unknown): Promise<ActionResult> {
  await requireRole("super_admin");
  const parsed = z.object({ userId: z.uuid() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Unknown account." };

  const supabase = await createClient();
  const { data: profile, error: readError } = await supabase
    .from("profiles")
    .select("email, account_status")
    .eq("id", parsed.data.userId)
    .maybeSingle();
  if (readError || !profile) return { ok: false, error: "Account not found." };
  if (profile.account_status !== "invited") {
    return { ok: false, error: "This person has already signed in. They can use Forgot password instead." };
  }

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return { ok: false, error: "Invitations are not configured yet: SUPABASE_SECRET_KEY is missing on the server." };
  }
  const { error } = await admin.auth.admin.inviteUserByEmail(profile.email, {
    redirectTo: `${appUrl()}/auth/confirm?next=/set-password`,
  });
  if (error) return { ok: false, error: `The invitation could not be sent: ${error.message}` };
  return { ok: true, message: `A new invitation was sent to ${profile.email}. Older links no longer work.` };
}

/** Super Admin only: sets a new password for someone else's account (no email is sent). */
export async function setUserPassword(input: unknown): Promise<ActionResult> {
  const ctx = await requireRole("super_admin");
  const parsed = adminPasswordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the password." };
  if (parsed.data.userId === ctx.userId) return { ok: false, error: "Change your own password under My account." };

  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("id").eq("id", parsed.data.userId).maybeSingle();
  if (!profile) return { ok: false, error: "Account not found." };

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return { ok: false, error: "Password changes are not configured yet: SUPABASE_SECRET_KEY is missing on the server." };
  }
  const { error } = await admin.auth.admin.updateUserById(parsed.data.userId, { password: parsed.data.password, email_confirm: true });
  if (error) return { ok: false, error: `The password could not be changed: ${error.message}` };
  await admin.rpc("log_audit_event", {
    p_actor: ctx.userId,
    p_action: "password_set_by_admin",
    p_entity_type: "profiles",
    p_entity_id: parsed.data.userId,
  });
  return { ok: true, message: "Password changed. Share it with them privately and ask them to change it under My account." };
}

/** Returns a message when the email, employee ID or username is already taken by another account. */
async function findClash(
  admin: ReturnType<typeof createAdminClient>,
  email: string,
  employeeCode?: string,
  username?: string,
): Promise<string | null> {
  const checks: [string, string | undefined, string][] = [
    ["email", email, "An account with this email already exists."],
    ["employee_code", employeeCode, `Employee ID ${employeeCode} is already used by another person. Choose a different one.`],
    ["username", username, `The username ${username} is already taken. Choose a different one.`],
  ];
  for (const [column, value, message] of checks) {
    if (!value) continue;
    // citext columns compare case-insensitively.
    const { data } = await admin.from("profiles").select("full_name").eq(column, value).limit(1);
    if (data && data.length) return message;
  }
  return null;
}
