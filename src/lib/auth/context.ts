import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { publicSupabaseEnv } from "@/lib/env";
import { cookies } from "next/headers";
import { APP_ROLES, portalHome, type AppRole } from "./roles";

export { portalHome };

export type UserContext = {
  userId: string;
  email: string;
  fullName: string;
  employeeCode: string | null;
  accountStatus: "invited" | "active" | "suspended" | "deactivated";
  onboardingStatus: "not_started" | "draft" | "submitted" | "returned" | "approved";
  enabled: boolean;
  roles: AppRole[];
  adminCompanyIds: string[];
  hrCompanyIds: string[];
  hrCentralised: boolean;
  memberCompanyIds: string[];
};

type RawContext = {
  user_id: string;
  email: string;
  full_name: string;
  employee_code: string | null;
  account_status: UserContext["accountStatus"];
  onboarding_status: UserContext["onboardingStatus"];
  enabled: boolean;
  roles: string[];
  admin_company_ids: string[];
  hr_company_ids: string[];
  hr_centralised: boolean;
  member_company_ids: string[];
};

/**
 * The signed-in user's identity, roles and company scopes, read from the database
 * (never from client-supplied claims). Memoised for the duration of one request.
 */
export const getUserContext = cache(async (): Promise<UserContext | null> => {
  await cookies();
  if (!publicSupabaseEnv().configured) redirect("/setup-required");
  const supabase = await createClient();
  // The proxy has already verified and refreshed the session for this request.
  // Reading it from the cookie here avoids a second call to Supabase Auth; the
  // database still checks the token's signature on the RPC below, so a forged
  // cookie gets no data.
  const { data: session } = await supabase.auth.getSession();
  if (!session.session) return null;

  const { data, error } = await supabase.rpc("get_my_context");
  if (error) {
    // An expired or tampered token: treat as signed out so the person can sign in again.
    if (error.code === "PGRST301" || error.code === "PGRST303" || /jwt/i.test(error.message)) return null;
    throw new Error(`Could not load your account: ${error.message}`);
  }
  const raw = data as RawContext | null;
  if (!raw) return null;

  return {
    userId: raw.user_id,
    email: raw.email,
    fullName: raw.full_name,
    employeeCode: raw.employee_code,
    accountStatus: raw.account_status,
    onboardingStatus: raw.onboarding_status,
    enabled: raw.enabled,
    roles: raw.roles.filter((r): r is AppRole => (APP_ROLES as readonly string[]).includes(r)),
    adminCompanyIds: raw.admin_company_ids,
    hrCompanyIds: raw.hr_company_ids,
    hrCentralised: raw.hr_centralised,
    memberCompanyIds: raw.member_company_ids,
  };
});

/** Requires a signed-in, enabled account. */
export async function requireUser(): Promise<UserContext> {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login");
  if (!ctx.enabled) redirect("/account-disabled");
  return ctx;
}

/** Requires the given role. Use in every portal layout, page and server action. */
export async function requireRole(role: AppRole): Promise<UserContext> {
  const ctx = await requireUser();
  if (!ctx.roles.includes(role)) redirect(portalHome(ctx));
  return ctx;
}
