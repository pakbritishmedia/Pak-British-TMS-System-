"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, Building2, ClipboardCheck, Clock3, LayoutDashboard, LifeBuoy, ListChecks, Megaphone, NotebookPen, Plug, ScrollText, Settings, ShieldCheck, Users, type LucideIcon } from "lucide-react";
import type { NavItem } from "@/lib/auth/roles";
import { cn } from "@/lib/utils";

const ICONS: Record<string, LucideIcon> = {
  "layout-dashboard": LayoutDashboard,
  users: Users,
  "scroll-text": ScrollText,
  plug: Plug,
  building: Building2,
  shield: ShieldCheck,
  "clipboard-check": ClipboardCheck,
  "list-checks": ListChecks,
  clock: Clock3,
  chart: BarChart3,
  ticket: LifeBuoy,
  settings: Settings,
  notebook: NotebookPen,
  megaphone: Megaphone,
};

/** Soft colour per section, so the phone menu reads at a glance. */
const TINTS: Record<string, string> = {
  "layout-dashboard": "bg-brand-50 text-brand-600",
  "list-checks": "bg-info-50 text-info-600",
  clock: "bg-brand-50 text-brand-600",
  chart: "bg-success-50 text-success-600",
  ticket: "bg-warning-50 text-warning-600",
  notebook: "bg-warning-50 text-gold-500",
  megaphone: "bg-brand-50 text-brand-600",
  users: "bg-info-50 text-info-600",
  building: "bg-canvas text-charcoal",
  shield: "bg-success-50 text-success-600",
  "clipboard-check": "bg-info-50 text-info-600",
  "scroll-text": "bg-canvas text-charcoal",
  plug: "bg-canvas text-charcoal",
  settings: "bg-canvas text-charcoal",
};

export function NavLinks({ items, onNavigate, large = false }: { items: NavItem[]; onNavigate?: () => void; large?: boolean }) {
  const pathname = usePathname();
  // The portal root is active only on an exact match; deeper items match their subtree.
  const isActive = (href: string, index: number) =>
    index === 0 ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

  if (large) {
    return (
      <ul className="grid grid-cols-3 gap-2">
        {items.map((item, index) => {
          const Icon = ICONS[item.icon] ?? LayoutDashboard;
          const active = isActive(item.href, index);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-[5.5rem] flex-col items-center justify-center gap-2 rounded-2xl border px-2 py-3 text-center text-[13px] leading-tight font-medium transition-transform active:scale-95",
                  active ? "border-brand-600/30 bg-brand-50 text-brand-700" : "border-line bg-surface text-ink",
                )}
              >
                <span className={cn("flex size-10 items-center justify-center rounded-xl", active ? "bg-brand-600 text-white" : TINTS[item.icon] ?? "bg-canvas text-ink-muted")}>
                  <Icon className="size-5" aria-hidden />
                </span>
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <ul className="space-y-0.5">
      {items.map((item, index) => {
        const Icon = ICONS[item.icon] ?? LayoutDashboard;
        const active = isActive(item.href, index);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                active ? "bg-brand-50 text-brand-700" : "text-ink-muted hover:bg-canvas hover:text-ink",
              )}
            >
              {active ? <span className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-brand-600" aria-hidden /> : null}
              <Icon className={cn("size-[18px]", active ? "text-brand-600" : "text-ink-subtle group-hover:text-ink-muted")} aria-hidden />
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
