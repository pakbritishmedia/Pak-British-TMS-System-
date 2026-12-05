import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { sendNotification, WebPushError } from "web-push";
import { createAdminClient } from "@/lib/supabase/admin";
import { pushCategory, pushConfigured } from "@/lib/push";

/**
 * Called by the database (pg_net) for every new in-app notification.
 * Authenticated with a shared secret; sends the notification to the person's devices.
 */
export async function POST(request: NextRequest) {
  const secret = process.env.PUSH_WEBHOOK_SECRET ?? "";
  const given = request.headers.get("x-push-secret") ?? "";
  if (!secret || given.length !== secret.length || !timingSafeEqual(Buffer.from(given), Buffer.from(secret))) {
    return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  }
  if (!pushConfigured()) return NextResponse.json({ sent: 0, reason: "VAPID keys are not set" });

  const body = (await request.json().catch(() => null)) as { id?: string } | null;
  if (!body?.id || !/^[0-9a-f-]{36}$/i.test(body.id)) return NextResponse.json({ error: "bad request" }, { status: 400 });

  const db = createAdminClient();
  const { data: n } = await db.from("notifications").select("id, user_id, kind, title, body, link, read_at").eq("id", body.id).maybeSingle();
  if (!n || n.read_at) return NextResponse.json({ sent: 0 });

  const category = pushCategory(n.kind as string);
  const { data: prefs } = await db.from("notification_preferences").select("*").eq("user_id", n.user_id).maybeSingle();
  if (prefs && prefs[`push_${category}`] === false) return NextResponse.json({ sent: 0, reason: "muted" });

  const { data: subs } = await db.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", n.user_id);
  const { count: unread } = await db.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", n.user_id).is("read_at", null);
  const payload = JSON.stringify({
    title: n.title,
    body: n.body ?? "",
    url: typeof n.link === "string" && n.link.startsWith("/") && !n.link.startsWith("//") ? n.link : "/notifications",
    tag: n.id,
    badge: unread ?? 0,
  });
  const vapidDetails = {
    subject: process.env.VAPID_SUBJECT as string,
    publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY as string,
    privateKey: process.env.VAPID_PRIVATE_KEY as string,
  };

  let sent = 0;
  await Promise.all(
    (subs ?? []).map(async (s) => {
      try {
        await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { vapidDetails, TTL: 60 * 60 * 24, urgency: "high" });
        sent += 1;
        await db.from("push_subscriptions").update({ last_used_at: new Date().toISOString() }).eq("id", s.id);
      } catch (error) {
        // The browser unsubscribed or the device is gone: forget it.
        if (error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410)) {
          await db.from("push_subscriptions").delete().eq("id", s.id);
        } else {
          console.error("Push failed:", (error as Error).message);
        }
      }
    }),
  );
  return NextResponse.json({ sent });
}
