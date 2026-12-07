import { PageHeader } from "@/components/shell/portal-shell";
import { CompanySettingsForm, SystemSettingsForm, type CompanySettings } from "@/components/staff/settings-forms";
import { FactoryResetCard } from "@/components/admin/reset-controls";
import { Alert } from "@/components/ui/alert";
import { Card, CardHeader } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/context";
import { googleCredentialsPresent } from "@/lib/google-sheets";
import { loadSettings, peopleOptions } from "@/lib/data/staff";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import { daysText, hhmm } from "@/lib/validation/staff";

export const metadata = { title: "Settings" };

export default async function SuperAdminSettingsPage() {
  await requireRole("super_admin");
  const supabase = await createClient();
  const [settings, companies, people] = await Promise.all([
    loadSettings(supabase),
    supabase.from("companies").select("id, name, work_start, work_end, work_days, grace_minutes, default_reviewer").eq("status", "active").order("name"),
    peopleOptions(supabase),
  ]);
  if (!settings) {
    return <Alert tone="warning" title="Settings are not set up">The database update for settings has not been applied yet.</Alert>;
  }
  const fallback = `${hhmm(settings.default_work_start)} to ${hhmm(settings.default_work_end)}, ${daysText(settings.default_work_days)}`;
  return (
    <>
      <PageHeader title="Settings" description={`System-wide rules for every company. Last changed ${formatDateTime(settings.updated_at)}.`} />
      <div className="grid gap-6 xl:grid-cols-[1fr_28rem]">
        <Card className="p-6">
          <SystemSettingsForm initial={settings} googleReady={googleCredentialsPresent()} />
        </Card>
        <div className="space-y-6">
          {((companies.data ?? []) as CompanySettings[]).map((c) => (
            <Card key={c.id}>
              <CardHeader title={c.name} description="Company working hours and reviewer" />
              <div className="p-5"><CompanySettingsForm company={c} people={people} fallback={fallback} /></div>
            </Card>
          ))}
        </div>
      </div>
      <Card className="mt-6 border-danger-600/30 p-6">
        <FactoryResetCard />
      </Card>
    </>
  );
}
