"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError, FieldHint, Input, Label } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import {
  ACCOUNT_STATUSES,
  ACCOUNT_STATUS_LABELS,
  EMPLOYMENT_TYPES,
  EMPLOYMENT_TYPE_LABELS,
  personEditSchema,
  type PersonEditInput,
} from "@/lib/validation/people";
import { updatePerson } from "@/server/actions/people";
import type { CompanyOption } from "./invite-form";

export function PersonEditForm({
  initial,
  companies,
  isEmployee,
  isSelf,
  canChangeStatus = true,
}: {
  initial: PersonEditInput;
  companies: CompanyOption[];
  isEmployee: boolean;
  isSelf: boolean;
  canChangeStatus?: boolean;
}) {
  const router = useRouter();
  const [result, setResult] = useState<{ ok: boolean; text: string }>();
  const [pending, startTransition] = useTransition();
  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors, isDirty },
  } = useForm<PersonEditInput>({ resolver: zodResolver(personEditSchema), defaultValues: initial });
  const companyId = useWatch({ control, name: "companyId" });
  const email = useWatch({ control, name: "email" });
  const status = useWatch({ control, name: "accountStatus" });
  const departments = companies.find((c) => c.id === companyId)?.departments ?? [];
  const emailChanged = (email ?? "").trim().toLowerCase() !== (initial.email ?? "").toLowerCase();

  const err = (name: keyof PersonEditInput) => ({
    "aria-invalid": Boolean(errors[name]),
    "aria-describedby": errors[name] ? `${name}-error` : undefined,
  });

  return (
    <form
      noValidate
      className="space-y-6"
      onSubmit={handleSubmit((values) =>
        startTransition(async () => {
          setResult(undefined);
          const r = await updatePerson(values);
          if (r.ok) {
            setResult({ ok: true, text: r.message ?? "Changes saved." });
            router.refresh();
          } else setResult({ ok: false, text: r.error });
        }),
      )}
    >
      {result ? <Alert tone={result.ok ? "success" : "danger"}>{result.text}</Alert> : null}
      <input type="hidden" {...register("userId")} />

      <fieldset className="space-y-5">
        <legend className="mb-3 text-sm font-semibold text-ink">Account</legend>
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <Label htmlFor="fullName">Full name</Label>
            <Input id="fullName" autoComplete="off" {...err("fullName")} {...register("fullName")} />
            <FieldError id="fullName-error" message={errors.fullName?.message} />
          </div>
          <div>
            <Label htmlFor="email">Sign-in email</Label>
            <Input id="email" type="email" autoComplete="off" {...err("email")} {...register("email")} />
            <FieldError id="email-error" message={errors.email?.message} />
            {emailChanged && !errors.email ? (
              <FieldHint id="email-hint">From the next sign-in they use this email. Their password stays the same.</FieldHint>
            ) : null}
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
          <div>
            <Label htmlFor="phone">Phone</Label>
            <Input id="phone" type="tel" {...err("phone")} {...register("phone")} />
            <FieldError id="phone-error" message={errors.phone?.message} />
          </div>
          <div>
            <Label htmlFor="accountStatus">Account status</Label>
            <Select id="accountStatus" disabled={isSelf || !canChangeStatus} {...register("accountStatus")}>
              {ACCOUNT_STATUSES.filter((s) => s !== "invited" || initial.accountStatus === "invited").map((s) => (
                <option key={s} value={s}>{ACCOUNT_STATUS_LABELS[s]}</option>
              ))}
            </Select>
            {isSelf ? <FieldHint id="accountStatus-hint">You cannot change the status of your own account.</FieldHint> : null}
            {!isSelf && !canChangeStatus ? <FieldHint id="accountStatus-hint">Only a Super Admin can change account status.</FieldHint> : null}
            {!isSelf && (status === "suspended" || status === "deactivated") && status !== initial.accountStatus ? (
              <FieldHint id="accountStatus-hint">Saving signs them out everywhere and blocks sign-in until you set the account back to Active.</FieldHint>
            ) : null}
          </div>
        </div>
      </fieldset>

      {isEmployee ? (
        <fieldset className="space-y-5 border-t border-line pt-6">
          <legend className="mb-3 text-sm font-semibold text-ink">Main position and employment</legend>
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <Label htmlFor="companyId">Company</Label>
              <Select
                id="companyId"
                {...err("companyId")}
                {...register("companyId", { onChange: () => setValue("departmentId", "") })}
              >
                <option value="">Keep as is</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="departmentId">Department</Label>
              <Select id="departmentId" {...register("departmentId")} disabled={departments.length === 0}>
                <option value="">{departments.length ? "No department" : "No departments yet"}</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="designation">Designation</Label>
              <Input id="designation" {...register("designation")} />
            </div>
            <div className="grid grid-cols-2 gap-5">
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
            </div>
          </div>
        </fieldset>
      ) : null}

      <div className="flex items-center gap-3 border-t border-line pt-6">
        <Button type="submit" disabled={pending || !isDirty}>
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          Save changes
        </Button>
        <p className="text-xs text-ink-subtle">Every change is recorded in the audit log.</p>
      </div>
    </form>
  );
}
