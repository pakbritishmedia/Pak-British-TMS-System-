import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { CompanyForm, CompanyStatusButtons, DepartmentForm, HeadForm } from "@/components/forms/company-forms";
import { PageHeader } from "@/components/shell/portal-shell";
import { requireRole } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Company details" };

export default async function CompanyDetailPage({ params }: PageProps<"/super-admin/companies/[id]">) {
  await requireRole("super_admin");
  const { id } = await params;
  const supabase = await createClient();
  const { data: company } = await supabase.from("companies").select("*").eq("id", id).maybeSingle();
  if (!company) notFound();

  const [{ data: departments }, { data: head }, { data: adminRoles }, { data: staff }] = await Promise.all([
    supabase.from("departments").select("id, name, status").eq("company_id", id).order("name"),
    supabase.from("company_heads").select("user_id, start_date, profiles!company_heads_user_id_fkey(full_name, email)").eq("company_id", id).eq("is_current", true).maybeSingle(),
    supabase.from("user_roles").select("user_id, profiles!user_roles_user_id_fkey(full_name, email)").eq("role", "admin"),
    supabase.from("company_assignments").select("user_id", { count: "exact" }).eq("company_id", id).eq("status", "active"),
  ]);
  const admins = (adminRoles ?? []).map((r) => {
    const p = r.profiles as unknown as { full_name: string; email: string } | null;
    return { id: r.user_id as string, name: p?.full_name || p?.email || (r.user_id as string) };
  });
  const headProfile = head?.profiles as unknown as { full_name: string; email: string } | undefined;

  return (
    <>
      <PageHeader
        title={company.name}
        description={`${staff?.length ?? 0} active staff assignments · Time zone ${company.timezone}`}
        actions={<Badge tone={company.status === "active" ? "success" : "warning"}>{company.status}</Badge>}
      />
      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Company details" />
            <div className="p-5">
              <CompanyForm
                company={{
                  id: company.id,
                  name: company.name,
                  code: company.code ?? "",
                  legalName: company.legal_name ?? "",
                  email: company.email ?? "",
                  phone: company.phone ?? "",
                  address: company.address ?? "",
                  timezone: company.timezone,
                }}
              />
            </div>
          </Card>
          <Card>
            <CardHeader title="Status" description="Suspending or archiving never deletes records." />
            <div className="p-5"><CompanyStatusButtons id={company.id} status={company.status} /></div>
          </Card>
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Company Head" description={headProfile ? `Current: ${headProfile.full_name || headProfile.email} since ${head?.start_date}` : "No head assigned"} />
            <div className="p-5"><HeadForm companyId={company.id} admins={admins} currentHeadId={head?.user_id as string | undefined} /></div>
          </Card>
          <Card>
            <CardHeader title="Departments" />
            {(departments ?? []).length === 0 ? (
              <EmptyState title="No departments yet" />
            ) : (
              <ul className="divide-y divide-line">
                {(departments ?? []).map((d) => (
                  <li key={d.id} className="flex items-center justify-between px-5 py-2.5 text-sm">
                    <span>{d.name}</span>
                    {d.status !== "active" ? <Badge>{d.status}</Badge> : null}
                  </li>
                ))}
              </ul>
            )}
            <div className="border-t border-line p-5"><DepartmentForm companyId={company.id} /></div>
          </Card>
        </div>
      </div>
    </>
  );
}
