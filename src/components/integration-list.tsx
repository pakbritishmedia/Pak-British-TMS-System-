import { Badge } from "@/components/ui/badge";
import type { IntegrationStatus } from "@/lib/integrations";

const TONE = { connected: "success", configured: "info", not_configured: "neutral", error: "danger" } as const;
const LABEL = { connected: "Connected", configured: "Credentials set", not_configured: "Not configured", error: "Error" } as const;

export function IntegrationList({ items }: { items: IntegrationStatus[] }) {
  return (
    <ul className="divide-y divide-line">
      {items.map((i) => (
        <li key={i.key} className="flex items-start justify-between gap-4 px-5 py-3.5">
          <div>
            <p className="text-sm font-medium text-ink">{i.name}</p>
            <p className="mt-0.5 text-sm text-ink-subtle">{i.detail}</p>
          </div>
          <Badge tone={TONE[i.state]} className="shrink-0">{LABEL[i.state]}</Badge>
        </li>
      ))}
    </ul>
  );
}
