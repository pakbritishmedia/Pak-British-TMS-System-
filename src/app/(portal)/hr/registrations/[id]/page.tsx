import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileText } from "lucide-react";
import { ReviewForm } from "@/components/forms/review-form";
import { PageHeader } from "@/components/shell/portal-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import { DOCUMENT_LABELS } from "@/lib/validation/people";
import { z } from "zod";

export const metadata = { title: "Registration" };

const STATUS = {
  not_started: ["neutral", "Not started"],
  draft: ["neutral", "Draft"],
  submitted: ["info", "Awaiting verification"],
  returned: ["warning", "Returned"],
  approved: ["success", "Approved"],
} as const;

export default async function RegistrationDetail({ params }: PageProps<"/hr/registrations/[id]">) {
  await requireRole("hr");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();

  // Every read below goes through RLS, so an HR officer outside this person's companies sees nothing.
  const [profile, onboarding, contact, docs, history, placements] = await Promise.all([
    supabase.from("profiles").select("full_name, email, employee_code, username, onboarding_status").eq("id", id).maybeSingle(),
    supabase.from("employee_onboarding").select("*").eq("user_id", id).maybeSingle(),
    supabase.from("employee_emergency_contacts").select("name, relationship, phone").eq("user_id", id).maybeSingle(),
    supabase.from("employee_documents").select("id, doc_type, storage_path, mime_type, size_bytes, uploaded_at").eq("user_id", id).eq("is_current", true).order("uploaded_at"),
    supabase.from("hr_verifications").select("id, decision, comment, created_at, reviewer:profiles!hr_verifications_reviewed_by_fkey(full_name, email)").eq("user_id", id).order("created_at", { ascending: false }),
    supabase.from("company_assignments").select("designation, companies(name), departments(name)").eq("user_id", id).eq("status", "active"),
  ]);
  if (!profile.data) notFound();
  const p = profile.data;
  const o = onboarding.data;

  const signed = await Promise.all(
    (docs.data ?? []).map(async (d) => {
      const { data } = await supabase.storage.from("employee-documents").createSignedUrl(d.storage_path, 300);
      return { ...d, url: data?.signedUrl };
    }),
  );
  const [tone, label] = STATUS[p.onboarding_status as keyof typeof STATUS];
  const rows: [string, string | null | undefined][] = [
    ["Full name", o?.full_name],
    ["Father's name", o?.father_name],
    ["CNIC", o?.cnic],
    ["Phone", o?.phone],
    ["Personal email", o?.personal_email],
    ["Date of birth", o?.date_of_birth],
    ["Address", o?.address],
  ];
  const reviewer = (r: unknown) => {
    const v = r as { full_name?: string; email?: string } | null;
    return v?.full_name || v?.email || "HR";
  };

  return (
    <>
      <Link href="/hr/registrations" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Registrations
      </Link>
      <PageHeader
        title={o?.full_name || p.full_name || p.email}
        description={[p.employee_code, p.email].filter(Boolean).join(" · ")}
        actions={<Badge tone={tone}>{label}</Badge>}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title="Personal details" description={o?.submitted_at ? `Submitted ${formatDateTime(o.submitted_at)}` : "Not submitted yet"} />
            {o ? (
              <dl className="grid gap-x-6 gap-y-3 p-5 text-sm sm:grid-cols-2">
                {rows.map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-ink-subtle">{k}</dt>
                    <dd className="font-medium text-ink">{v || "—"}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <EmptyState title="The employee has not started their registration" />
            )}
          </Card>
          <Card>
            <CardHeader title="Emergency contact" />
            <p className="p-5 text-sm text-ink">
              {contact.data ? `${contact.data.name}${contact.data.relationship ? ` (${contact.data.relationship})` : ""} · ${contact.data.phone}` : "Not provided"}
            </p>
          </Card>
          <Card>
            <CardHeader title="Documents" description="Links open a private copy that expires after 5 minutes." />
            {signed.length === 0 ? (
              <EmptyState title="No documents uploaded" />
            ) : (
              <ul className="grid gap-4 p-5 sm:grid-cols-3">
                {signed.map((d) => (
                  <li key={d.id} className="rounded-lg border border-line p-3">
                    <p className="mb-2 text-sm font-medium text-ink">{DOCUMENT_LABELS[d.doc_type as keyof typeof DOCUMENT_LABELS]}</p>
                    {d.url && d.mime_type.startsWith("image/") ? (
                      <a href={d.url} target="_blank" rel="noreferrer">
                        {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
                        <img src={d.url} alt={DOCUMENT_LABELS[d.doc_type as keyof typeof DOCUMENT_LABELS]} className="aspect-[4/3] w-full rounded-md object-cover" />
                      </a>
                    ) : d.url ? (
                      <a href={d.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-sm text-brand-700 hover:underline">
                        <FileText className="size-4" aria-hidden /> Open PDF
                      </a>
                    ) : (
                      <p className="text-sm text-ink-subtle">Preview unavailable</p>
                    )}
                    <p className="mt-2 text-xs text-ink-subtle">{(d.size_bytes / 1024).toFixed(0)} KB · {formatDateTime(d.uploaded_at)}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Verification" />
            <div className="p-5">
              {p.onboarding_status === "submitted" ? (
                <ReviewForm userId={id} />
              ) : (
                <Alert tone={p.onboarding_status === "approved" ? "success" : "info"} title={label}>
                  {p.onboarding_status === "approved" ? "This employee has portal access." : "A decision can be made once the employee submits."}
                </Alert>
              )}
            </div>
          </Card>
          <Card>
            <CardHeader title="Placement" />
            <ul className="space-y-2 p-5 text-sm">
              {(placements.data ?? []).map((a, i) => {
                const c = a.companies as unknown as { name: string } | null;
                const d = a.departments as unknown as { name: string } | null;
                return <li key={i} className="text-ink">{c?.name}<span className="block text-xs text-ink-subtle">{[a.designation, d?.name].filter(Boolean).join(" · ") || "—"}</span></li>;
              })}
              {placements.data?.length ? null : <li className="text-ink-subtle">No active placement</li>}
            </ul>
          </Card>
          <Card>
            <CardHeader title="History" />
            <ol className="space-y-3 p-5 text-sm">
              {(history.data ?? []).map((h) => (
                <li key={h.id}>
                  <p className="font-medium text-ink">{h.decision === "approved" ? "Approved" : "Returned"} by {reviewer(h.reviewer)}</p>
                  <p className="text-xs text-ink-subtle">{formatDateTime(h.created_at)}</p>
                  {h.comment ? <p className="mt-1 text-ink-muted">{h.comment}</p> : null}
                </li>
              ))}
              {history.data?.length ? null : <li className="text-ink-subtle">No decisions yet</li>}
            </ol>
          </Card>
        </div>
      </div>
    </>
  );
}
