"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, Building2, ClipboardCheck, Clock3, LayoutDashboard, LifeBuoy, ListChecks, Plug, ScrollText, Settings, ShieldCheck, Users, type LucideIcon } from "lucide-react";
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
};

export function NavLinks({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  // The portal root is active only on an exact match; deeper items match their subtree.
  const isActive = (href: string, index: number) =>
    index === 0 ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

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
