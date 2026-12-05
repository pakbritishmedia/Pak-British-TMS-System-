import { redirect } from "next/navigation";
import { PortalShell } from "@/components/shell/portal-shell";
import { requireRole } from "@/lib/auth/context";

export default async function EmployeeLayout({ children }: LayoutProps<"/employee">) {
  const ctx = await requireRole("employee");
  // The normal dashboard stays closed until HR approves the first-login registration.
  if (ctx.onboardingStatus !== "approved") redirect("/onboarding");
  return <PortalShell role="employee" ctx={ctx}>{children}</PortalShell>;
}
