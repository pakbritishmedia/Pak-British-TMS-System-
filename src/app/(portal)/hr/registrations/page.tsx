import Link from "next/link";
import { PageHeader } from "@/components/shell/portal-shell";
import { Badge } from "@/components/ui/badge";
import { Card, EmptyState } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";

export const metadata = { title: "Pending registrations" };

const FILTERS = { submitted: "Awaiting verification", returned: "Returned for corrections", approved: "Approved" } as const;
type Filter = keyof typeof FILTERS;

export default async function Registrations({ searchParams }: PageProps<"/hr/registrations">) {
  await requireRole("hr");
  const sp = await searchParams;
  const status: Filter = typeof sp.status === "string" && sp.status in FILTERS ? (sp.status as Filter) : "submitted";
  const supabase = await createClient();
  // RLS returns only registrations of people this HR officer covers.
  const { data, error } = await supabase
    .from("employee_onboarding")
    .select("user_id, full_name, cnic, submitted_at, reviewed_at, profiles!employee_onboarding_user_id_fkey(email, employee_code)")
    .eq("status", status)
    .order(status === "submitted" ? "submitted_at" : "reviewed_at", { ascending: status === "submitted" })
    .limit(200);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as {
    user_id: string; full_name: string | null; cnic: string | null; submitted_at: string | null; reviewed_at: string | null;
    profiles: { email: string; employee_code: string | null } | null;
  }[];

  return (
    <>
      <PageHeader title="Registrations" description="Verify the details and documents employees submit on first login." />
      <nav aria-label="Filter registrations" className="mb-4 flex flex-wrap gap-2">
        {(Object.keys(FILTERS) as Filter[]).map((f) => (
          <Link
            key={f}
            href={`/hr/registrations?status=${f}`}
            aria-current={f === status ? "page" : undefined}
            className={f === status ? "rounded-full bg-ink px-3 py-1.5 text-sm font-medium text-white" : "rounded-full border border-line px-3 py-1.5 text-sm text-ink-muted hover:text-ink"}
          >
            {FILTERS[f]}
          </Link>
        ))}
      </nav>
      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState title={status === "submitted" ? "Nothing is waiting for verification" : `No ${FILTERS[status].toLowerCase()} registrations`} />
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((r) => (
              <li key={r.user_id}>
                <Link href={`/hr/registrations/${r.user_id}`} className="flex flex-col gap-1 px-5 py-4 hover:bg-canvas sm:flex-row sm:items-center sm:justify-between">
                  <span>
                    <span className="block font-medium text-ink">{r.full_name ?? r.profiles?.email}</span>
                    <span className="block text-xs text-ink-subtle">{[r.profiles?.employee_code, r.profiles?.email, r.cnic].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="flex items-center gap-3 text-xs text-ink-subtle">
                    {status === "submitted" ? `Submitted ${r.submitted_at ? formatDateTime(r.submitted_at) : "—"}` : `Reviewed ${r.reviewed_at ? formatDateTime(r.reviewed_at) : "—"}`}
                    <Badge tone={status === "approved" ? "success" : status === "returned" ? "warning" : "info"}>{FILTERS[status]}</Badge>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
