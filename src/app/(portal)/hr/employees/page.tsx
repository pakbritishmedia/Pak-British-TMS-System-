import { EmployeeDirectory } from "@/components/employee-directory";
import { PageHeader } from "@/components/shell/portal-shell";
import { requireRole } from "@/lib/auth/context";

export const metadata = { title: "Employee records" };

export default async function HrEmployees({ searchParams }: PageProps<"/hr/employees">) {
  const ctx = await requireRole("hr");
  return (
    <>
      <PageHeader title="Employee records" description="Everyone in the companies you cover as HR." />
      <EmployeeDirectory
        companyIds={ctx.hrCompanyIds}
        excludeUserId={ctx.userId}
        basePath="/hr/employees"
        searchParams={await searchParams}
        detailHref={(id) => `/hr/registrations/${id}`}
      />
    </>
  );
}
