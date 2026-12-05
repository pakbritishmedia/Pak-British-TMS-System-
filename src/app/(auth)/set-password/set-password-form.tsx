"use client";

import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError, FieldHint, Input, Label } from "@/components/ui/field";
import { PASSWORD_RULES, setPasswordSchema, type SetPasswordInput } from "@/lib/validation/auth";
import { setPassword } from "../actions";

export function SetPasswordForm() {
  const [serverError, setServerError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<SetPasswordInput>({ resolver: zodResolver(setPasswordSchema) });

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={handleSubmit((values) =>
        startTransition(async () => {
          setServerError(undefined);
          const result = await setPassword(values);
          if (result?.error) setServerError(result.error);
        }),
      )}
    >
      {serverError ? <Alert tone="danger">{serverError}</Alert> : null}
      <div>
        <Label htmlFor="password">New password</Label>
        <Input
          id="password"
          type="password"
          autoComplete="new-password"
          autoFocus
          aria-invalid={Boolean(errors.password)}
          aria-describedby={errors.password ? "password-error" : "password-hint"}
          {...register("password")}
        />
        {errors.password ? <FieldError id="password-error" message={errors.password.message} /> : <FieldHint id="password-hint">{PASSWORD_RULES}</FieldHint>}
      </div>
      <div>
        <Label htmlFor="confirm">Repeat password</Label>
        <Input
          id="confirm"
          type="password"
          autoComplete="new-password"
          aria-invalid={Boolean(errors.confirm)}
          aria-describedby={errors.confirm ? "confirm-error" : undefined}
          {...register("confirm")}
        />
        <FieldError id="confirm-error" message={errors.confirm?.message} />
      </div>
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
        Save password
      </Button>
    </form>
  );
}
