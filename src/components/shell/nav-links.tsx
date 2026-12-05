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
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                active ? "bg-white/10 text-white" : "text-zinc-400 hover:bg-white/5 hover:text-white",
              )}
            >
              <Icon className="size-4" aria-hidden />
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
