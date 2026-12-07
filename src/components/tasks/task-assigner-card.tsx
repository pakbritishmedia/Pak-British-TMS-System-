"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Card, CardHeader } from "@/components/ui/card";
import { setTaskDelegate } from "@/server/actions/tasks";

export type AssignerCompany = { id: string; name: string; allowed: boolean };

/** Lets Super Admin or a company's Admin choose whether this person may assign tasks to colleagues. */
export function TaskAssignerCard({ userId, companies }: { userId: string; companies: AssignerCompany[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string>();
  const [result, setResult] = useState<{ ok: boolean; text: string }>();
  const [, startTransition] = useTransition();

  const toggle = (c: AssignerCompany) => {
    setBusy(c.id);
    setResult(undefined);
    startTransition(async () => {
      const r = await setTaskDelegate({ userId, companyId: c.id, allowed: !c.allowed });
      setBusy(undefined);
      setResult(r.ok ? { ok: true, text: `${r.message} (${c.name})` } : { ok: false, text: r.error });
      if (r.ok) router.refresh();
    });
  };

  return (
    <Card className="mb-6">
      <CardHeader
        title="Task assigner"
        description="Let this person create tasks and assign them to other employees of the company. They can follow and review only the tasks they create, and cannot assign tasks to Admins."
      />
      <ul className="divide-y divide-line">
        {companies.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-4 px-5 py-4">
            <div className="min-w-0">
              <p id={`assigner-${c.id}`} className="text-sm font-medium text-ink">Can assign tasks at {c.name}</p>
              <p className="text-xs text-ink-subtle">{c.allowed ? "On. They see Assign a task in My tasks." : "Off"}</p>
            </div>
            <span className="flex items-center gap-2">
              {busy === c.id ? <Loader2 className="size-4 animate-spin text-ink-subtle" aria-label="Saving" /> : null}
              <button
                type="button"
                role="switch"
                aria-checked={c.allowed}
                aria-labelledby={`assigner-${c.id}`}
                disabled={Boolean(busy)}
                onClick={() => toggle(c)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-brand-100 disabled:opacity-60 ${c.allowed ? "bg-brand-600" : "bg-zinc-300"}`}
              >
                <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-transform ${c.allowed ? "translate-x-5" : "translate-x-0.5"}`} />
              </button>
            </span>
          </li>
        ))}
      </ul>
      {result ? (
        <div className="px-5 pb-5" aria-live="polite">
          <Alert tone={result.ok ? "success" : "danger"}>{result.text}</Alert>
        </div>
      ) : null}
    </Card>
  );
}
