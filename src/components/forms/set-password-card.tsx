"use client";

import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, KeyRound, Loader2 } from "lucide-react";
import { z } from "zod";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError, FieldHint, Input, Label } from "@/components/ui/field";
import { adminPasswordSchema } from "@/lib/validation/people";
import { setUserPassword } from "@/server/actions/people";

type Values = z.input<typeof adminPasswordSchema>;

/** Super Admin: set a new password for someone, without email. */
export function SetPasswordCard({ userId, name }: { userId: string; name: string }) {
  const [result, setResult] = useState<{ ok: boolean; text: string }>();
  const [pending, startTransition] = useTransition();
  const [show, setShow] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(adminPasswordSchema), defaultValues: { userId, password: "" } });

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={handleSubmit((values) =>
        startTransition(async () => {
          setResult(undefined);
          const r = await setUserPassword(values);
          if (r.ok) {
            setResult({ ok: true, text: r.message ?? "Password changed." });
            reset({ userId, password: "" });
          } else setResult({ ok: false, text: r.error });
        }),
      )}
    >
      <div>
        <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
          <KeyRound className="size-4" aria-hidden /> Set a new password
        </h2>
        <p className="mt-1 text-sm text-ink-muted">
          Replaces {name}&apos;s current password straight away. No email is sent, so share it with them privately.
        </p>
      </div>
      {result ? <Alert tone={result.ok ? "success" : "danger"}>{result.text}</Alert> : null}
      <input type="hidden" {...register("userId")} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <div className="w-full max-w-sm">
          <Label htmlFor="new-password">New password</Label>
          <div className="relative">
            <Input
              id="new-password"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              className="pr-11"
              aria-invalid={Boolean(errors.password)}
              aria-describedby={errors.password ? "new-password-error" : "new-password-hint"}
              {...register("password")}
            />
            <button
              type="button"
              onClick={() => setShow((v) => !v)}
              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-ink-subtle hover:text-ink"
              aria-label={show ? "Hide password" : "Show password"}
              aria-pressed={show}
            >
              {show ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
            </button>
          </div>
          <FieldError id="new-password-error" message={errors.password?.message} />
          {!errors.password ? <FieldHint id="new-password-hint">At least 10 characters, with a letter and a number.</FieldHint> : null}
        </div>
        <Button type="submit" variant="secondary" disabled={pending} className="sm:mt-7">
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          Set password
        </Button>
      </div>
    </form>
  );
}
