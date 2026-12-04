import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/card";
import type { CompanySummary } from "@/lib/data/scope";

export function CompanyList({ companies, empty }: { companies: CompanySummary[]; empty: string }) {
  if (companies.length === 0) return <EmptyState title={empty}>Ask the Super Admin to assign you to a company.</EmptyState>;
  return (
    <ul className="divide-y divide-line">
      {companies.map((c) => (
        <li key={c.id} className="flex items-center justify-between gap-4 px-5 py-3.5">
          <div>
            <p className="text-sm font-medium text-ink">{c.name}</p>
            <p className="text-xs text-ink-subtle">{c.activeStaff} active staff assignment{c.activeStaff === 1 ? "" : "s"}</p>
          </div>
          <Badge tone={c.status === "active" ? "success" : "warning"}>{c.status}</Badge>
        </li>
      ))}
    </ul>
  );
}
