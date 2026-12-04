import { PortalShell } from "@/components/shell/portal-shell";
import { requireRole } from "@/lib/auth/context";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const ctx = await requireRole("admin");
  return <PortalShell role="admin" ctx={ctx}>{children}</PortalShell>;
}
