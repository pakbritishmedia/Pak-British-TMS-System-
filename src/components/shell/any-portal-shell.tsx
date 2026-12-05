import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { requireUser, type UserContext } from "@/lib/auth/context";
import { APP_ROLES, type AppRole } from "@/lib/auth/roles";
import { PortalShell } from "./portal-shell";

/** For pages shared by every portal: the signed-in person's highest role decides the shell. */
export async function requirePortalUser(): Promise<{ ctx: UserContext; role: AppRole }> {
  const ctx = await requireUser();
  const role = APP_ROLES.find((r) => ctx.roles.includes(r));
  if (!role) redirect("/no-access");
  if (role === "employee" && ctx.onboardingStatus !== "approved") redirect("/onboarding");
  return { ctx, role };
}

export function AnyPortalShell({ ctx, role, children }: { ctx: UserContext; role: AppRole; children: ReactNode }) {
  return <PortalShell role={role} ctx={ctx}>{children}</PortalShell>;
}
