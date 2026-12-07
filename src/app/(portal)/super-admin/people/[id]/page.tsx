import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, BarChart3 } from "lucide-react";
import { PositionsManager } from "@/components/staff/positions-manager";
import { ScopeEditor } from "@/components/staff/scope-editor";
import { TaskAssignerCard } from "@/components/tasks/task-assigner-card";
import { buttonVariants } from "@/components/ui/button";
import { CardHeader } from "@/components/ui/card";
import { loadPositions, peopleOptions } from "@/lib/data/staff";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/shell/portal-shell";
import { PersonEditForm } from "@/components/forms/person-edit-form";
import { ResetPersonCard } from "@/components/admin/reset-controls";
import { SetPasswordCard } from "@/components/forms/set-password-card";
import { ResendInviteButton } from "@/components/forms/resend-invite-button";
import { requireRole } from "@/lib/auth/context";
import { ROLE_LABELS, type AppRole } from "@/lib/auth/roles";
import { companyOptions } from "@/lib/data/companies";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import { ACCOUNT_STATUSES, EMPLOYMENT_TYPES } from "@/lib/validation/people";

export const metadata = { title: "Person details" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditPersonPage({ params }: PageProps<"/super-admin/people/[id]">) {
  const ctx = await requireRole("super_admin");
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const supabase = await createClient();
  const [profile, roles, assignment, employment, companies, placements, adminScope, hrScope, positions, people, delegates] = await Promise.all([
    supabase.from("profiles").select("id, full_name, email, username, employee_code, phone, account_status, onboarding_status, created_at, updated_at").eq("id", id).maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", id),
    supabase
      .from("company_assignments")
      .select("company_id, department_id, designation")
      .eq("user_id", id)
      .eq("is_primary", true)
      .eq("status", "active")
      .order("created_at")
      .limit(1)
      .maybeSingle(),
    supabase.from("employee_employment").select("employment_type, joining_date").eq("user_id", id).maybeSingle(),
    companyOptions(supabase),
    supabase.from("company_assignments").select("designation, is_primary, companies(name), departments(name)").eq("user_id", id).eq("status", "active"),
    supabase.from("admin_assignments").select("company_id, companies(name), departments(name)").eq("admin_id", id).eq("status", "active"),
    supabase.from("hr_assignments").select("company_id, companies(name)").eq("hr_id", id).eq("status", "active"),
    loadPositions(supabase, id),
    peopleOptions(supabase),
    supabase.from("task_delegates").select("company_id").eq("user_id", id),
  ]);
  const nameOf = (v: unknown) => (v as { name: string } | null)?.name;
  const placementList = (placements.data ?? []).map(
    (a) => [nameOf(a.companies), nameOf(a.departments), a.designation].filter(Boolean).join(" · ") + (a.is_primary ? " (primary)" : ""),
  );
  const adminList = (adminScope.data ?? []).map((a) => [nameOf(a.companies), nameOf(a.departments) ?? "whole company"].join(" · "));
  const hrList = (hrScope.data ?? []).map((h) => (h.company_id ? nameOf(h.companies) ?? "?" : "All companies (central HR)"));
  if (profile.error) throw new Error(profile.error.message);
  if (!profile.data) notFound();
  const p = profile.data;
  const roleList = (roles.data ?? []).map((r) => r.role as AppRole);
  const isEmployee = roleList.includes("employee");
  const status = (ACCOUNT_STATUSES as readonly string[]).includes(p.account_status) ? p.account_status : "active";
  const type = employment.data?.employment_type;
  const allowedAt = new Set((delegates.data ?? []).map((d) => d.company_id as string));
  const assignerCompanies = roleList.includes("admin") || roleList.includes("super_admin")
    ? []
    : [...new Map(positions.map((x) => [x.company_id, { id: x.company_id, name: x.company_name, allowed: allowedAt.has(x.company_id) }])).values()];

  return (
    <>
      <Link href="/super-admin/people" className="mb-4 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> People & roles
      </Link>
      <PageHeader
        title={p.full_name || p.email}
        description={`Account created ${formatDateTime(p.created_at)}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {roleList.map((r) => (
              <Badge key={r} tone={r === "super_admin" ? "brand" : "neutral"}>{ROLE_LABELS[r]}</Badge>
            ))}
            <Link href={`/performance?user=${p.id}`} className={buttonVariants({ variant: "secondary", size: "sm" })}>
              <BarChart3 className="size-4" aria-hidden /> Performance
            </Link>
          </div>
        }
      />
      <Card className="mb-6 p-6">
        <h2 className="mb-4 text-sm font-semibold text-ink">Overview</h2>
        <dl className="grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <Detail label="Sign-in email">{p.email}</Detail>
          <Detail label="Username">{p.username ?? "Not set"}</Detail>
          <Detail label="Employee ID">{p.employee_code ?? "Not set"}</Detail>
          <Detail label="Phone">{p.phone ?? "Not set"}</Detail>
          <Detail label="Account status">{p.account_status}</Detail>
          <Detail label="Last updated">{formatDateTime(p.updated_at)}</Detail>
          {placementList.length ? <Detail label="Company placement">{placementList.join(", ")}</Detail> : null}
          {roleList.includes("admin") ? <Detail label="Admin of">{adminList.length ? adminList.join(", ") : "No scope assigned"}</Detail> : null}
          {roleList.includes("hr") ? <Detail label="HR for">{hrList.length ? hrList.join(", ") : "No scope assigned"}</Detail> : null}
          {isEmployee ? (
            <Detail label="Registration">
              {p.onboarding_status.replaceAll("_", " ")}
              {["submitted", "returned", "approved"].includes(p.onboarding_status) ? (
                <>
                  {" · "}
                  <Link href={`/super-admin/registrations/${p.id}`} className="text-brand-700 hover:underline">View registration</Link>
                </>
              ) : null}
            </Detail>
          ) : null}
        </dl>
      </Card>
      {p.account_status === "invited" ? (
        <Card className="mb-6 flex flex-col gap-3 p-6 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-ink">Waiting for first sign-in</h2>
            <p className="mt-1 text-sm text-ink-muted">If their link expired or did not open, send a new one. Invitation links work once.</p>
          </div>
          <ResendInviteButton userId={p.id} />
        </Card>
      ) : null}
      <Card className="mb-6">
        <CardHeader
          title="Positions and working hours"
          description="Give one person several positions, in one or more companies (for example HR Officer and Developer). Each has its own hours and senior."
        />
        <div className="p-5">
          <PositionsManager userId={p.id} positions={positions} companies={companies} people={people} canEdit />
        </div>
      </Card>
      {assignerCompanies.length ? <TaskAssignerCard userId={p.id} companies={assignerCompanies} /> : null}
      {roleList.includes("admin") || roleList.includes("hr") ? (
        <Card className="mb-6">
          <CardHeader title="Company access" description="Which companies this person manages as Admin or covers as HR." />
          <div className="grid gap-8 p-5 lg:grid-cols-2">
            {roleList.includes("admin") ? (
              <ScopeEditor userId={p.id} kind="admin" companies={companies} selected={[...new Set((adminScope.data ?? []).map((a) => a.company_id as string))]} />
            ) : null}
            {roleList.includes("hr") ? (
              <ScopeEditor userId={p.id} kind="hr" companies={companies} selected={(hrScope.data ?? []).map((h) => h.company_id as string | null).filter((x): x is string => Boolean(x))} />
            ) : null}
          </div>
        </Card>
      ) : null}
      <Card className="p-6">
        <PersonEditForm
          isEmployee={isEmployee}
          isSelf={p.id === ctx.userId}
          companies={companies}
          initial={{
            userId: p.id,
            fullName: p.full_name ?? "",
            email: p.email,
            employeeCode: p.employee_code ?? "",
            username: p.username ?? "",
            phone: p.phone ?? "",
            accountStatus: status as (typeof ACCOUNT_STATUSES)[number],
            companyId: assignment.data?.company_id ?? "",
            departmentId: assignment.data?.department_id ?? "",
            designation: assignment.data?.designation ?? "",
            employmentType: (EMPLOYMENT_TYPES as readonly string[]).includes(type) ? (type as (typeof EMPLOYMENT_TYPES)[number]) : "permanent",
            joiningDate: employment.data?.joining_date ?? "",
          }}
        />
      </Card>
      {p.id !== ctx.userId ? (
        <Card className="mt-6 p-6">
          <SetPasswordCard userId={p.id} name={p.full_name || p.email} />
        </Card>
      ) : null}
      {p.id !== ctx.userId ? (
        <Card className="mt-6 border-danger-600/30 p-6">
          <ResetPersonCard userId={p.id} name={p.full_name || p.email} email={p.email} />
        </Card>
      ) : null}
    </>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-ink-subtle">{label}</dt>
      <dd className="mt-1 break-words text-ink">{children}</dd>
    </div>
  );
}
