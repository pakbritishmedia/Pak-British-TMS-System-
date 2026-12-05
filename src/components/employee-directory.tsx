import Link from "next/link";
import { Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { createClient } from "@/lib/supabase/server";

const PAGE_SIZE = 25;
const REG_TONE = { not_started: "neutral", draft: "neutral", submitted: "info", returned: "warning", approved: "success" } as const;
const REG_LABEL = { not_started: "Not started", draft: "Draft", submitted: "Awaiting HR", returned: "Returned", approved: "Verified" } as const;

type Row = {
  id: string;
  user_id: string;
  designation: string | null;
  companies: { name: string } | null;
  departments: { name: string } | null;
  profiles: { full_name: string; email: string; employee_code: string | null; account_status: string; onboarding_status: keyof typeof REG_TONE };
};

/** Staff in the given companies. RLS still decides which rows come back (e.g. department-scoped admins). */
export async function EmployeeDirectory({
  companyIds,
  excludeUserId,
  basePath,
  searchParams,
  detailHref,
}: {
  companyIds: string[];
  excludeUserId: string;
  basePath: string;
  searchParams: Record<string, string | string[] | undefined>;
  detailHref?: (userId: string) => string;
}) {
  const q = typeof searchParams.q === "string" ? searchParams.q.trim().slice(0, 80) : "";
  const page = Math.max(1, Number(searchParams.page) || 1);
  const supabase = await createClient();

  let query = supabase
    .from("company_assignments")
    .select(
      "id, user_id, designation, companies(name), departments(name), profiles!company_assignments_user_id_fkey!inner(full_name, email, employee_code, account_status, onboarding_status)",
      { count: "exact" },
    )
    .in("company_id", companyIds.length ? companyIds : ["00000000-0000-0000-0000-000000000000"])
    .eq("status", "active")
    .neq("user_id", excludeUserId)
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (q) {
    const term = q.replace(/[%,()]/g, " ");
    query = query.or(`full_name.ilike.%${term}%,email.ilike.%${term}%,employee_code.ilike.%${term}%,username.ilike.%${term}%`, { referencedTable: "profiles" });
  }
  const { data, count, error } = await query;
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as Row[];
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const link = (p: number) => `${basePath}?${new URLSearchParams({ ...(q && { q }), page: String(p) })}`;

  return (
    <>
      <form className="mb-4 flex gap-2" role="search">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-subtle" aria-hidden />
          <Input name="q" defaultValue={q} placeholder="Search name, email, username or employee ID" className="pl-9" aria-label="Search employees" />
        </div>
        <Button type="submit" variant="secondary">Search</Button>
      </form>
      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState title={q ? "Nobody matches your search" : "No employees yet"} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-canvas text-xs uppercase tracking-wide text-ink-subtle">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium">Employee</th>
                  <th scope="col" className="px-5 py-3 font-medium">Company / department</th>
                  <th scope="col" className="px-5 py-3 font-medium">Registration</th>
                  <th scope="col" className="px-5 py-3 font-medium">Account</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-5 py-3">
                      {detailHref ? (
                        <Link href={detailHref(r.user_id)} className="font-medium text-ink hover:underline">{r.profiles.full_name || r.profiles.email}</Link>
                      ) : (
                        <p className="font-medium text-ink">{r.profiles.full_name || r.profiles.email}</p>
                      )}
                      <p className="text-xs text-ink-subtle">{[r.profiles.employee_code, r.profiles.email].filter(Boolean).join(" · ")}</p>
                    </td>
                    <td className="px-5 py-3 text-ink-muted">
                      {r.companies?.name}
                      <span className="block text-xs text-ink-subtle">{[r.designation, r.departments?.name].filter(Boolean).join(" · ") || "—"}</span>
                    </td>
                    <td className="px-5 py-3"><Badge tone={REG_TONE[r.profiles.onboarding_status]}>{REG_LABEL[r.profiles.onboarding_status]}</Badge></td>
                    <td className="px-5 py-3"><Badge tone={r.profiles.account_status === "active" ? "success" : r.profiles.account_status === "invited" ? "info" : "warning"}>{r.profiles.account_status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex items-center justify-between border-t border-line px-5 py-3 text-sm text-ink-muted">
          <span>{total} {total === 1 ? "assignment" : "assignments"}</span>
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
