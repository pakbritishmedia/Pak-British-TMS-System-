"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "../action-result";

const pin = z.string().regex(/^\d{4}$/, "Enter exactly 4 digits");

/** Whether someone is signed in and has an app PIN. Used by the app when it opens. */
export async function getAppLockState(): Promise<{ signedIn: boolean; hasPin: boolean }> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return { signedIn: false, hasPin: false };
  const { data: hasPin } = await supabase.rpc("has_app_pin");
  return { signedIn: true, hasPin: hasPin === true };
}

export async function setAppPin(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = z.object({ pin, confirm: z.string() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Enter exactly 4 digits" };
  if (parsed.data.pin !== parsed.data.confirm) return { ok: false, error: "The two PINs do not match." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_app_pin", { p_pin: parsed.data.pin });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/account");
  return { ok: true, message: "PIN saved. The app will ask for it each time you open it." };
}

export async function removeAppPin(): Promise<ActionResult> {
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_app_pin");
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/account");
  return { ok: true, message: "PIN removed. The app will ask for your password instead." };
}

export async function verifyAppPin(input: unknown): Promise<{ result: "ok" | "wrong" | "locked" | "signed-out"; triesLeft: number }> {
  const parsed = pin.safeParse(input);
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return { result: "signed-out", triesLeft: 0 };
  if (!parsed.success) return { result: "wrong", triesLeft: -1 };
  const { data, error } = await supabase.rpc("verify_app_pin", { p_pin: parsed.data }).single<{ result: "ok" | "wrong" | "locked"; tries_left: number }>();
  if (error || !data) return { result: "wrong", triesLeft: -1 };
  if (data.result === "locked") await supabase.auth.signOut();
  return { result: data.result, triesLeft: data.tries_left };
}
