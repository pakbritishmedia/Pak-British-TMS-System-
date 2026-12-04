import { Card, CardHeader } from "@/components/ui/card";
import { IntegrationList } from "@/components/integration-list";
import { PageHeader } from "@/components/shell/portal-shell";
import { requireRole } from "@/lib/auth/context";
import { integrationStatuses } from "@/lib/integrations";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Integrations" };

export default async function IntegrationsPage() {
  await requireRole("super_admin");
  const supabase = await createClient();
  const { error } = await supabase.from("companies").select("id", { head: true, count: "exact" });
  return (
    <>
      <PageHeader title="Integrations" description="Live status of each external service. Nothing is shown as connected until it has been checked." />
      <Card>
        <CardHeader title="Services" />
        <IntegrationList items={integrationStatuses({ ok: !error, message: error?.message })} />
      </Card>
    </>
  );
}
