"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LogIn, LogOut } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/field";
import { Textarea } from "@/components/ui/select";
import { checkIn, checkOut } from "@/server/actions/staff";

/** Today's check-in / check-out control. */
export function AttendancePanel({ state, lateNoteRequired }: { state: "none" | "in" | "out"; lateNoteRequired: boolean }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [pending, startTransition] = useTransition();
  if (state === "out") return null;
  const isIn = state === "none";

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          setMessage(undefined);
          const r = isIn ? await checkIn({ note }) : await checkOut({ note });
          if (!r.ok) return setMessage({ ok: false, text: r.error });
          setNote("");
          setMessage({ ok: true, text: r.message ?? "Saved." });
          router.refresh();
        });
      }}
    >
      <div>
        <Label htmlFor="att-note">{isIn ? "Note (optional)" : "What did you work on today? (optional)"}</Label>
        <Textarea
          id="att-note"
          rows={2}
          maxLength={1000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={isIn ? (lateNoteRequired ? "If you are late, say why" : "e.g. Working from the Lahore office") : "A short summary for your senior"}
          className="min-h-16"
        />
      </div>
      {message ? <Alert tone={message.ok ? "success" : "danger"}>{message.text}</Alert> : null}
      <Button type="submit" size="lg" disabled={pending} variant={isIn ? "primary" : "dark"} className="w-full sm:w-auto">
        {isIn ? <LogIn className="size-5" aria-hidden /> : <LogOut className="size-5" aria-hidden />}
        {pending ? "Saving…" : isIn ? "Check in now" : "Check out now"}
      </Button>
    </form>
  );
}
