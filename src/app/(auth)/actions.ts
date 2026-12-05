"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { appUrl } from "@/lib/env";
import { safeNextPath } from "@/lib/utils";
import { forgotPasswordSchema, setPasswordSchema, signInSchema } from "@/lib/validation/auth";

export type ActionResult = { error?: string; ok?: boolean };

export async function signIn(input: unknown): Promise<ActionResult> {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) return { error: "Enter your email and password." };

  const email = parsed.data.email.includes("@") ? parsed.data.email : await emailForUsername(parsed.data.email);
  const supabase = await createClient();
  const { error } = email
    ? await supabase.auth.signInWithPassword({ email, password: parsed.data.password })
    : { error: true };
  if (error) {
    // One message for every failure, so the form does not reveal which accounts exist.
    return { error: "Those sign-in details do not match an active account." };
  }
  redirect(safeNextPath(parsed.data.next));
}

/** Looks up the sign-in email for a username on the server. Returns null when unknown. */
async function emailForUsername(username: string): Promise<string | null> {
  if (!/^[a-z0-9._-]{1,40}$/i.test(username)) return null;
  try {
    const admin = createAdminClient();
    const { data } = await admin.from("profiles").select("email").eq("username", username).maybeSingle();
    return (data?.email as string | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function requestPasswordReset(input: unknown): Promise<ActionResult> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) return { error: "Enter a valid email address." };

  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${appUrl()}/auth/confirm?next=/set-password`,
  });
  // Same answer whether or not the account exists.
  return { ok: true };
}

export async function setPassword(input: unknown): Promise<ActionResult> {
  const parsed = setPasswordSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the password." };

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return { error: "Your link has expired. Request a new one." };

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: error.message };
  redirect("/");
}
