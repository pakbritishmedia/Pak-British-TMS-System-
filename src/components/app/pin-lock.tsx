"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import Image from "next/image";
import { Delete, LockKeyhole } from "lucide-react";
import { cn } from "@/lib/utils";
import { verifyAppPin } from "@/server/actions/pin";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"] as const;

/** Full-screen lock for the installed app: unlock with the 4-digit PIN, or go back to password sign-in. */
export function PinLock({ onUnlock, onUsePassword }: { onUnlock: () => void; onUsePassword: (reason?: string) => void }) {
  const [pin, setPin] = useState("");
  const [message, setMessage] = useState<string>();
  const [shake, setShake] = useState(false);
  const [pending, startTransition] = useTransition();

  const submit = useCallback(
    (value: string) =>
      startTransition(async () => {
        const r = await verifyAppPin(value);
        if (r.result === "ok") return onUnlock();
        if (r.result === "locked") return onUsePassword("Too many wrong PINs. Sign in with your password, then set a new PIN.");
        if (r.result === "signed-out") return onUsePassword();
        setPin("");
        setShake(true);
        window.setTimeout(() => setShake(false), 400);
        setMessage(r.triesLeft > 0 ? `Wrong PIN. ${r.triesLeft} ${r.triesLeft === 1 ? "try" : "tries"} left.` : "Could not check the PIN. Try again.");
      }),
    [onUnlock, onUsePassword],
  );

  const press = useCallback(
    (key: string) => {
      if (pending) return;
      if (key === "del") return setPin(pin.slice(0, -1));
      if (pin.length >= 4) return;
      setMessage(undefined);
      const next = pin + key;
      setPin(next);
      if (next.length === 4) submit(next);
    },
    [pending, pin, submit],
  );

  // Hardware and on-screen keyboards work too.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") press("del");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press]);

  return (
    <div
      className="fixed inset-0 z-[110] flex flex-col bg-canvas"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-title"
      style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "max(1.5rem, env(safe-area-inset-bottom))" }}
    >
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-96"
        style={{ background: "radial-gradient(90% 70% at 50% 0%, rgb(185 28 43 / 0.14), transparent 70%), radial-gradient(50% 40% at 100% 10%, rgb(199 154 44 / 0.16), transparent 70%)" }}
        aria-hidden
      />
      <div className="relative mx-auto flex w-full max-w-sm flex-1 flex-col items-center justify-center px-6">
        <span className="flex size-20 items-center justify-center rounded-3xl bg-surface shadow-[0_10px_30px_-8px_rgb(16_24_40/0.25)] ring-1 ring-line">
          <Image src="/icons/icon-192.png" alt="" width={64} height={64} className="size-14 rounded-2xl" />
        </span>
        <h1 id="pin-title" className="mt-6 flex items-center gap-2 text-xl font-semibold text-ink">
          <LockKeyhole className="size-5 text-brand-600" aria-hidden /> Enter your PIN
        </h1>
        <p className="mt-1 text-sm text-ink-muted">Pak British Portal is locked.</p>

        <div className={cn("mt-8 flex gap-4", shake && "animate-[pin-shake_0.35s_ease-in-out]")} aria-live="polite" aria-label={`${pin.length} of 4 digits entered`}>
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={cn(
                "size-4 rounded-full border-2 transition-all",
                i < pin.length ? "scale-110 border-brand-600 bg-brand-600" : "border-ink-subtle/50 bg-transparent",
              )}
            />
          ))}
        </div>
        <p role="alert" className="mt-4 h-5 text-sm font-medium text-danger-600">{message}</p>

        <div className="mt-4 grid w-full grid-cols-3 gap-3">
          {KEYS.map((k, i) =>
            k === "" ? (
              <span key={i} />
            ) : (
              <button
                key={i}
                type="button"
                onClick={() => press(k)}
                disabled={pending}
                aria-label={k === "del" ? "Delete last digit" : k}
                className={cn(
                  "flex h-16 items-center justify-center rounded-2xl text-2xl font-medium transition active:scale-95 disabled:opacity-60",
                  k === "del" ? "text-ink-muted active:bg-line/60" : "bg-surface text-ink shadow-[0_1px_2px_rgb(16_24_40/0.06)] ring-1 ring-line active:bg-brand-50",
                )}
              >
                {k === "del" ? <Delete className="size-6" aria-hidden /> : k}
              </button>
            ),
          )}
        </div>

        <button type="button" onClick={() => onUsePassword()} className="mt-8 text-sm font-medium text-brand-700 hover:underline">
          Forgot PIN? Sign in with password
        </button>
      </div>
    </div>
  );
}
