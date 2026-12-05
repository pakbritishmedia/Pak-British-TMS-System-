"use client";

import { useState } from "react";
import { Menu, X } from "lucide-react";
import type { NavItem } from "@/lib/auth/roles";
import { BrandMark } from "@/components/brand";
import { NavLinks } from "./nav-links";

export function MobileNav({ items, portalLabel }: { items: NavItem[]; portalLabel: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="lg:hidden">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-lg p-2 text-ink-muted hover:bg-canvas"
        aria-label="Open navigation"
        aria-expanded={open}
      >
        <Menu className="size-5" />
      </button>
      {open ? (
        <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label="Navigation">
          <button type="button" className="absolute inset-0 bg-black/40" aria-label="Close navigation" onClick={() => setOpen(false)} />
          <nav className="relative flex w-72 max-w-[85%] flex-col bg-sidebar p-4 shadow-xl">
            <div className="mb-4 flex items-start justify-between gap-2">
              <BrandMark caption={false} className="max-w-[170px]" />
              <button type="button" onClick={() => setOpen(false)} className="rounded-lg p-1.5 text-ink-subtle hover:bg-canvas hover:text-ink" aria-label="Close navigation">
                <X className="size-5" />
              </button>
            </div>
            <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">{portalLabel}</p>
            <NavLinks items={items} onNavigate={() => setOpen(false)} />
          </nav>
        </div>
      ) : null}
    </div>
  );
}
