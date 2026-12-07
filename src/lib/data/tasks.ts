import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CompanyOption } from "@/components/forms/invite-form";

export type AssigneeOption = { id: string; name: string; companyId: string; departmentId: string | null };

/**
 * People who can be given tasks in the given companies (RLS applies): everyone with an
 * active position there (employees, HR, staff with several positions). Admins are
 * included only for a Super Admin, who is the only one allowed to assign them tasks.
 */
export async function assignableEmployees(supabase: SupabaseClient, companyIds: string[], includeAdmins = false): Promise<AssigneeOption[]> {
  if (!companyIds.length) return [];
  const { data, error } = await supabase
    .from("company_assignments")
    .select("user_id, company_id, department_id, profiles!company_assignments_user_id_fkey!inner(full_name, email, employee_code, account_status)")
    .in("company_id", companyIds)
    .eq("status", "active")
    .in("profiles.account_status", ["invited", "active"]);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as {
    user_id: string; company_id: string; department_id: string | null;
    profiles: { full_name: string; email: string; employee_code: string | null };
  }[];
  const ids = [...new Set(rows.map((r) => r.user_id))];
  const roles = ids.length ? await supabase.from("user_roles").select("user_id").eq("role", "admin").in("user_id", ids) : { data: [], error: null };
  if (roles.error) throw new Error(roles.error.message);
  const admins = new Set((roles.data ?? []).map((r) => r.user_id as string));
  const seen = new Set<string>();
  const out: AssigneeOption[] = [];
  for (const r of rows) {
    if (admins.has(r.user_id) && !includeAdmins) continue;
    const key = `${r.user_id}:${r.company_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: r.user_id,
      name: [r.profiles.full_name || r.profiles.email, r.profiles.employee_code].filter(Boolean).join(" · ") + (admins.has(r.user_id) ? " (Admin)" : ""),
      companyId: r.company_id,
      departmentId: r.department_id,
    });
  }
  if (includeAdmins) {
    const scope = await supabase
      .from("admin_assignments")
      .select("admin_id, company_id, profiles!admin_assignments_admin_id_fkey!inner(full_name, email, employee_code, account_status)")
      .in("company_id", companyIds)
      .eq("status", "active")
      .eq("profiles.account_status", "active");
    for (const a of (scope.data ?? []) as unknown as { admin_id: string; company_id: string; profiles: { full_name: string; email: string; employee_code: string | null } }[]) {
      const key = `${a.admin_id}:${a.company_id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        id: a.admin_id,
        name: [a.profiles.full_name || a.profiles.email, a.profiles.employee_code].filter(Boolean).join(" · ") + " (Admin)",
        companyId: a.company_id,
        departmentId: null,
      });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Companies where the caller has been chosen to assign tasks (empty for everyone else). */
export async function delegateCompanies(supabase: SupabaseClient): Promise<CompanyOption[]> {
  const { data, error } = await supabase.rpc("delegate_companies");
  if (error) throw new Error(error.message);
  const map = new Map<string, CompanyOption>();
  for (const r of (data ?? []) as { company_id: string; company_name: string; department_id: string | null; department_name: string | null }[]) {
    const c = map.get(r.company_id) ?? { id: r.company_id, name: r.company_name, departments: [] };
    if (r.department_id && r.department_name) c.departments.push({ id: r.department_id, name: r.department_name });
    map.set(r.company_id, c);
  }
  return [...map.values()];
}

/** Colleagues an assigner may give tasks to (never Admins), optionally limited to companies. */
export async function delegateAssignablePeople(supabase: SupabaseClient, companyIds?: string[]): Promise<AssigneeOption[]> {
  const { data, error } = await supabase.rpc("delegate_assignable_people");
  if (error) throw new Error(error.message);
  return ((data ?? []) as { user_id: string; company_id: string; department_id: string | null; full_name: string; employee_code: string | null }[])
    .filter((r) => !companyIds || companyIds.includes(r.company_id))
    .map((r) => ({
      id: r.user_id,
      name: [r.full_name, r.employee_code].filter(Boolean).join(" · "),
      companyId: r.company_id,
      departmentId: r.department_id,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
