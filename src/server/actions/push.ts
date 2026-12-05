"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "../action-result";

const subscriptionSchema = z.object({
  endpoint: z.url().startsWith("https://").max(1000),
  keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }),
  device: z.string().max(200).optional(),
});

export async function savePushSubscription(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = subscriptionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "This browser returned an unexpected subscription." };
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_push_subscription", { p_endpoint: v.endpoint, p_p256dh: v.keys.p256dh, p_auth: v.keys.auth, p_device: v.device ?? null });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/notifications");
  return { ok: true, message: "Notifications are on for this device." };
}

export async function removePushSubscription(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = z.object({ endpoint: z.string().max(1000) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_push_subscription", { p_endpoint: parsed.data.endpoint });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/notifications");
  return { ok: true, message: "Notifications are off for this device." };
}

export async function saveNotificationPreferences(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = z.object({ tasks: z.boolean(), attendance: z.boolean(), tickets: z.boolean(), account: z.boolean() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_notification_preferences", { p_tasks: v.tasks, p_attendance: v.attendance, p_tickets: v.tickets, p_account: v.account });
  if (error) return { ok: false, error: friendlyError(error) };
  return { ok: true, message: "Saved." };
}
