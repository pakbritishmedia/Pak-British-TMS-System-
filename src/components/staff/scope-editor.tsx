"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { setStaffCompanies } from "@/server/actions/staff";

/** Super Admin: which companies an Admin manages or an HR officer covers. */
export function ScopeEditor({
  userId,
  kind,
  companies,
  selected,
}: {
  userId: string;
  kind: "admin" | "hr";
  companies: { id: string; name: string }[];
  selected: string[];
}) {
  const router = useRouter();
  const [chosen, setChosen] = useState<string[]>(selected);
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [pending, startTransition] = useTransition();
  const toggle = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          setMessage(undefined);
          const r = await setStaffCompanies({ userId, kind, companyIds: chosen });
          setMessage(r.ok ? { ok: true, text: r.message ?? "Saved." } : { ok: false, text: r.error });
          if (r.ok) router.refresh();
        });
      }}
    >
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-ink">{kind === "admin" ? "Admin of these companies" : "HR for these companies"}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {companies.map((c) => (
            <label key={c.id} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm text-ink">
              <input type="checkbox" checked={chosen.includes(c.id)} onChange={() => toggle(c.id)} className="size-4 accent-brand-600" />
              {c.name}
            </label>
          ))}
        </div>
        {kind === "hr" ? <p className="mt-2 text-xs text-ink-subtle">Leave all unticked for central HR, which covers every company.</p> : null}
      </fieldset>
      {message ? <Alert tone={message.ok ? "success" : "danger"}>{message.text}</Alert> : null}
      <Button type="submit" variant="secondary" disabled={pending || (kind === "admin" && chosen.length === 0)}>
        {pending ? "Saving…" : "Save companies"}
      </Button>
    </form>
  );
}
