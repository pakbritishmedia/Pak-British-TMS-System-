import type { ReactNode } from "react";
import type { UserContext } from "@/lib/auth/context";
import { APP_ROLES, PORTAL_NAV, PORTAL_PATHS, ROLE_LABELS, type AppRole } from "@/lib/auth/roles";
import { BrandMark } from "@/components/brand";
import { MobileNav } from "./mobile-nav";
import { NotificationBell } from "./notification-bell";
import { NavLinks } from "./nav-links";
import { UserMenu } from "./user-menu";

export function PortalShell({ role, ctx, children }: { role: AppRole; ctx: UserContext; children: ReactNode }) {
  const items = PORTAL_NAV[role];
  const portals = APP_ROLES.filter((r) => ctx.roles.includes(r)).map((r) => ({
    href: PORTAL_PATHS[r],
    label: ROLE_LABELS[r],
    current: r === role,
  }));

  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col bg-sidebar px-4 py-5 lg:flex">
        <BrandMark tone="light" />
        <p className="mt-6 mb-2 px-3 text-xs font-medium uppercase tracking-wide text-zinc-500">{ROLE_LABELS[role]}</p>
        <nav aria-label={`${ROLE_LABELS[role]} navigation`}>
          <NavLinks items={items} />
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-line bg-surface/90 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-2">
            <MobileNav items={items} portalLabel={ROLE_LABELS[role]} />
            <div className="lg:hidden">
              <BrandMark tone="dark" compact />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <NotificationBell userId={ctx.userId} />
            <UserMenu name={ctx.fullName} email={ctx.email} portals={portals} />
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:py-8">{children}</main>
      </div>
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">{title}</h1>
        {description ? <p className="mt-1 text-sm text-ink-muted">{description}</p> : null}
      </div>
      {actions}
    </div>
  );
}
