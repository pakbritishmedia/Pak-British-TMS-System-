export type PushCategory = "tasks" | "attendance" | "tickets" | "account";

/** Which preference switch a notification kind falls under. */
export function pushCategory(kind: string): PushCategory {
  if (kind.startsWith("task")) return "tasks";
  if (kind.startsWith("attendance")) return "attendance";
  if (kind.startsWith("ticket")) return "tickets";
  return "account";
}

export function pushConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT);
}
