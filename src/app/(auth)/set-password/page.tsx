import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getUserContext } from "@/lib/auth/context";
import { SetPasswordForm } from "./set-password-form";

export const metadata: Metadata = { title: "Set your password" };

/** Used for invitation acceptance, password recovery and voluntary password changes. */
export default async function SetPasswordPage() {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login?error=link");
  if (!ctx.enabled) redirect("/account-disabled");
  const firstTime = ctx.accountStatus === "invited";

  return (
    <>
      <h2 className="text-2xl font-semibold tracking-tight text-ink">{firstTime ? "Welcome! Choose a password" : "Choose a new password"}</h2>
      <p className="mt-1 text-sm text-ink-muted">
        Signed in as <span className="font-medium text-ink">{ctx.email}</span>.
      </p>
      <div className="mt-8">
        <SetPasswordForm />
      </div>
    </>
  );
}
