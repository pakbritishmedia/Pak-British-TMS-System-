import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { BrandMark } from "@/components/brand";
import { Card } from "@/components/ui/card";
import { RegistrationForm } from "@/components/forms/registration-form";
import { requireRole } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Complete your registration" };

/** Mandatory first-login gate. The employee dashboard stays closed until HR approves. */
export default async function OnboardingPage() {
  const ctx = await requireRole("employee");
  if (ctx.onboardingStatus === "approved") redirect("/employee");
  const supabase = await createClient();
  const [onboarding, contact, docs] = await Promise.all([
    supabase.from("employee_onboarding").select("*").eq("user_id", ctx.userId).maybeSingle(),
    supabase.from("employee_emergency_contacts").select("name, relationship, phone").eq("user_id", ctx.userId).maybeSingle(),
    supabase.from("employee_documents").select("doc_type, storage_path").eq("user_id", ctx.userId).eq("is_current", true),
  ]);
  const o = onboarding.data;
  const c = contact.data;
  const uploaded = Object.fromEntries((docs.data ?? []).map((d) => [d.doc_type, d.storage_path.split("/").pop()]));
  const submitted = ctx.onboardingStatus === "submitted";

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="flex items-center justify-between">
        <BrandMark />
        <form action="/auth/signout" method="post">
          <button className="text-sm font-medium text-brand-700 hover:underline">Sign out</button>
        </form>
      </div>
      <h1 className="mt-10 text-2xl font-semibold tracking-tight">Welcome, {ctx.fullName || ctx.email}</h1>
      <p className="mt-1 text-sm text-ink-muted">Complete your registration. HR verifies it before your employee portal opens.</p>
      <div className="mt-6 space-y-6">
        {submitted ? (
          <Alert tone="info" title="Submitted, awaiting HR">
            HR is reviewing your registration. You will get a notification when it is approved, and this page will open your portal.
          </Alert>
        ) : null}
        {ctx.onboardingStatus === "returned" ? (
          <Alert tone="warning" title="HR asked for corrections">{o?.hr_comment || "Check your details and documents, then submit again."}</Alert>
        ) : null}
        {!submitted ? (
          <Card className="p-5 sm:p-6">
            <RegistrationForm
              userId={ctx.userId}
              uploaded={uploaded}
              defaults={{
                full_name: o?.full_name ?? ctx.fullName ?? "",
                father_name: o?.father_name ?? "",
                cnic: o?.cnic ?? "",
                phone: o?.phone ?? "",
                personal_email: o?.personal_email ?? "",
                date_of_birth: o?.date_of_birth ?? "",
                address: o?.address ?? "",
                emergency_name: c?.name ?? "",
                emergency_relationship: c?.relationship ?? "",
                emergency_phone: c?.phone ?? "",
              }}
            />
          </Card>
        ) : null}
      </div>
    </main>
  );
}
