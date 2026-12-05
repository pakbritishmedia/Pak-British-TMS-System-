import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader, PortalShell } from "@/components/shell/portal-shell";
import { Button } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/context";
import { APP_ROLES } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { cn, formatDateTime, safeNextPath } from "@/lib/utils";
import { markAllNotificationsRead } from "@/server/actions/people";

export const metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const ctx = await requireUser();
  const primary = APP_ROLES.find((r) => ctx.roles.includes(r));
  if (!primary) redirect("/no-access");
  if (primary === "employee" && ctx.roles.length === 1 && ctx.onboardingStatus !== "approved") redirect("/onboarding");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notifications")
    .select("id, title, body, link, read_at, created_at")
    .eq("user_id", ctx.userId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  const items = data ?? [];
  const unread = items.filter((n) => !n.read_at).length;

  return (
    <PortalShell role={primary} ctx={ctx}>
      <PageHeader
        title="Notifications"
        description={unread ? `${unread} unread` : "You are all caught up."}
        actions={unread ? <form action={markAllNotificationsRead}><Button type="submit" variant="secondary">Mark all as read</Button></form> : null}
      />
      <Card className="max-w-3xl overflow-hidden">
        {items.length === 0 ? (
          <EmptyState title="No notifications yet" />
        ) : (
          <ul className="divide-y divide-line">
            {items.map((n) => {
              const body = (
                <>
                  <span className="flex items-start justify-between gap-4">
                    <span className={cn("text-sm text-ink", !n.read_at && "font-semibold")}>
                      {!n.read_at ? <span className="mr-2 inline-block size-2 rounded-full bg-brand-600 align-middle" aria-label="Unread" /> : null}
                      {n.title}
                    </span>
                    <span className="shrink-0 text-xs text-ink-subtle">{formatDateTime(n.created_at)}</span>
                  </span>
                  {n.body ? <span className="mt-0.5 block text-sm text-ink-muted">{n.body}</span> : null}
                </>
              );
              return (
                <li key={n.id}>
                  {n.link ? (
                    <Link href={safeNextPath(n.link)} className="block px-5 py-4 hover:bg-canvas">{body}</Link>
                  ) : (
                    <div className="px-5 py-4">{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </PortalShell>
  );
}
