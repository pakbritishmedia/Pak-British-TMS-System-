import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export type CompanySummary = { id: string; name: string; status: string; activeStaff: number };

/** Companies by id with their active staff counts. RLS limits what is returned. */
export async function companySummaries(supabase: SupabaseClient, companyIds: string[]): Promise<CompanySummary[]> {
  if (companyIds.length === 0) return [];
  const [{ data: companies, error }, { data: assignments, error: aErr }] = await Promise.all([
    supabase.from("companies").select("id, name, status").in("id", companyIds).order("name"),
    supabase.from("company_assignments").select("company_id, user_id").in("company_id", companyIds).eq("status", "active"),
  ]);
  if (error) throw new Error(error.message);
  if (aErr) throw new Error(aErr.message);
  const counts = new Map<string, number>();
  for (const a of assignments ?? []) counts.set(a.company_id as string, (counts.get(a.company_id as string) ?? 0) + 1);
  return (companies ?? []).map((c) => ({
    id: c.id as string,
    name: c.name as string,
    status: c.status as string,
    activeStaff: counts.get(c.id as string) ?? 0,
  }));
}
