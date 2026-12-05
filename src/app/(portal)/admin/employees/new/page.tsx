import { Card, CardHeader } from "@/components/ui/card";
import { InviteForm } from "@/components/forms/invite-form";
import { PageHeader } from "@/components/shell/portal-shell";
import { requireRole } from "@/lib/auth/context";
import { companyOptions, invitationsReady } from "@/lib/data/companies";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Add employee" };

export default async function AdminAddEmployee() {
  const ctx = await requireRole("admin");
  const supabase = await createClient();
  const companies = await companyOptions(supabase, ctx.adminCompanyIds);
  return (
    <>
      <PageHeader title="Add employee" description="Creates the login and sends an invitation. The employee completes registration on first sign-in, then HR verifies it." />
      <Card className="max-w-3xl">
        <CardHeader title="Employee account" />
        <div className="p-5"><InviteForm roles={["employee"]} companies={companies} invitationsReady={invitationsReady()} /></div>
      </Card>
    </>
  );
}
