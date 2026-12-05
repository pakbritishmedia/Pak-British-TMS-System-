import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, BarChart3 } from "lucide-react";
import { PageHeader } from "@/components/shell/portal-shell";
import { PersonEditForm } from "@/components/forms/person-edit-form";
import { PositionsManager } from "@/components/staff/positions-manager";
import { PerformanceSection } from "@/components/staff/performance-section";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/context";
import { ROLE_LABELS, type AppRole } from "@/lib/auth/roles";
import { companyOptions } from "@/lib/data/companies";
import { loadPerformance, loadPositions, loadSettings, peopleOptions } from "@/lib/data/staff";
import { createClient } from "@/lib/supabase/server";
import { ACCOUNT_STATUSES, EMPLOYMENT_TYPES } from "@/lib/validation/people";

export const metadata = { title: "Employee" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AdminEmployeePage({ params }: PageProps<"/admin/employees/[id]">) {
  const ctx = await requireRole("admin");
  const { id } = await params;
  if (!UUID.test(id) || id === ctx.userId) notFound();
  const supabase = await createClient();
  const [profile, roles, positions, companies, people, settings, employment, perf] = await Promise.all([
    supabase.from("profiles").select("id, full_name, email, username, employee_code, phone, account_status").eq("id", id).maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", id),
    loadPositions(supabase, id),
    companyOptions(supabase, ctx.adminCompanyIds),
    peopleOptions(supabase),
    loadSettings(supabase),
    supabase.from("employee_employment").select("employment_type, joining_date").eq("user_id", id).maybeSingle(),
    loadPerformance(supabase, id, 8),
  ]);
  if (!profile.data) notFound();
  const p = profile.data;
  const roleList = (roles.data ?? []).map((r) => r.role as AppRole);
  const employeeOnly = !roleList.some((r) => r !== "employee");
  const primary = positions.find((x) => x.is_primary);
  const ownPositions = positions.filter((x) => ctx.adminCompanyIds.includes(x.company_id));
  const type = employment.data?.employment_type;

  return (
    <>
      <Link href="/admin/employees" className="mb-4 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Employees
      </Link>
      <PageHeader
        title={p.full_name || p.email}
        description={[p.employee_code, p.email].filter(Boolean).join(" · ")}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {roleList.map((r) => <Badge key={r}>{ROLE_LABELS[r]}</Badge>)}
            <Link href={`/performance?user=${p.id}`} className={buttonVariants({ variant: "secondary", size: "sm" })}>
              <BarChart3 className="size-4" aria-hidden /> Full performance
            </Link>
          </div>
        }
      />
      <Card className="mb-6">
        <CardHeader title="Positions and working hours" description="A person can hold several positions in one or more companies. You can change positions in your own companies." />
        <div className="p-5">
          <PositionsManager userId={p.id} positions={positions} companies={companies} people={people} canEdit />
          {ownPositions.length < positions.length ? (
            <p className="mt-3 text-xs text-ink-subtle">Positions in other companies are managed by those companies&apos; Admins.</p>
          ) : null}
        </div>
      </Card>
      <div className="mb-6">
        <PerformanceSection weeks={perf} />
      </div>
      {employeeOnly && settings?.admin_can_edit_employees ? (
        <Card className="p-6">
          <PersonEditForm
            isEmployee
            isSelf={false}
            canChangeStatus={settings.admin_can_suspend_employees}
            companies={companies}
            initial={{
              userId: p.id,
              fullName: p.full_name ?? "",
              email: p.email,
              employeeCode: p.employee_code ?? "",
              username: p.username ?? "",
              phone: p.phone ?? "",
              accountStatus: ((ACCOUNT_STATUSES as readonly string[]).includes(p.account_status) ? p.account_status : "active") as (typeof ACCOUNT_STATUSES)[number],
              companyId: primary && ctx.adminCompanyIds.includes(primary.company_id) ? primary.company_id : "",
              departmentId: primary?.department_id ?? "",
              designation: primary?.designation ?? "",
              employmentType: (EMPLOYMENT_TYPES as readonly string[]).includes(type) ? (type as (typeof EMPLOYMENT_TYPES)[number]) : "permanent",
              joiningDate: employment.data?.joining_date ?? "",
            }}
          />
        </Card>
      ) : (
        <Card className="p-6 text-sm text-ink-muted">
          {employeeOnly ? "Editing employee details is turned off for Admins. Ask a Super Admin." : "Admin and HR accounts are edited by the Super Admin."}
        </Card>
      )}
    </>
  );
}
