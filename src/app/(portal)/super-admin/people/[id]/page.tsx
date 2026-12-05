import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/shell/portal-shell";
import { PersonEditForm } from "@/components/forms/person-edit-form";
import { SetPasswordCard } from "@/components/forms/set-password-card";
import { ResendInviteButton } from "@/components/forms/resend-invite-button";
import { requireRole } from "@/lib/auth/context";
import { ROLE_LABELS, type AppRole } from "@/lib/auth/roles";
import { companyOptions } from "@/lib/data/companies";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import { ACCOUNT_STATUSES, EMPLOYMENT_TYPES } from "@/lib/validation/people";

export const metadata = { title: "Edit person" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditPersonPage({ params }: PageProps<"/super-admin/people/[id]">) {
  const ctx = await requireRole("super_admin");
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const supabase = await createClient();
  const [profile, roles, assignment, employment, companies] = await Promise.all([
    supabase.from("profiles").select("id, full_name, email, username, employee_code, phone, account_status, created_at").eq("id", id).maybeSingle(),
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
  ]);
  if (profile.error) throw new Error(profile.error.message);
  if (!profile.data) notFound();
  const p = profile.data;
  const roleList = (roles.data ?? []).map((r) => r.role as AppRole);
  const isEmployee = roleList.includes("employee");
  const status = (ACCOUNT_STATUSES as readonly string[]).includes(p.account_status) ? p.account_status : "active";
  const type = employment.data?.employment_type;

  return (
    <>
      <Link href="/super-admin/people" className="mb-4 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> People & roles
      </Link>
      <PageHeader
        title={p.full_name || p.email}
        description={`Account created ${formatDateTime(p.created_at)}`}
        actions={
          <div className="flex flex-wrap gap-1">
            {roleList.map((r) => (
              <Badge key={r} tone={r === "super_admin" ? "brand" : "neutral"}>{ROLE_LABELS[r]}</Badge>
            ))}
          </div>
        }
      />
      {p.account_status === "invited" ? (
        <Card className="mb-6 flex flex-col gap-3 p-6 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-ink">Waiting for first sign-in</h2>
            <p className="mt-1 text-sm text-ink-muted">If their link expired or did not open, send a new one. Invitation links work once.</p>
          </div>
          <ResendInviteButton userId={p.id} />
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
    </>
  );
}
