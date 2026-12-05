"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, Clock3, KeyRound, LayoutDashboard, ListChecks, Menu, X } from "lucide-react";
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
        className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 lg:hidden"
        style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))" }}
      >
        <ul className="pointer-events-auto mx-auto grid max-w-md grid-cols-5 rounded-[1.75rem] border border-line/70 bg-surface/90 px-1 shadow-[0_12px_32px_-8px_rgb(16_24_40/0.25)] backdrop-blur-xl">
          {tabs.map(({ href, label, icon: Icon, active, primary, badge }) => (
            <li key={label}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex h-16 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-transform active:scale-90",
                  active ? "text-brand-700" : "text-ink-subtle",
                )}
              >
                {primary ? (
                  <>
                    <span
                      className={cn(
                        "-mt-8 flex size-14 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 via-brand-600 to-brand-800 text-white shadow-[0_8px_20px_-4px_rgb(154_22_35/0.6)] ring-4 ring-canvas",
                        active && "ring-brand-100",
                      )}
                    >
                      <Icon className="size-6" aria-hidden />
                    </span>
                    <span className="mt-0.5">{label}</span>
                  </>
                ) : (
                  <>
                    <span className={cn("relative flex h-8 w-14 items-center justify-center rounded-full transition-colors", active && "bg-brand-50")}>
                      <Icon className="size-[22px]" strokeWidth={active ? 2.4 : 2} aria-hidden />
                      {badge ? (
                        <span className="absolute -top-1 right-1.5 min-w-[18px] rounded-full bg-danger-600 px-1 text-center text-[10px] leading-[18px] font-semibold text-white ring-2 ring-surface">
                          {badge > 99 ? "99+" : badge}
                        </span>
                      ) : null}
                    </span>
                    <span>{label}</span>
                  </>
                )}
              </Link>
            </li>
          ))}
          <li>
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-expanded={open}
              className="flex h-16 w-full flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-ink-subtle transition-transform active:scale-90"
            >
              <span className="flex h-8 w-14 items-center justify-center rounded-full">
                <Menu className="size-[22px]" aria-hidden />
              </span>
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
            <div className="relative mb-4 overflow-hidden rounded-2xl bg-gradient-to-br from-brand-700 via-brand-600 to-brand-800 p-4 text-white">
              <div className="absolute inset-x-0 bottom-0 h-1 bg-gradient-to-r from-gold-500 via-gold-400 to-transparent" aria-hidden />
              <div className="flex items-center gap-3">
                <span className="flex size-11 items-center justify-center rounded-full bg-white/15 text-sm font-semibold ring-2 ring-white/30">
                  {name.split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-base font-semibold">{name}</p>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/75">{portalLabel}</p>
                </div>
              </div>
            </div>
            <NavLinks items={items} onNavigate={() => setOpen(false)} large />
            <Link
              href="/account#pin"
              onClick={() => setOpen(false)}
              className="mt-4 flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 text-sm font-medium text-ink transition-transform active:scale-[0.98]"
            >
              <span className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><KeyRound className="size-5" aria-hidden /></span>
              <span className="flex-1">
                My account and app PIN
                <span className="block text-xs font-normal text-ink-subtle">Unlock the app with 4 digits</span>
              </span>
            </Link>
            <InstallAppButton className="mt-3" />
          </div>
        </div>
      ) : null}
    </>
  );
}
