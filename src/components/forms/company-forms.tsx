"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { companySchema, type CompanyInput } from "@/lib/validation/people";
import { addDepartment, assignCompanyHead, createCompany, setCompanyStatus, updateCompany } from "@/server/actions/companies";

type Msg = { ok: boolean; text: string } | undefined;

export function CompanyForm({ company }: { company?: CompanyInput & { id: string } }) {
  const router = useRouter();
  const [msg, setMsg] = useState<Msg>();
  const [pending, start] = useTransition();
  const { register, handleSubmit, reset, formState: { errors } } = useForm<CompanyInput>({
    resolver: zodResolver(companySchema),
    defaultValues: company ?? { timezone: "Asia/Karachi" },
  });
  const field = (name: keyof CompanyInput, label: string, type = "text") => (
    <div>
      <Label htmlFor={`c-${name}`}>{label}</Label>
      <Input id={`c-${name}`} type={type} aria-invalid={Boolean(errors[name])} aria-describedby={errors[name] ? `c-${name}-error` : undefined} {...register(name)} />
      <FieldError id={`c-${name}-error`} message={errors[name]?.message} />
    </div>
  );
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={handleSubmit((values) =>
        start(async () => {
          const r = company ? await updateCompany(company.id, values) : await createCompany(values);
          setMsg(r.ok ? { ok: true, text: r.message ?? "Saved." } : { ok: false, text: r.error });
          if (r.ok && !company) {
            reset({ timezone: "Asia/Karachi" });
            if (r.data?.id) router.push(`/super-admin/companies/${r.data.id}`);
          }
        }),
      )}
    >
      {msg ? <Alert tone={msg.ok ? "success" : "danger"}>{msg.text}</Alert> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        {field("name", "Company name")}
        {field("code", "Short code")}
        {field("legalName", "Legal name")}
        {field("email", "Email", "email")}
        {field("phone", "Phone")}
        {field("timezone", "Time zone")}
      </div>
      {field("address", "Address")}
      <Button type="submit" disabled={pending}>
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
        {company ? "Save changes" : "Create company"}
      </Button>
    </form>
  );
}

export function CompanyStatusButtons({ id, status }: { id: string; status: string }) {
  const [msg, setMsg] = useState<Msg>();
  const [pending, start] = useTransition();
  const [confirming, setConfirming] = useState<"suspended" | "archived" | null>(null);
  const run = (s: "active" | "suspended" | "archived") =>
    start(async () => {
      const r = await setCompanyStatus(id, s);
      setMsg(r.ok ? { ok: true, text: r.message ?? "Updated." } : { ok: false, text: r.error });
      setConfirming(null);
    });
  return (
    <div className="space-y-3">
      {msg ? <Alert tone={msg.ok ? "success" : "danger"}>{msg.text}</Alert> : null}
      {confirming ? (
        <div className="rounded-lg border border-warning-600/30 bg-warning-50 p-3 text-sm">
          <p className="text-ink">
            {confirming === "archived" ? "Archive" : "Suspend"} this company? Staff keep their history, and you can make it active again later.
          </p>
          <div className="mt-3 flex gap-2">
            <Button size="sm" variant="dark" disabled={pending} onClick={() => run(confirming)}>Yes, {confirming === "archived" ? "archive" : "suspend"}</Button>
            <Button size="sm" variant="secondary" onClick={() => setConfirming(null)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {status !== "active" ? <Button size="sm" variant="secondary" disabled={pending} onClick={() => run("active")}>Make active</Button> : null}
          {status === "active" ? <Button size="sm" variant="secondary" onClick={() => setConfirming("suspended")}>Suspend</Button> : null}
          {status !== "archived" ? <Button size="sm" variant="secondary" onClick={() => setConfirming("archived")}>Archive</Button> : null}
        </div>
      )}
    </div>
  );
}

export function DepartmentForm({ companyId }: { companyId: string }) {
  const [msg, setMsg] = useState<Msg>();
  const [name, setName] = useState("");
  const [pending, start] = useTransition();
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await addDepartment({ companyId, name });
          setMsg(r.ok ? { ok: true, text: r.message ?? "Added." } : { ok: false, text: r.error });
          if (r.ok) setName("");
        });
      }}
    >
      {msg ? <Alert tone={msg.ok ? "success" : "danger"}>{msg.text}</Alert> : null}
      <div className="flex gap-2">
        <label htmlFor="dept-name" className="sr-only">Department name</label>
        <Input id="dept-name" placeholder="New department name" value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" variant="secondary" disabled={pending || name.trim().length < 2}>Add</Button>
      </div>
    </form>
  );
}

export function HeadForm({ companyId, admins, currentHeadId }: { companyId: string; admins: { id: string; name: string }[]; currentHeadId?: string }) {
  const [msg, setMsg] = useState<Msg>();
  const [value, setValue] = useState(currentHeadId ?? "");
  const [pending, start] = useTransition();
  if (admins.length === 0) return <p className="text-sm text-ink-subtle">Invite an Admin first; only Admins can be Company Head.</p>;
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await assignCompanyHead(companyId, value);
          setMsg(r.ok ? { ok: true, text: r.message ?? "Updated." } : { ok: false, text: r.error });
        });
      }}
    >
      {msg ? <Alert tone={msg.ok ? "success" : "danger"}>{msg.text}</Alert> : null}
      <div className="flex gap-2">
        <label htmlFor="head" className="sr-only">Company Head</label>
        <Select id="head" value={value} onChange={(e) => setValue(e.target.value)}>
          <option value="">Choose an Admin</option>
          {admins.map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </Select>
        <Button type="submit" variant="secondary" disabled={pending || !value || value === currentHeadId}>Assign</Button>
      </div>
    </form>
  );
}
