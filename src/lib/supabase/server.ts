import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { requirePublicSupabaseEnv } from "@/lib/env";

/**
 * Server client acting as the signed-in user (their JWT from cookies), so every
 * query is subject to RLS. Create one per request.
 */
export async function createClient() {
  // Read cookies first: it marks the route as per-request, so a build without
  // Supabase settings never tries to prerender a signed-in page.
  const cookieStore = await cookies();
  const { url, key } = requirePublicSupabaseEnv();
  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component, where cookies are read-only.
          // The proxy refreshes the session, so this can be ignored.
        }
      },
    },
  });
}
