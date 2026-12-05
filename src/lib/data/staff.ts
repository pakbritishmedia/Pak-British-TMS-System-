import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PersonOption, Position } from "@/components/staff/positions-manager";

/** A person's active positions with company, department and senior names. */
export async function loadPositions(supabase: SupabaseClient, userId: string): Promise<Position[]> {
  const { data, error } = await supabase
    .from("company_assignments")
    .select("id, company_id, department_id, designation, is_primary, reports_to, work_start, work_end, work_days, grace_minutes, companies(name), departments(name)")
    .eq("user_id", userId)
    .eq("status", "active")
    .order("is_primary", { ascending: false })
    .order("created_at");
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as (Omit<Position, "company_name" | "department_name" | "senior_name"> & {
    companies: { name: string } | null;
    departments: { name: string } | null;
  })[];
  const seniorIds = [...new Set(rows.map((r) => r.reports_to).filter(Boolean))] as string[];
  const names = new Map<string, string>();
  if (seniorIds.length) {
    const { data: people } = await supabase.from("profiles").select("id, full_name, email").in("id", seniorIds);
    for (const p of people ?? []) names.set(p.id as string, (p.full_name as string) || (p.email as string));
  }
  return rows.map(({ companies, departments, ...r }) => ({
    ...r,
    company_name: companies?.name ?? "Unknown company",
    department_name: departments?.name ?? null,
    senior_name: r.reports_to ? names.get(r.reports_to) ?? "Someone" : null,
  }));
}

/** Active people the caller can see, for "reports to" pickers. */
export async function peopleOptions(supabase: SupabaseClient): Promise<PersonOption[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, email")
    .eq("account_status", "active")
    .order("full_name")
    .limit(1000);
  if (error) throw new Error(error.message);
  return (data ?? []).map((p) => ({ id: p.id as string, name: (p.full_name as string) || (p.email as string) }));
}

export type AppSettings = {
  default_work_start: string;
  default_work_end: string;
  default_work_days: number[];
  default_grace_minutes: number;
  attendance_review_required: boolean;
  late_note_required: boolean;
  task_rating_required: boolean;
  admin_can_invite_employees: boolean;
  admin_can_edit_employees: boolean;
  admin_can_suspend_employees: boolean;
  admin_can_rate_tasks: boolean;
  employees_see_performance: boolean;
  google_sheet_id: string | null;
  google_sync_enabled: boolean;
  updated_at: string;
};

export async function loadSettings(supabase: SupabaseClient): Promise<AppSettings | null> {
  const { data } = await supabase.from("app_settings").select("*").maybeSingle();
  return (data as AppSettings | null) ?? null;
}

export type WeekStat = {
  week_start: string;
  tasks_completed: number;
  avg_task_rating: number | null;
  on_time_tasks: number;
  days_present: number;
  days_on_time: number;
  avg_behaviour: number | null;
  late_minutes: number;
};

export async function loadPerformance(supabase: SupabaseClient, userId: string, weeks = 8): Promise<WeekStat[] | null> {
  const { data, error } = await supabase.rpc("performance_summary", { p_user: userId, p_weeks: weeks });
  if (error) return null;
  return ((data ?? []) as WeekStat[]).map((w) => ({
    ...w,
    avg_task_rating: w.avg_task_rating == null ? null : Number(w.avg_task_rating),
    avg_behaviour: w.avg_behaviour == null ? null : Number(w.avg_behaviour),
  }));
}
