import type { ReactNode } from "react";
import type { UserContext } from "@/lib/auth/context";
import { APP_ROLES, PORTAL_NAV, PORTAL_PATHS, ROLE_LABELS, type AppRole } from "@/lib/auth/roles";
import { BrandMark } from "@/components/brand";
import { BottomNav } from "./bottom-nav";
import { createClient } from "@/lib/supabase/server";
import { NotificationBell } from "./notification-bell";
import { NavLinks } from "./nav-links";
import { UserMenu } from "./user-menu";
import { InstallAppButton } from "@/components/app/install-app-button";

const TASKS_PATH: Record<AppRole, string> = {
  super_admin: "/super-admin/tasks",
  admin: "/admin/tasks",
  hr: "/hr/tasks",
  employee: "/employee/tasks",
};

export async function PortalShell({ role, ctx, children }: { role: AppRole; ctx: UserContext; children: ReactNode }) {
  const items = PORTAL_NAV[role];
  const supabase = await createClient();
  const { count: unread } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", ctx.userId)
    .is("read_at", null);
  const portals = APP_ROLES.filter((r) => ctx.roles.includes(r)).map((r) => ({
    href: PORTAL_PATHS[r],
    label: ROLE_LABELS[r],
    current: r === role,
  }));

  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-68 shrink-0 flex-col border-r border-line bg-sidebar lg:flex">
        <div className="brand-stripe h-1 w-full" aria-hidden />
        <div className="px-5 pt-6 pb-4">
          <BrandMark />
        </div>
        <div className="mx-5 border-t border-line" />
        <p className="mt-5 mb-2 px-6 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">{ROLE_LABELS[role]}</p>
        <nav aria-label={`${ROLE_LABELS[role]} navigation`} className="flex-1 overflow-y-auto px-3">
          <NavLinks items={items} />
        </nav>
        <InstallAppButton variant="link" className="mx-6 mt-3" />
        <div className="m-3 rounded-xl bg-canvas px-4 py-3">
          <p className="truncate text-sm font-medium text-ink">{ctx.fullName || ctx.email}</p>
          <p className="truncate text-xs text-ink-subtle">{ctx.roles.map((r) => ROLE_LABELS[r]).join(" · ")}</p>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center lg:h-16 justify-between gap-4 border-b border-line bg-surface/85 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-2">
            <div className="lg:hidden">
              <BrandMark compact />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="hidden lg:block">
              <NotificationBell userId={ctx.userId} />
            </div>
            <UserMenu name={ctx.fullName} email={ctx.email} portals={portals} />
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-5 pb-[calc(7.5rem+env(safe-area-inset-bottom))] sm:px-6 lg:py-8">{children}</main>
      </div>
      <BottomNav
        items={items}
        portalLabel={ROLE_LABELS[role]}
        homeHref={PORTAL_PATHS[role]}
        tasksHref={TASKS_PATH[role]}
        unread={unread ?? 0}
        name={ctx.fullName || ctx.email}
      />
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-[1.7rem]">{title}</h1>
        {description ? <p className="mt-1 text-sm text-ink-muted">{description}</p> : null}
      </div>
      {actions}
    </div>
  );
}
