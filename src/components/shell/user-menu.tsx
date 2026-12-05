"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, KeyRound, LogOut, UserRound } from "lucide-react";

export function UserMenu({
  name,
  email,
  portals,
}: {
  name: string;
  email: string;
  portals: { href: string; label: string; current: boolean }[];
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const initials = (name || email).split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase();

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex items-center gap-2 rounded-lg p-1.5 pr-2 hover:bg-canvas"
      >
        <span className="flex size-8 items-center justify-center rounded-full bg-brand-600 text-xs font-semibold text-white ring-2 ring-brand-100">{initials}</span>
        <span className="hidden text-left sm:block">
          <span className="block max-w-40 truncate text-sm font-medium text-ink">{name || email}</span>
        </span>
        <ChevronDown className="size-4 text-ink-subtle" aria-hidden />
      </button>
      {open ? (
        <div role="menu" className="absolute right-0 z-40 mt-2 w-64 rounded-xl border border-line bg-surface p-1.5 shadow-lg">
          <div className="px-3 py-2">
            <p className="truncate text-sm font-medium text-ink">{name || "Your account"}</p>
            <p className="truncate text-xs text-ink-subtle">{email}</p>
          </div>
          {portals.length > 1 ? (
            <div className="border-t border-line py-1.5">
              <p className="px-3 pb-1 text-xs font-medium uppercase tracking-wide text-ink-subtle">Switch portal</p>
              {portals.map((p) => (
                <Link
                  key={p.href}
                  href={p.href}
                  role="menuitem"
                  aria-current={p.current ? "page" : undefined}
                  className="block rounded-lg px-3 py-1.5 text-sm text-ink hover:bg-canvas aria-[current=page]:font-medium aria-[current=page]:text-brand-700"
                >
                  {p.label}
                </Link>
              ))}
            </div>
          ) : null}
          <div className="border-t border-line pt-1.5">
            <Link href="/account" role="menuitem" className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm text-ink hover:bg-canvas">
              <UserRound className="size-4" aria-hidden /> My account
            </Link>
            <Link href="/set-password" role="menuitem" className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm text-ink hover:bg-canvas">
              <KeyRound className="size-4" aria-hidden /> Change password
            </Link>
            <form action="/auth/signout" method="post">
              <button type="submit" role="menuitem" className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-sm text-danger-600 hover:bg-danger-50">
                <LogOut className="size-4" aria-hidden /> Sign out
              </button>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
