import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export type AuditRow = {
  id: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  company_id: string | null;
  before_data: Record<string, unknown> | null;
  after_data: Record<string, unknown> | null;
  ip_address: string | null;
  created_at: string;
};

/** Looks up display names for audit actors (RLS decides which names are visible). */
export async function actorNames(supabase: SupabaseClient, rows: { actor_id: string | null }[]) {
  const ids = [...new Set(rows.map((r) => r.actor_id).filter((x): x is string => Boolean(x)))];
  if (ids.length === 0) return new Map<string, string>();
  const { data } = await supabase.from("profiles").select("id, full_name, email").in("id", ids);
  return new Map((data ?? []).map((p) => [p.id as string, (p.full_name as string) || (p.email as string)]));
}

const ACTION_LABELS: Record<string, string> = {
  insert: "created",
  update: "updated",
  delete: "removed",
};

export function describeAction(action: string) {
  const [entity, op] = action.split(".");
  const noun = entity?.replace(/_/g, " ").replace(/s$/, "") ?? action;
  return op ? `${noun} ${ACTION_LABELS[op] ?? op}` : action;
}
