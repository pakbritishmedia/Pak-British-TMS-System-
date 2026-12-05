import Link from "next/link";
import { Check, X } from "lucide-react";
import { PageHeader } from "@/components/shell/portal-shell";
import { CompanySettingsForm, type CompanySettings } from "@/components/staff/settings-forms";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/context";
import { loadSettings, peopleOptions } from "@/lib/data/staff";
import { createClient } from "@/lib/supabase/server";
import { daysText, hhmm } from "@/lib/validation/staff";

export const metadata = { title: "Settings" };

export default async function AdminSettingsPage() {
  const ctx = await requireRole("admin");
  const supabase = await createClient();
  const ids = ctx.adminCompanyIds.length ? ctx.adminCompanyIds : ["00000000-0000-0000-0000-000000000000"];
  const [settings, companies, people] = await Promise.all([
    loadSettings(supabase),
    supabase.from("companies").select("id, name, work_start, work_end, work_days, grace_minutes, default_reviewer").in("id", ids).eq("status", "active").order("name"),
    peopleOptions(supabase),
  ]);
  const fallback = settings ? `${hhmm(settings.default_work_start)} to ${hhmm(settings.default_work_end)}, ${daysText(settings.default_work_days)}` : "system default";
  const rights = settings
    ? [
        { on: true, text: "Create, edit and assign tasks in your companies" },
        { on: true, text: "Add positions, working hours and seniors for your employees" },
        { on: true, text: "Review attendance and handle tickets" },
        { on: settings.admin_can_invite_employees, text: "Add new employees" },
        { on: settings.admin_can_edit_employees, text: "Edit employee details" },
        { on: settings.admin_can_suspend_employees, text: "Suspend or reactivate employees" },
        { on: settings.admin_can_rate_tasks, text: "Rate finished tasks" },
      ]
    : [];
  return (
    <>
      <PageHeader title="Settings" description="Working hours and reviewers for the companies you manage." />
      <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          {(companies.data ?? []).length === 0 ? (
            <Card><EmptyState title="No companies yet">A Super Admin needs to make you Admin of a company.</EmptyState></Card>
          ) : (
            ((companies.data ?? []) as CompanySettings[]).map((c) => (
              <Card key={c.id}>
                <CardHeader title={c.name} />
                <div className="p-5"><CompanySettingsForm company={c} people={people} fallback={fallback} /></div>
              </Card>
            ))
          )}
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader title="What you can do" description="Set by the Super Admin." />
            <ul className="space-y-2 p-5 text-sm">
              {rights.map((r) => (
                <li key={r.text} className="flex items-start gap-2">
                  {r.on ? <Check className="mt-0.5 size-4 text-success-600" aria-label="Allowed" /> : <X className="mt-0.5 size-4 text-ink-subtle" aria-label="Not allowed" />}
                  <span className={r.on ? "text-ink" : "text-ink-subtle"}>{r.text}</span>
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <CardHeader title="Manage" />
            <ul className="divide-y divide-line text-sm">
              {[
                ["/admin/employees", "Employees, positions and hours"],
                ["/attendance/review", "Review attendance"],
                ["/performance", "Team performance"],
                ["/tickets", "Tickets"],
                ["/admin/tasks", "Tasks"],
              ].map(([href, label]) => (
                <li key={href}><Link href={href} className="block px-5 py-2.5 text-ink hover:bg-canvas">{label}</Link></li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
