import Link from "next/link";
import { Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, EmptyState } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { Button, buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/shell/portal-shell";
import { requireRole } from "@/lib/auth/context";
import { APP_ROLES, ROLE_LABELS, type AppRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "People & roles" };
const PAGE_SIZE = 25;

const STATUS_TONE = { invited: "info", active: "success", suspended: "warning", deactivated: "neutral" } as const;

type Row = {
  id: string;
  full_name: string;
  email: string;
  employee_code: string | null;
  account_status: keyof typeof STATUS_TONE;
  user_roles: { role: AppRole }[];
};

export default async function PeoplePage({ searchParams }: PageProps<"/super-admin/people">) {
  await requireRole("super_admin");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const role = typeof sp.role === "string" && (APP_ROLES as readonly string[]).includes(sp.role) ? (sp.role as AppRole) : undefined;
  const page = Math.max(1, Number(sp.page) || 1);

  const supabase = await createClient();
  let query = supabase
    .from("profiles")
    .select(`id, full_name, email, employee_code, account_status, user_roles!user_roles_user_id_fkey${role ? "!inner" : ""}(role)`, { count: "exact" })
    .order("full_name")
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (role) query = query.eq("user_roles.role", role);
  if (q) {
    const term = q.replace(/[%,()]/g, " ");
    query = query.or(`full_name.ilike.%${term}%,email.ilike.%${term}%,employee_code.ilike.%${term}%,username.ilike.%${term}%`);
  }
  const { data, count, error } = await query;
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as Row[];
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const link = (p: number) => `?${new URLSearchParams({ ...(q && { q }), ...(role && { role }), page: String(p) })}`;

  return (
    <>
      <PageHeader
        title="People & roles"
        description="Everyone with an account and the roles they hold."
        actions={<Link href="/super-admin/people/new" className={buttonVariants()}>Add employee</Link>}
      />
      <form className="mb-4 flex flex-col gap-2 sm:flex-row" role="search">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-subtle" aria-hidden />
          <Input name="q" defaultValue={q} placeholder="Search name, email, username or employee ID" className="pl-9" aria-label="Search people" />
        </div>
        <select
          name="role"
          defaultValue={role ?? ""}
          aria-label="Filter by role"
          className="h-10 rounded-lg border border-line bg-surface px-3 text-sm"
        >
          <option value="">All roles</option>
          {APP_ROLES.map((r) => (
            <option key={r} value={r}>{ROLE_LABELS[r]}</option>
          ))}
        </select>
        <Button type="submit" variant="secondary">Apply</Button>
      </form>
      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState title={q || role ? "Nobody matches these filters" : "No accounts yet"}>
            {q || role ? <Link className="text-brand-700 hover:underline" href="/super-admin/people">Clear filters</Link> : null}
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-canvas text-xs uppercase tracking-wide text-ink-subtle">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium">Name</th>
                  <th scope="col" className="px-5 py-3 font-medium">Employee ID</th>
                  <th scope="col" className="px-5 py-3 font-medium">Roles</th>
                  <th scope="col" className="px-5 py-3 font-medium">Account</th>
                  <th scope="col" className="px-5 py-3 font-medium"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-5 py-3">
                      <Link href={`/super-admin/people/${r.id}`} className="font-medium text-ink hover:underline">{r.full_name || "—"}</Link>
                      <p className="text-xs text-ink-subtle">{r.email}</p>
                    </td>
                    <td className="px-5 py-3 text-ink-muted">{r.employee_code ?? "—"}</td>
                    <td className="px-5 py-3">
                      <div className="flex flex-wrap gap-1">
                        {r.user_roles.length === 0 ? <span className="text-ink-subtle">None</span> : null}
                        {r.user_roles.map((ur) => (
                          <Badge key={ur.role} tone={ur.role === "super_admin" ? "brand" : "neutral"}>{ROLE_LABELS[ur.role]}</Badge>
                        ))}
                      </div>
                    </td>
                    <td className="px-5 py-3"><Badge tone={STATUS_TONE[r.account_status]}>{r.account_status}</Badge></td>
                    <td className="px-5 py-3 text-right">
                      <Link href={`/super-admin/people/${r.id}`} className={buttonVariants({ variant: "secondary", size: "sm" })} aria-label={`Edit ${r.full_name || r.email}`}>
                        Edit
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex items-center justify-between border-t border-line px-5 py-3 text-sm text-ink-muted">
          <span>{total} {total === 1 ? "person" : "people"}</span>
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
