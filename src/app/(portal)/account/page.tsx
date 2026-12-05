import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader, PortalShell } from "@/components/shell/portal-shell";
import { requireUser } from "@/lib/auth/context";
import { APP_ROLES, ROLE_LABELS } from "@/lib/auth/roles";
import { buttonVariants } from "@/components/ui/button";
import { redirect } from "next/navigation";

export const metadata = { title: "My account" };

export default async function AccountPage() {
  const ctx = await requireUser();
  const primary = APP_ROLES.find((r) => ctx.roles.includes(r));
  if (!primary) redirect("/no-access");
  if (primary === "employee" && ctx.roles.length === 1 && ctx.onboardingStatus !== "approved") redirect("/onboarding");

  return (
    <PortalShell role={primary} ctx={ctx}>
      <PageHeader title="My account" actions={<Link href="/set-password" className={buttonVariants({ variant: "secondary" })}>Change password</Link>} />
      <Card className="max-w-2xl">
        <CardHeader title="Account details" />
        <dl className="grid grid-cols-3 gap-x-4 gap-y-3 px-5 py-4 text-sm">
          <dt className="text-ink-subtle">Name</dt>
          <dd className="col-span-2">{ctx.fullName || "—"}</dd>
          <dt className="text-ink-subtle">Email</dt>
          <dd className="col-span-2">{ctx.email}</dd>
          <dt className="text-ink-subtle">Employee ID</dt>
          <dd className="col-span-2">{ctx.employeeCode ?? "—"}</dd>
          <dt className="text-ink-subtle">Roles</dt>
          <dd className="col-span-2 flex flex-wrap gap-1">
            {ctx.roles.map((r) => (
              <Badge key={r} tone={r === "super_admin" ? "brand" : "neutral"}>{ROLE_LABELS[r]}</Badge>
            ))}
          </dd>
          <dt className="text-ink-subtle">Account status</dt>
          <dd className="col-span-2 capitalize">{ctx.accountStatus}</dd>
        </dl>
      </Card>
    </PortalShell>
  );
}
