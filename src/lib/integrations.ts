import "server-only";

export type IntegrationStatus = {
  key: string;
  name: string;
  state: "connected" | "configured" | "not_configured" | "error";
  detail: string;
  phase?: string;
};

/**
 * Reports what is actually configured. "configured" means credentials are present
 * but the integration has not been exercised by this deployment yet; it is never
 * reported as connected without a successful check.
 */
export function integrationStatuses(supabaseCheck: { ok: boolean; message?: string }): IntegrationStatus[] {
  const has = (...names: string[]) => names.every((n) => Boolean(process.env[n]));
  return [
    {
      key: "supabase",
      name: "Supabase database & Auth",
      state: supabaseCheck.ok ? "connected" : "error",
      detail: supabaseCheck.ok ? "Signed-in query succeeded just now." : `Query failed: ${supabaseCheck.message ?? "unknown error"}`,
    },
    {
      key: "supabase-admin",
      name: "Supabase admin key (server)",
      state: has("SUPABASE_SECRET_KEY") || has("SUPABASE_SERVICE_ROLE_KEY") ? "configured" : "not_configured",
      detail: "Needed to invite employees and administer accounts.",
    },
    {
      key: "google-sheets",
      name: "Google Sheets sync",
      state: has("GOOGLE_SERVICE_ACCOUNT_EMAIL", "GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY") ? "configured" : "not_configured",
      detail:
        "Attendance is copied to the sheet set in Settings after every check-in, check-out and review. Needs GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY on the server, and the sheet shared with that email. Use Settings > Sync now to test it.",
    },
    {
      key: "web-push",
      name: "Web Push (VAPID)",
      state: has("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT") ? "configured" : "not_configured",
      detail: "Device notifications are built in Phase 4.",
      phase: "Phase 4",
    },
    {
      key: "cron",
      name: "Scheduled jobs",
      state: has("CRON_SECRET") ? "configured" : "not_configured",
      detail: "Reminders, overdue checks and SLA timers (Phases 4 to 7).",
      phase: "Phase 4",
    },
  ];
}
