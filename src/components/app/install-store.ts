"use client";

/** The browser's "install this app" prompt, captured once at start-up so any button on any page can use it. */
export type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let deferred: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

export const installStore = {
  setPrompt(e: InstallPromptEvent | null) {
    deferred = e;
    notify();
  },
  markInstalled() {
    installed = true;
    deferred = null;
    notify();
  },
  get prompt() {
    return deferred;
  },
  get installed() {
    return installed;
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
};

export function isStandalone() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
}
