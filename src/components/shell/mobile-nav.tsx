"use client";

import { useState } from "react";
import { Menu, X } from "lucide-react";
import type { NavItem } from "@/lib/auth/roles";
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
          <nav className="relative flex w-72 max-w-[85%] flex-col bg-sidebar p-4">
            <div className="mb-6 flex items-center justify-between">
              <span className="text-sm font-semibold text-white">{portalLabel}</span>
              <button type="button" onClick={() => setOpen(false)} className="rounded-lg p-1.5 text-zinc-400 hover:text-white" aria-label="Close navigation">
                <X className="size-5" />
              </button>
            </div>
            <NavLinks items={items} onNavigate={() => setOpen(false)} />
          </nav>
        </div>
      ) : null}
    </div>
  );
}
