"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { KeyRound } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldHint, Input, Label } from "@/components/ui/field";
import { removeAppPin, setAppPin } from "@/server/actions/pin";

const digitsOnly = (v: string) => v.replace(/\D/g, "").slice(0, 4);

/** Set, change or remove the 4-digit PIN that unlocks the installed app. */
export function PinSettings({ hasPin }: { hasPin: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(!hasPin);
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const [pending, startTransition] = useTransition();

  const save = () =>
    startTransition(async () => {
      setMsg(undefined);
      const r = await setAppPin({ pin, confirm });
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      setPin("");
      setConfirm("");
      setEditing(false);
      setMsg({ ok: true, text: r.message ?? "PIN saved." });
      router.refresh();
    });

  const remove = () =>
    startTransition(async () => {
      setMsg(undefined);
      const r = await removeAppPin();
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      setEditing(true);
      setMsg({ ok: true, text: r.message ?? "PIN removed." });
      router.refresh();
    });

  return (
    <div className="space-y-4 px-5 py-4">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><KeyRound className="size-5" aria-hidden /></span>
        <p className="text-sm text-ink-muted">
          {hasPin
            ? "Your PIN is on. The app asks for it each time you open it, and after 5 minutes in the background."
            : "Set a 4-digit PIN to get back into the app quickly, instead of typing your password each time."}{" "}
          After 5 wrong tries the PIN is turned off and you sign in with your password.
        </p>
      </div>
      {editing ? (
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div>
            <Label htmlFor="pin-new">{hasPin ? "New PIN" : "PIN"}</Label>
            <Input id="pin-new" type="password" inputMode="numeric" autoComplete="new-password" pattern="[0-9]{4}" maxLength={4} required value={pin} onChange={(e) => setPin(digitsOnly(e.target.value))} className="tracking-[0.6em]" aria-describedby="pin-hint" />
            <FieldHint id="pin-hint">4 digits. Avoid 1111 or 1234.</FieldHint>
          </div>
          <div>
            <Label htmlFor="pin-confirm">Type it again</Label>
            <Input id="pin-confirm" type="password" inputMode="numeric" autoComplete="new-password" pattern="[0-9]{4}" maxLength={4} required value={confirm} onChange={(e) => setConfirm(digitsOnly(e.target.value))} className="tracking-[0.6em]" />
          </div>
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" disabled={pending || pin.length !== 4 || confirm.length !== 4}>{pending ? "Saving…" : "Save PIN"}</Button>
            {hasPin ? <Button type="button" variant="secondary" onClick={() => setEditing(false)}>Cancel</Button> : null}
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={() => setEditing(true)}>Change PIN</Button>
          <Button type="button" variant="ghost" onClick={remove} disabled={pending}>Turn off PIN</Button>
        </div>
      )}
      {msg ? <Alert tone={msg.ok ? "success" : "danger"}>{msg.text}</Alert> : null}
    </div>
  );
}
