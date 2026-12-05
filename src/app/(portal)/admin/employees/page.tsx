import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { EmployeeDirectory } from "@/components/employee-directory";
import { PageHeader } from "@/components/shell/portal-shell";
import { requireRole } from "@/lib/auth/context";

export const metadata = { title: "Employees" };

export default async function AdminEmployees({ searchParams }: PageProps<"/admin/employees">) {
  const ctx = await requireRole("admin");
  return (
    <>
      <PageHeader
        title="Employees"
        description="People in the companies and departments you administer."
        actions={<Link href="/admin/employees/new" className={buttonVariants()}>Add employee</Link>}
      />
      <EmployeeDirectory companyIds={ctx.adminCompanyIds} excludeUserId={ctx.userId} basePath="/admin/employees" searchParams={await searchParams} detailHref={(id) => `/admin/employees/${id}`} />
    </>
  );
}
