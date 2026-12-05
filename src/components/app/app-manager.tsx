"use client";

import { useEffect, useState } from "react";
import { WifiOff, LockKeyhole } from "lucide-react";
import { installStore, isStandalone, type InstallPromptEvent } from "./install-store";

const LAUNCH_KEY = "pb-app-launch";
const CHECK_EVERY_MS = 10 * 60 * 1000;
/** Pages that must open without signing out first: sign-in itself and the links sent by email. */
const NO_SIGNOUT = ["/login", "/forgot-password", "/set-password", "/auth/", "/setup-required", "/offline.html"];

/**
 * Runs on every page. It keeps the installed app connected and current:
 * - registers the app worker and checks for a newer version whenever the app comes back to the screen,
 *   and reloads when a new version of the portal has gone live;
 * - covers the screen when there is no internet, because the portal only works online;
 * - in the installed app, asks for sign-in every time the app is opened.
 */
export function AppManager({ version }: { version: string }) {
  const [online, setOnline] = useState(true);
  const [locking, setLocking] = useState(false);

  // Ask for sign-in on every fresh launch of the installed app.
  useEffect(() => {
    if (!isStandalone()) return;
    try {
      if (sessionStorage.getItem(LAUNCH_KEY)) return;
      sessionStorage.setItem(LAUNCH_KEY, String(Date.now()));
    } catch {
      return;
    }
    const path = window.location.pathname;
    if (NO_SIGNOUT.some((p) => path === p || path.startsWith(p))) {
      // Make sure no earlier session is left behind, without leaving the page.
      void fetch("/auth/signout", { method: "POST", redirect: "manual", credentials: "same-origin" }).catch(() => {});
      return;
    }
    requestAnimationFrame(() => setLocking(true));
    const next = path + window.location.search;
    fetch("/auth/signout", { method: "POST", redirect: "manual", credentials: "same-origin" })
      .catch(() => {})
      .finally(() => window.location.replace(`/login?next=${encodeURIComponent(next)}`));
  }, []);

  // Online / offline cover.
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  // Install prompt.
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      installStore.setPrompt(e as InstallPromptEvent);
    };
    const onInstalled = () => installStore.markInstalled();
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  // Worker registration and update checks.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    let reg: ServiceWorkerRegistration | undefined;
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    const onControllerChange = () => {
      if (!hadController || reloading) return;
      reloading = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((r) => {
        reg = r;
      })
      .catch(() => {});

    const check = async () => {
      if (!navigator.onLine) return;
      reg?.update().catch(() => {});
      try {
        const res = await fetch("/api/version", { cache: "no-store" });
        if (!res.ok) return;
        const { version: live } = (await res.json()) as { version?: string };
        if (live && live !== version && !reloading) {
          reloading = true;
          window.location.reload();
        }
      } catch {
        /* offline or server unreachable: the offline cover handles it */
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", check);
    const timer = window.setInterval(check, CHECK_EVERY_MS);
    return () => {
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", check);
      window.clearInterval(timer);
    };
  }, [version]);

  if (locking) {
    return (
      <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-3 bg-canvas px-6 text-center" role="status">
        <LockKeyhole className="size-8 text-brand-600" aria-hidden />
        <p className="text-base font-medium text-ink">Opening sign-in…</p>
        <p className="text-sm text-ink-muted">For security, the app asks you to sign in each time you open it.</p>
      </div>
    );
  }

  if (!online) {
    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-canvas/95 px-6 backdrop-blur-sm" role="alertdialog" aria-modal="true" aria-labelledby="offline-title">
        <div className="w-full max-w-sm rounded-2xl border border-line bg-surface p-8 text-center shadow-lg">
          <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-brand-50 ring-1 ring-brand-100">
            <WifiOff className="size-7 text-brand-600" aria-hidden />
          </span>
          <h2 id="offline-title" className="mt-5 text-lg font-semibold text-ink">You&apos;re offline</h2>
          <p className="mt-2 text-sm text-ink-muted">The portal needs an internet connection. It will carry on by itself as soon as you&apos;re back online.</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 h-12 w-full rounded-xl bg-brand-600 text-base font-semibold text-white hover:bg-brand-700"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  return null;
}
