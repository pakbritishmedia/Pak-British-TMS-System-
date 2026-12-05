import { PortalShell } from "@/components/shell/portal-shell";
import { requireRole } from "@/lib/auth/context";

export default async function SuperAdminLayout({ children }: LayoutProps<"/super-admin">) {
  const ctx = await requireRole("super_admin");
  return <PortalShell role="super_admin" ctx={ctx}>{children}</PortalShell>;
}
