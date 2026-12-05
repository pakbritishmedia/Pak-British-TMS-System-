"use client";

import { useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError, FieldHint, Input, Label } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { EMPLOYMENT_TYPES, EMPLOYMENT_TYPE_LABELS, inviteSchema, type InviteInput } from "@/lib/validation/people";
import { inviteAccount } from "@/server/actions/people";

export type CompanyOption = { id: string; name: string; departments: { id: string; name: string }[] };
type Role = "employee" | "admin" | "hr";
const ROLE_LABEL: Record<Role, string> = { employee: "Employee", admin: "Admin / Company Head", hr: "HR officer" };

export function InviteForm({ roles, companies, invitationsReady }: { roles: Role[]; companies: CompanyOption[]; invitationsReady: boolean }) {
  const [result, setResult] = useState<{ ok: boolean; text: string }>();
  const [pending, startTransition] = useTransition();
  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<InviteInput>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { role: roles[0], employmentType: "permanent", hrScope: "company", access: "email", password: "", companyId: companies.length === 1 ? companies[0].id : "" },
  });
  const role = useWatch({ control, name: "role" });
  const hrScope = useWatch({ control, name: "hrScope" });
  const companyId = useWatch({ control, name: "companyId" });
  const access = useWatch({ control, name: "access" });
  const [showPassword, setShowPassword] = useState(false);
  const departments = companies.find((c) => c.id === companyId)?.departments ?? [];
  const showCompany = role !== "hr" || hrScope === "company";

  const err = (name: keyof InviteInput) => ({
    "aria-invalid": Boolean(errors[name]),
    "aria-describedby": errors[name] ? `${name}-error` : undefined,
  });

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={handleSubmit((values) =>
        startTransition(async () => {
          setResult(undefined);
          const r = await inviteAccount(values);
          if (r.ok) {
            setResult({ ok: true, text: r.message ?? "Invitation sent." });
            reset({ ...values, fullName: "", email: "", employeeCode: "", username: "", designation: "", password: "" });
          } else setResult({ ok: false, text: r.error });
        }),
      )}
    >
      {!invitationsReady ? (
        <Alert tone="warning" title="Account creation is not configured">
          Add <code>SUPABASE_SECRET_KEY</code> to the server environment to create accounts.
        </Alert>
      ) : null}
      {result ? <Alert tone={result.ok ? "success" : "danger"}>{result.text}</Alert> : null}

      {roles.length > 1 ? (
        <div>
          <Label htmlFor="role">Account type</Label>
          <Select id="role" {...register("role")}>
            {roles.map((r) => (
              <option key={r} value={r}>{ROLE_LABEL[r]}</option>
            ))}
          </Select>
        </div>
      ) : (
        <input type="hidden" {...register("role")} />
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <Label htmlFor="fullName">Full name</Label>
          <Input id="fullName" autoComplete="off" {...err("fullName")} {...register("fullName")} />
          <FieldError id="fullName-error" message={errors.fullName?.message} />
        </div>
        <div>
          <Label htmlFor="email">Work email</Label>
          <Input id="email" type="email" autoComplete="off" {...err("email")} {...register("email")} />
          <FieldError id="email-error" message={errors.email?.message} />
        </div>
        <div>
          <Label htmlFor="employeeCode">Employee ID</Label>
          <Input id="employeeCode" {...err("employeeCode")} {...register("employeeCode")} />
          <FieldError id="employeeCode-error" message={errors.employeeCode?.message} />
        </div>
        <div>
          <Label htmlFor="username">Username</Label>
          <Input id="username" autoComplete="off" {...err("username")} {...register("username")} />
          <FieldError id="username-error" message={errors.username?.message} />
        </div>
      </div>

      {role === "hr" ? (
        <div>
          <Label htmlFor="hrScope">HR scope</Label>
          <Select id="hrScope" {...register("hrScope")}>
            <option value="company">One company</option>
            <option value="central">Central HR (all companies)</option>
          </Select>
        </div>
      ) : null}

      {showCompany ? (
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <Label htmlFor="companyId">Company</Label>
            <Select id="companyId" {...err("companyId")} {...register("companyId")}>
              <option value="">Choose a company</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
            <FieldError id="companyId-error" message={errors.companyId?.message} />
          </div>
          <div>
            <Label htmlFor="departmentId">Department</Label>
            <Select id="departmentId" {...register("departmentId")} disabled={departments.length === 0}>
              <option value="">{departments.length ? (role === "admin" ? "Whole company" : "No department") : "No departments yet"}</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </Select>
            {role === "admin" ? <FieldHint id="departmentId-hint">Choosing a department limits this admin to it.</FieldHint> : null}
          </div>
        </div>
      ) : null}

      <div className="grid gap-5 sm:grid-cols-3">
        <div>
          <Label htmlFor="designation">Designation</Label>
          <Input id="designation" {...register("designation")} />
        </div>
        {role === "employee" ? (
          <>
            <div>
              <Label htmlFor="employmentType">Employment type</Label>
              <Select id="employmentType" {...register("employmentType")}>
                {EMPLOYMENT_TYPES.map((t) => (
                  <option key={t} value={t}>{EMPLOYMENT_TYPE_LABELS[t]}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="joiningDate">Joining date</Label>
              <Input id="joiningDate" type="date" {...err("joiningDate")} {...register("joiningDate")} />
              <FieldError id="joiningDate-error" message={errors.joiningDate?.message} />
            </div>
          </>
        ) : null}
      </div>

      <fieldset className="space-y-3 rounded-lg border border-line p-4">
        <legend className="px-1 text-sm font-medium text-ink">How they get access</legend>
        <label className="flex items-start gap-3 text-sm">
          <input type="radio" value="email" className="mt-1" {...register("access")} />
          <span>
            <span className="font-medium text-ink">Email them an invitation</span>
            <span className="block text-ink-muted">They choose their own password from the email link.</span>
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="radio" value="password" className="mt-1" {...register("access")} />
          <span>
            <span className="font-medium text-ink">Set a password now</span>
            <span className="block text-ink-muted">No email is sent. You share the password with them yourself.</span>
          </span>
        </label>
        {access === "password" ? (
          <div className="max-w-sm pl-7">
            <Label htmlFor="password">Password</Label>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                className="pr-11"
                {...err("password")}
                {...register("password")}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-ink-subtle hover:text-ink"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
              >
                {showPassword ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
              </button>
            </div>
            <FieldError id="password-error" message={errors.password?.message} />
            {!errors.password ? <FieldHint id="password-hint">At least 10 characters, with a letter and a number.</FieldHint> : null}
          </div>
        ) : null}
      </fieldset>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending || !invitationsReady}>
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          {access === "password" ? "Create account" : "Send invitation"}
        </Button>
        <p className="text-xs text-ink-subtle">
          {access === "password"
            ? "They can sign in with their email or username. Ask them to change the password under My account."
            : "They receive an email link to set their own password."}
        </p>
      </div>
    </form>
  );
}
