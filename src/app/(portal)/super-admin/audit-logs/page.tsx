import Link from "next/link";
import { Card, EmptyState } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shell/portal-shell";
import { requireRole } from "@/lib/auth/context";
import { actorNames, describeAction, type AuditRow } from "@/lib/data/audit";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";

export const metadata = { title: "Audit logs" };
const PAGE_SIZE = 50;
const ENTITIES = ["companies", "departments", "profiles", "user_roles", "role_permissions", "company_assignments", "company_heads", "admin_assignments", "hr_assignments"];

export default async function AuditLogsPage({ searchParams }: PageProps<"/super-admin/audit-logs">) {
  await requireRole("super_admin");
  const sp = await searchParams;
  const entity = typeof sp.entity === "string" && ENTITIES.includes(sp.entity) ? sp.entity : undefined;
  const page = Math.max(1, Number(sp.page) || 1);

  const supabase = await createClient();
  let query = supabase
    .from("audit_logs")
    .select("id, actor_id, action, entity_type, entity_id, company_id, before_data, after_data, ip_address, created_at", { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (entity) query = query.eq("entity_type", entity);
  const { data, count, error } = await query;
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as AuditRow[];
  const names = await actorNames(supabase, rows);
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const link = (p: number) => `?${new URLSearchParams({ ...(entity && { entity }), page: String(p) })}`;

  return (
    <>
      <PageHeader title="Audit logs" description="A permanent record of changes. Entries cannot be edited or deleted by anyone." />
      <form className="mb-4 flex gap-2">
        <select name="entity" defaultValue={entity ?? ""} aria-label="Filter by record type" className="h-10 rounded-lg border border-line bg-surface px-3 text-sm">
          <option value="">All record types</option>
          {ENTITIES.map((e) => (
            <option key={e} value={e}>{e.replace(/_/g, " ")}</option>
          ))}
        </select>
        <Button type="submit" variant="secondary">Apply</Button>
      </form>
      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState title="No audit entries match" />
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((r) => (
              <li key={r.id} className="px-5 py-3">
                <details>
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm">
                    <span className="min-w-0">
                      <span className="font-medium text-ink">{r.actor_id ? names.get(r.actor_id) ?? r.actor_id : "System / server"}</span>{" "}
                      <span className="text-ink-muted">{describeAction(r.action)}</span>
                      <span className="ml-2 font-mono text-xs text-ink-subtle">{r.entity_id}</span>
                    </span>
                    <time className="shrink-0 text-xs text-ink-subtle" dateTime={r.created_at}>{formatDateTime(r.created_at)}</time>
                  </summary>
                  <div className="mt-3 grid gap-3 text-xs md:grid-cols-2">
                    <div>
                      <p className="mb-1 font-medium text-ink-muted">Before</p>
                      <pre className="max-h-64 overflow-auto rounded-lg bg-canvas p-3">{r.before_data ? JSON.stringify(r.before_data, null, 2) : "—"}</pre>
                    </div>
                    <div>
                      <p className="mb-1 font-medium text-ink-muted">After</p>
                      <pre className="max-h-64 overflow-auto rounded-lg bg-canvas p-3">{r.after_data ? JSON.stringify(r.after_data, null, 2) : "—"}</pre>
                    </div>
                    {r.ip_address ? <p className="text-ink-subtle">IP: {r.ip_address}</p> : null}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-center justify-between border-t border-line px-5 py-3 text-sm text-ink-muted">
          <span>{total} entries</span>
          <span className="flex items-center gap-3">
            {page > 1 ? <Link href={link(page - 1)} className="font-medium text-ink hover:underline">Previous</Link> : null}
            <span>Page {page} of {pages}</span>
            {page < pages ? <Link href={link(page + 1)} className="font-medium text-ink hover:underline">Next</Link> : null}
          </span>
        </div>
      </Card>
    </>
  );
}
