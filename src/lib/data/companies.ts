import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CompanyOption } from "@/components/forms/invite-form";

/** Active companies (and their active departments) visible to the caller, optionally limited to ids. */
export async function companyOptions(supabase: SupabaseClient, ids?: string[]): Promise<CompanyOption[]> {
  let q = supabase.from("companies").select("id, name, departments(id, name, status)").eq("status", "active").order("name");
  if (ids) q = q.in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []).map((c) => ({
    id: c.id as string,
    name: c.name as string,
    departments: ((c.departments ?? []) as { id: string; name: string; status: string }[])
      .filter((d) => d.status === "active")
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(({ id, name }) => ({ id, name })),
  }));
}

export function invitationsReady() {
  return Boolean(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);
}
