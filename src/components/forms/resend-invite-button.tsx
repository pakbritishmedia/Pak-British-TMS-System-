"use client";

import { useState, useTransition } from "react";
import { Loader2, Mail } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { resendInvitation } from "@/server/actions/people";

export function ResendInviteButton({ userId }: { userId: string }) {
  const [result, setResult] = useState<{ ok: boolean; text: string }>();
  const [pending, startTransition] = useTransition();
  return (
    <div className="space-y-3">
      <Button
        type="button"
        variant="secondary"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setResult(undefined);
            const r = await resendInvitation({ userId });
            setResult(r.ok ? { ok: true, text: r.message ?? "Invitation sent." } : { ok: false, text: r.error });
          })
        }
      >
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Mail className="size-4" aria-hidden />}
        Resend invitation
      </Button>
      {result ? <Alert tone={result.ok ? "success" : "danger"}>{result.text}</Alert> : null}
    </div>
  );
}
