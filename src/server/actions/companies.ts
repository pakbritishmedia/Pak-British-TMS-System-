"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { companySchema, departmentSchema } from "@/lib/validation/people";
import { friendlyError, type ActionResult } from "../action-result";

const toRow = (v: z.infer<typeof companySchema>) => ({
  name: v.name,
  code: v.code ?? null,
  legal_name: v.legalName ?? null,
  email: v.email ?? null,
  phone: v.phone ?? null,
  address: v.address ?? null,
  timezone: v.timezone,
});

export async function createCompany(input: unknown): Promise<ActionResult<{ id: string }>> {
  const ctx = await requireRole("super_admin");
  const parsed = companySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("companies")
    .insert({ ...toRow(parsed.data), created_by: ctx.userId })
    .select("id")
    .single();
  if (error) return { ok: false, error: error.code === "23505" ? "A company with this name or code already exists." : friendlyError(error) };
  revalidatePath("/super-admin/companies");
  return { ok: true, data: { id: data.id as string }, message: "Company created." };
}

export async function updateCompany(id: string, input: unknown): Promise<ActionResult> {
  await requireRole("super_admin");
  const parsed = companySchema.safeParse(input);
  if (!parsed.success || !z.uuid().safeParse(id).success) return { ok: false, error: "Check the form." };
  const supabase = await createClient();
  const { error } = await supabase.from("companies").update(toRow(parsed.data)).eq("id", id);
  if (error) return { ok: false, error: error.code === "23505" ? "A company with this name or code already exists." : friendlyError(error) };
  revalidatePath(`/super-admin/companies/${id}`);
  return { ok: true, message: "Saved." };
}

export async function setCompanyStatus(id: string, status: "active" | "suspended" | "archived"): Promise<ActionResult> {
  await requireRole("super_admin");
  if (!z.uuid().safeParse(id).success || !["active", "suspended", "archived"].includes(status)) return { ok: false, error: "Invalid request." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("companies")
    .update({ status, archived_at: status === "archived" ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/super-admin/companies/${id}`);
  revalidatePath("/super-admin/companies");
  return { ok: true, message: status === "active" ? "Company is active." : `Company ${status}. Its records are kept.` };
}

export async function addDepartment(input: unknown): Promise<ActionResult> {
  await requireRole("super_admin");
  const parsed = departmentSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("departments")
    .insert({ company_id: parsed.data.companyId, name: parsed.data.name, code: parsed.data.code ?? null });
  if (error) return { ok: false, error: error.code === "23505" ? "This company already has a department with that name." : friendlyError(error) };
  revalidatePath(`/super-admin/companies/${parsed.data.companyId}`);
  return { ok: true, message: "Department added." };
}

/** Makes someone the Company Head. They must already hold the Admin role. */
export async function assignCompanyHead(companyId: string, userId: string): Promise<ActionResult> {
  await requireRole("super_admin");
  if (!z.uuid().safeParse(companyId).success || !z.uuid().safeParse(userId).success) return { ok: false, error: "Invalid request." };
  const supabase = await createClient();
  const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin");
  if (!roles?.length) return { ok: false, error: "Only people with the Admin role can be Company Head." };
  const today = new Date().toISOString().slice(0, 10);
  const { error: endError } = await supabase
    .from("company_heads")
    .update({ is_current: false, end_date: today })
    .eq("company_id", companyId)
    .eq("is_current", true);
  if (endError) return { ok: false, error: friendlyError(endError) };
  const { error } = await supabase.from("company_heads").insert({ company_id: companyId, user_id: userId });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/super-admin/companies/${companyId}`);
  return { ok: true, message: "Company Head updated." };
}
