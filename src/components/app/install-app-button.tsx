"use client";

import Image from "next/image";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Download, Share, SquarePlus, MoreVertical, X, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { installStore, isStandalone } from "./install-store";

type Platform = "ios" | "android" | "desktop";

function detectPlatform(): Platform {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/.test(ua)) return "android";
  return "desktop";
}

const noopSubscribe = () => () => {};
let cachedDevice: { platform: Platform; standalone: boolean } | null = null;
function readDevice() {
  cachedDevice ??= { platform: detectPlatform(), standalone: isStandalone() };
  return cachedDevice;
}

/**
 * "Download the app" button. Uses the browser's own install prompt where there is one (Android, Chrome, Edge);
 * otherwise shows the steps (iPhone: Share → Add to Home Screen). Hidden inside the installed app itself.
 */
export function InstallAppButton({ variant = "card", className }: { variant?: "card" | "tile" | "link"; className?: string }) {
  const prompt = useSyncExternalStore(installStore.subscribe, () => installStore.prompt, () => null);
  const installed = useSyncExternalStore(installStore.subscribe, () => installStore.installed, () => false);
  // Read once on the device; null while rendering on the server.
  const device = useSyncExternalStore(noopSubscribe, readDevice, () => null);
  const [help, setHelp] = useState(false);

  if (!device || device.standalone) return null;
  const platform = device.platform;

  const install = async () => {
    if (prompt) {
      await prompt.prompt();
      const { outcome } = await prompt.userChoice;
      if (outcome === "accepted") installStore.markInstalled();
      else installStore.setPrompt(null);
      return;
    }
    setHelp(true);
  };

  const label = installed ? "App installed" : "Download the app";

  return (
    <>
      {variant === "card" ? (
        <div className={cn("flex items-center gap-3 rounded-xl border border-line bg-canvas p-3", className)}>
          <Image src="/icons/icon-192.png" alt="" width={44} height={44} className="size-11 rounded-xl" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink">Pak British app</p>
            <p className="text-xs text-ink-muted">{installed ? "Open it from your home screen." : "Install it on your phone or computer."}</p>
          </div>
          <button
            type="button"
            onClick={install}
            disabled={installed}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-brand-600 px-3 text-sm font-medium text-white hover:bg-brand-700 disabled:bg-emerald-600"
          >
            {installed ? <CheckCircle2 className="size-4" aria-hidden /> : <Download className="size-4" aria-hidden />}
            {installed ? "Installed" : "Download"}
          </button>
        </div>
      ) : variant === "tile" ? (
        <button
          type="button"
          onClick={install}
          disabled={installed}
          className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-base font-medium text-ink hover:bg-canvas", className)}
        >
          <Download className="size-5 text-brand-600" aria-hidden />
          {label}
        </button>
      ) : (
        <button type="button" onClick={install} disabled={installed} className={cn("inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline", className)}>
          <Download className="size-4" aria-hidden />
          {label}
        </button>
      )}

      {help ? <InstallHelp platform={platform} onClose={() => setHelp(false)} /> : null}
    </>
  );
}

function InstallHelp({ platform, onClose }: { platform: Platform; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const steps =
    platform === "ios"
      ? [
          { icon: Share, text: "Open this page in Safari and tap the Share button." },
          { icon: SquarePlus, text: "Scroll down and tap “Add to Home Screen”, then “Add”." },
          { icon: Download, text: "Open Pak British from your home screen and sign in." },
        ]
      : platform === "android"
        ? [
            { icon: MoreVertical, text: "Open this page in Chrome and tap the ⋮ menu." },
            { icon: Download, text: "Tap “Install app” (or “Add to Home screen”)." },
            { icon: SquarePlus, text: "Open Pak British from your home screen and sign in." },
          ]
        : [
            { icon: Download, text: "In Chrome or Edge, click the install icon at the right of the address bar." },
            { icon: MoreVertical, text: "Or open the browser menu and choose “Install Pak British”." },
            { icon: SquarePlus, text: "The app opens in its own window. Sign in to start." },
          ];

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-labelledby="install-title">
      <button type="button" className="absolute inset-0 bg-black/40" aria-label="Close" onClick={onClose} />
      <div
        className="relative w-full max-w-md rounded-t-3xl bg-surface p-6 shadow-2xl sm:rounded-3xl"
        style={{ paddingBottom: "calc(1.5rem + env(safe-area-inset-bottom))" }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <Image src="/icons/icon-192.png" alt="" width={48} height={48} className="size-12 rounded-xl" />
            <div>
              <h2 id="install-title" className="text-lg font-semibold text-ink">Download the app</h2>
              <p className="text-sm text-ink-muted">Free, no app store needed.</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-full p-2 text-ink-subtle hover:bg-canvas hover:text-ink" aria-label="Close" autoFocus>
            <X className="size-5" />
          </button>
        </div>
        <ol className="mt-6 space-y-4">
          {steps.map(({ icon: Icon, text }, i) => (
            <li key={i} className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-semibold text-brand-700 ring-1 ring-brand-100">{i + 1}</span>
              <span className="flex flex-1 items-start gap-2 pt-1.5 text-sm text-ink">
                <Icon className="mt-0.5 size-4 shrink-0 text-ink-subtle" aria-hidden />
                {text}
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-6 rounded-xl bg-canvas p-3 text-xs text-ink-muted">
          The app always loads the latest version of the portal, needs internet to work, and asks you to sign in each time you open it.
        </p>
      </div>
    </div>
  );
}
