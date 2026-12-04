import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { BrandMark } from "@/components/brand";
import { requireRole } from "@/lib/auth/context";

export const metadata = { title: "Complete your registration" };

const STATUS_COPY = {
  not_started: { tone: "info", title: "Registration required", body: "Before you can use the employee portal, you need to complete your registration and HR must verify it." },
  draft: { tone: "info", title: "Registration in progress", body: "Your draft is saved. Finish and submit it so HR can verify it." },
  submitted: { tone: "info", title: "Submitted, awaiting HR", body: "HR is reviewing your registration. You will be notified when it is approved." },
  returned: { tone: "warning", title: "Corrections requested", body: "HR returned your registration for corrections." },
} as const;

/**
 * Mandatory first-login gate. The employee dashboard stays closed until HR approves.
 * The registration form itself (personal details, CNIC and photo uploads) is built in Phase 2.
 */
export default async function OnboardingPage() {
  const ctx = await requireRole("employee");
  if (ctx.onboardingStatus === "approved") redirect("/employee");
  const copy = STATUS_COPY[ctx.onboardingStatus];

  return (
    <main className="mx-auto max-w-2xl px-6 py-12">
      <BrandMark />
      <h1 className="mt-10 text-2xl font-semibold tracking-tight">Welcome, {ctx.fullName || ctx.email}</h1>
      <div className="mt-6 space-y-4">
        <Alert tone={copy.tone} title={copy.title}>{copy.body}</Alert>
        <Alert tone="warning" title="The registration form is not available yet">
          It is part of Phase 2 of this rollout. Until then, the employee dashboard stays locked for every employee.
        </Alert>
        <form action="/auth/signout" method="post">
          <button className="text-sm font-medium text-brand-700 hover:underline">Sign out</button>
        </form>
      </div>
    </main>
  );
}
