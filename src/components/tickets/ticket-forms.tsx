"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldHint, Input, Label } from "@/components/ui/field";
import { Select, Textarea } from "@/components/ui/select";
import { TICKET_CATEGORIES, TICKET_CATEGORY_LABELS, TICKET_STATUS_LABELS, type TicketStatus } from "@/lib/validation/staff";
import { createTicket, replyTicket, setTicketStatus } from "@/server/actions/staff";

export function NewTicketForm({ companies }: { companies: { id: string; name: string }[] }) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        startTransition(async () => {
          setError(undefined);
          const r = await createTicket(Object.fromEntries(f));
          if (!r.ok) return setError(r.error);
          router.push(`/tickets/${r.data?.id}`);
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="t-category">What is it about?</Label>
          <Select id="t-category" name="category" defaultValue="" required>
            <option value="" disabled>Choose a category</option>
            {TICKET_CATEGORIES.map((c) => <option key={c} value={c}>{TICKET_CATEGORY_LABELS[c]}</option>)}
          </Select>
        </div>
        <div>
          <Label htmlFor="t-priority">How urgent?</Label>
          <Select id="t-priority" name="priority" defaultValue="medium">
            <option value="low">Low: whenever possible</option>
            <option value="medium">Medium: this week</option>
            <option value="high">High: within a day</option>
            <option value="urgent">Urgent: blocking my work now</option>
          </Select>
        </div>
        {companies.length > 0 ? (
          <div className="sm:col-span-2">
            <Label htmlFor="t-company">Company</Label>
            <Select id="t-company" name="companyId" defaultValue={companies.length === 1 ? companies[0].id : ""} aria-describedby="t-company-hint">
              <option value="">Not about one company</option>
              {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
            <FieldHint id="t-company-hint">That company&apos;s Admins and the Super Admin will see the ticket.</FieldHint>
          </div>
        ) : null}
      </div>
      <div>
        <Label htmlFor="t-subject">Subject</Label>
        <Input id="t-subject" name="subject" maxLength={200} required placeholder="e.g. Laptop will not start" />
      </div>
      <div>
        <Label htmlFor="t-desc">Details</Label>
        <Textarea id="t-desc" name="description" rows={6} maxLength={5000} required placeholder="What happened, since when, and what you have tried." />
      </div>
      {error ? <Alert tone="danger" title="Could not raise the ticket">{error}</Alert> : null}
      <Button type="submit" disabled={pending}>{pending ? "Sending…" : "Raise ticket"}</Button>
    </form>
  );
}

export function TicketReplyForm({ ticketId }: { ticketId: string }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          setError(undefined);
          const r = await replyTicket({ ticketId, body });
          if (!r.ok) return setError(r.error);
          setBody("");
          router.refresh();
        });
      }}
    >
      <Label htmlFor="t-reply">Reply</Label>
      <Textarea id="t-reply" rows={3} maxLength={5000} value={body} onChange={(e) => setBody(e.target.value)} />
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <Button type="submit" disabled={pending || !body.trim()}>Send reply</Button>
    </form>
  );
}

export function TicketStatusControl({ ticketId, status, canHandle }: { ticketId: string; status: TicketStatus; canHandle: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const options: TicketStatus[] = canHandle ? ["open", "in_progress", "resolved", "closed"] : status === "closed" ? [] : ["closed"];
  if (!options.length) return null;
  const run = (s: TicketStatus) =>
    startTransition(async () => {
      setError(undefined);
      const r = await setTicketStatus({ ticketId, status: s });
      if (!r.ok) return setError(r.error);
      router.refresh();
    });
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {options.filter((s) => s !== status).map((s) => (
          <Button key={s} size="sm" variant={s === "resolved" ? "primary" : "secondary"} onClick={() => run(s)} disabled={pending}>
            {canHandle ? `Mark ${TICKET_STATUS_LABELS[s].toLowerCase()}` : "Close my ticket"}
          </Button>
        ))}
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </div>
  );
}
