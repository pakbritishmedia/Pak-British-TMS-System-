import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export type AssigneeOption = { id: string; name: string; companyId: string; departmentId: string | null };

/** Active employees placed in the given companies that the caller can see (RLS applies). */
export async function assignableEmployees(supabase: SupabaseClient, companyIds: string[]): Promise<AssigneeOption[]> {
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
  if (!ids.length) return [];
  const roles = await supabase.from("user_roles").select("user_id").eq("role", "employee").in("user_id", ids);
  if (roles.error) throw new Error(roles.error.message);
  const employees = new Set((roles.data ?? []).map((r) => r.user_id as string));
  return rows
    .filter((r) => employees.has(r.user_id))
    .map((r) => ({
      id: r.user_id,
      name: [r.profiles.full_name || r.profiles.email, r.profiles.employee_code].filter(Boolean).join(" · "),
      companyId: r.company_id,
      departmentId: r.department_id,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
