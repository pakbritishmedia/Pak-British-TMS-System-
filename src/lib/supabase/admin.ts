import "server-only";
import { createClient } from "@supabase/supabase-js";
import { requirePublicSupabaseEnv } from "@/lib/env";

/**
 * Privileged client with the secret (service role) key. It BYPASSES RLS.
 * Use only on the server, only after the caller's permission has been verified,
 * and only for work that needs it (Auth admin: invitations, account creation).
 */
export function createAdminClient() {
  const { url } = requirePublicSupabaseEnv();
  const secret = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) {
    throw new Error("SUPABASE_SECRET_KEY is not set. It is required for account administration.");
  }
  return createClient(url, secret, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
