"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, Clock3, LayoutDashboard, ListChecks, Menu, X } from "lucide-react";
import type { NavItem } from "@/lib/auth/roles";
import { BrandMark } from "@/components/brand";
import { cn } from "@/lib/utils";
import { NavLinks } from "./nav-links";
import { InstallAppButton } from "@/components/app/install-app-button";

/** Phone navigation: a thumb-reach tab bar with the daily actions, and "More" for everything else. */
export function BottomNav({
  items,
  portalLabel,
  homeHref,
  tasksHref,
  unread,
  name,
}: {
  items: NavItem[];
  portalLabel: string;
  homeHref: string;
  tasksHref: string;
  unread: number;
  name: string;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  const tabs = [
    { href: homeHref, label: "Home", icon: LayoutDashboard, active: pathname === homeHref },
    { href: tasksHref, label: "Tasks", icon: ListChecks, active: pathname.startsWith(tasksHref) || pathname.startsWith("/tasks/") },
    { href: "/attendance", label: "Attendance", icon: Clock3, active: pathname.startsWith("/attendance"), primary: true },
    { href: "/notifications", label: "Alerts", icon: Bell, active: pathname.startsWith("/notifications"), badge: unread },
  ];

  return (
    <>
      <nav
        aria-label="Quick navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 backdrop-blur-md lg:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {tabs.map(({ href, label, icon: Icon, active, primary, badge }) => (
            <li key={label}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn("relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium", active ? "text-brand-700" : "text-ink-subtle")}
              >
                {primary ? (
                  <span className={cn("-mt-6 flex size-12 items-center justify-center rounded-full shadow-lg ring-4 ring-surface", active ? "bg-brand-700 text-white" : "bg-brand-600 text-white")}>
                    <Icon className="size-6" aria-hidden />
                  </span>
                ) : (
                  <span className="relative">
                    <Icon className="size-6" aria-hidden />
                    {badge ? (
                      <span className="absolute -top-1.5 -right-2.5 min-w-4 rounded-full bg-danger-600 px-1 text-center text-[10px] leading-4 font-semibold text-white">
                        {badge > 99 ? "99+" : badge}
                      </span>
                    ) : null}
                  </span>
                )}
                <span>{label}</span>
                {active && !primary ? <span className="absolute top-0 h-0.5 w-8 rounded-full bg-brand-600" aria-hidden /> : null}
              </Link>
            </li>
          ))}
          <li>
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-expanded={open}
              className="flex h-16 w-full flex-col items-center justify-center gap-1 text-[11px] font-medium text-ink-subtle"
            >
              <Menu className="size-6" aria-hidden />
              <span>More</span>
            </button>
          </li>
        </ul>
      </nav>

      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="All pages">
          <button type="button" className="absolute inset-0 bg-black/40" aria-label="Close menu" onClick={() => setOpen(false)} />
          <div
            className="absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-3xl bg-sidebar px-4 pt-3 shadow-2xl"
            style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom))" }}
          >
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line" aria-hidden />
            <div className="mb-4 flex items-center justify-between gap-2 px-2">
              <BrandMark caption={false} className="max-w-[160px]" />
              <button type="button" onClick={() => setOpen(false)} className="rounded-full p-2 text-ink-subtle hover:bg-canvas hover:text-ink" aria-label="Close menu">
                <X className="size-5" />
              </button>
            </div>
            <p className="px-3 text-sm font-medium text-ink">{name}</p>
            <p className="mb-3 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">{portalLabel}</p>
            <NavLinks items={items} onNavigate={() => setOpen(false)} large />
            <InstallAppButton className="mt-4" />
          </div>
        </div>
      ) : null}
    </>
  );
}
