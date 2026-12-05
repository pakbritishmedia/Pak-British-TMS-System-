"use client";

import { useEffect, useState, useTransition } from "react";
import { BellRing, BellOff, Smartphone } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { removePushSubscription, saveNotificationPreferences, savePushSubscription } from "@/server/actions/push";

type Prefs = { tasks: boolean; attendance: boolean; tickets: boolean; account: boolean };
type State = "checking" | "unsupported" | "ios-install" | "denied" | "off" | "on";

const PREF_LABELS: { key: keyof Prefs; label: string; hint: string }[] = [
  { key: "tasks", label: "Tasks", hint: "New tasks, approvals, changes requested, ratings" },
  { key: "attendance", label: "Attendance", hint: "Days to review and review results" },
  { key: "tickets", label: "Tickets", hint: "New tickets, replies and status changes" },
  { key: "account", label: "Account and HR", hint: "Registration and account updates" },
];

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function deviceName() {
  const ua = navigator.userAgent;
  const os = /iPhone|iPad/.test(ua) ? "iPhone/iPad" : /Android/.test(ua) ? "Android" : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "Device";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  return `${os} · ${browser}`;
}

/** Turn phone/browser notifications on or off for this device, and choose which kinds to receive. */
export function PushSettings({ publicKey, initialPrefs, deviceCount }: { publicKey: string | null; initialPrefs: Prefs; deviceCount: number }) {
  const [state, setState] = useState<State>("checking");
  const [prefs, setPrefs] = useState(initialPrefs);
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const check = async () => {
      const ios = /iPhone|iPad/.test(navigator.userAgent);
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        return setState(ios && !standalone ? "ios-install" : "unsupported");
      }
      if (Notification.permission === "denied") return setState("denied");
      const reg = await navigator.serviceWorker.register("/sw.js");
      const sub = await reg.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    };
    check().catch(() => setState("unsupported"));
  }, []);

  const turnOn = () =>
    startTransition(async () => {
      setMessage(undefined);
      if (!publicKey) return setMessage({ ok: false, text: "Phone notifications are not set up on the server yet." });
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) });
      const json = sub.toJSON();
      const r = await savePushSubscription({ endpoint: json.endpoint, keys: json.keys, device: deviceName() });
      if (!r.ok) return setMessage({ ok: false, text: r.error });
      setState("on");
      setMessage({ ok: true, text: r.message ?? "On." });
    });

  const turnOff = () =>
    startTransition(async () => {
      setMessage(undefined);
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await removePushSubscription({ endpoint: sub.endpoint });
        await sub.unsubscribe();
      }
      setState("off");
      setMessage({ ok: true, text: "Notifications are off for this device." });
    });

  const toggle = (key: keyof Prefs) => {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    startTransition(async () => {
      const r = await saveNotificationPreferences(next);
      if (!r.ok) {
        setPrefs(prefs);
        setMessage({ ok: false, text: r.error });
      }
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <Smartphone className="size-5" aria-hidden />
          </span>
          <div className="text-sm">
            <p className="font-semibold text-ink">Notifications on this device</p>
            <p className="text-ink-muted">
              {state === "on" && "On. You will get alerts even when the portal is closed."}
              {state === "off" && "Get an alert on your phone or computer for new tasks, reviews and tickets."}
              {state === "checking" && "Checking this browser…"}
              {state === "denied" && "Blocked in this browser. Allow notifications for this site in the browser settings, then reload."}
              {state === "unsupported" && "This browser cannot show notifications. Try Chrome, Edge, Firefox or Safari."}
              {state === "ios-install" && "On iPhone, first add the portal to your Home Screen: tap Share, then Add to Home Screen. Open it from there and turn notifications on."}
            </p>
            {deviceCount > 0 ? <p className="mt-0.5 text-xs text-ink-subtle">Turned on for {deviceCount} {deviceCount === 1 ? "device" : "devices"}.</p> : null}
          </div>
        </div>
        {state === "off" ? (
          <Button onClick={turnOn} disabled={pending} className="shrink-0">
            <BellRing className="size-4" aria-hidden /> {pending ? "Turning on…" : "Turn on"}
          </Button>
        ) : state === "on" ? (
          <Button variant="secondary" onClick={turnOff} disabled={pending} className="shrink-0">
            <BellOff className="size-4" aria-hidden /> Turn off
          </Button>
        ) : null}
      </div>
      {message ? <Alert tone={message.ok ? "success" : "danger"}>{message.text}</Alert> : null}
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-ink">Send me alerts for</legend>
        <ul className="divide-y divide-line rounded-xl border border-line">
          {PREF_LABELS.map(({ key, label, hint }) => (
            <li key={key}>
              <label className="flex cursor-pointer items-center justify-between gap-4 px-4 py-3">
                <span className="text-sm">
                  <span className="block font-medium text-ink">{label}</span>
                  <span className="block text-ink-subtle">{hint}</span>
                </span>
                <input type="checkbox" checked={prefs[key]} onChange={() => toggle(key)} className="size-5 shrink-0 accent-brand-600" />
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
    </div>
  );
}
