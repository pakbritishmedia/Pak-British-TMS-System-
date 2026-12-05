/**
 * Creates the FIRST Super Admin. Run once, from a trusted machine:
 *
 *   npm run bootstrap:super-admin
 *
 * Reads NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY, NEXT_PUBLIC_APP_URL,
 * BOOTSTRAP_SUPER_ADMIN_EMAIL and BOOTSTRAP_SUPER_ADMIN_NAME from the environment
 * (or .env.local). It sends a Supabase invitation email; the person sets their own
 * password through the link. No password is ever generated, printed or stored.
 *
 * It refuses to run when an enabled Super Admin already exists: after the first one,
 * Super Admins are appointed inside the portal, where the change is audited.
 */
import { createClient } from "@supabase/supabase-js";

function need(name: string, ...alts: string[]) {
  const value = [name, ...alts].map((n) => process.env[n]).find(Boolean);
  if (!value) {
    console.error(`Missing ${name}. Set it in .env.local (see .env.example).`);
    process.exit(1);
  }
  return value;
}

async function main() {
  const url = need("NEXT_PUBLIC_SUPABASE_URL");
  const secret = need("SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY");
  const appUrl = need("NEXT_PUBLIC_APP_URL").replace(/\/$/, "");
  const email = need("BOOTSTRAP_SUPER_ADMIN_EMAIL").trim().toLowerCase();
  const fullName = process.env.BOOTSTRAP_SUPER_ADMIN_NAME?.trim() ?? "";

  const admin = createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });

  const { data: existing, error: existingError } = await admin
    .from("user_roles")
    .select("user_id, profiles!inner(account_status)")
    .eq("role", "super_admin")
    .in("profiles.account_status", ["invited", "active"]);
  if (existingError) throw new Error(`Could not check existing Super Admins: ${existingError.message}`);
  if ((existing ?? []).length > 0) {
    console.error("A Super Admin already exists. Appoint further Super Admins from the portal.");
    process.exit(1);
  }

  // Reuse an existing auth account with this email, otherwise invite a new one.
  let userId: string | undefined;
  const { data: profile } = await admin.from("profiles").select("id").eq("email", email).maybeSingle();
  if (profile?.id) {
    userId = profile.id;
    console.log(`An account for ${email} already exists. Granting Super Admin to it.`);
  } else {
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
      data: { full_name: fullName },
      redirectTo: `${appUrl}/auth/confirm?next=/set-password`,
    });
    if (error || !data.user) throw new Error(`Invitation failed: ${error?.message ?? "no user returned"}`);
    userId = data.user.id;
    console.log(`Invitation sent to ${email}.`);
  }

  if (fullName) await admin.from("profiles").update({ full_name: fullName }).eq("id", userId);
  const { error: roleError } = await admin.from("user_roles").insert({ user_id: userId, role: "super_admin" });
  if (roleError && roleError.code !== "23505") throw new Error(`Granting the role failed: ${roleError.message}`);

  await admin.rpc("log_audit_event", {
    p_actor: null,
    p_action: "super_admin.bootstrapped",
    p_entity_type: "profiles",
    p_entity_id: userId,
    p_metadata: { email, via: "scripts/bootstrap-super-admin.ts" },
  });

  console.log("Done. The Super Admin can now open the invitation email and choose a password.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
