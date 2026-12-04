import { PortalShell } from "@/components/shell/portal-shell";
import { requireRole } from "@/lib/auth/context";

export default async function HrLayout({ children }: LayoutProps<"/hr">) {
  const ctx = await requireRole("hr");
  return <PortalShell role="hr" ctx={ctx}>{children}</PortalShell>;
}
