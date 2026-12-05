"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Loader2, Upload } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError, FieldHint, Input, Label } from "@/components/ui/field";
import { Textarea } from "@/components/ui/select";
import { createClient } from "@/lib/supabase/client";
import { ALLOWED_UPLOAD_TYPES, DOCUMENT_LABELS, MAX_UPLOAD_BYTES, registrationSchema, type RegistrationInput } from "@/lib/validation/people";
import { recordDocument, saveRegistrationDraft, submitRegistration } from "@/server/actions/people";

type DocType = "photo" | "cnic_front" | "cnic_back";
const REQUIRED_DOCS: DocType[] = ["photo", "cnic_front", "cnic_back"];
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };

export function RegistrationForm({
  userId,
  defaults,
  uploaded,
}: {
  userId: string;
  defaults: Partial<RegistrationInput>;
  uploaded: Partial<Record<DocType, string>>;
}) {
  const router = useRouter();
  const [result, setResult] = useState<{ tone: "success" | "danger"; text: string }>();
  const [docs, setDocs] = useState(uploaded);
  const [pending, startTransition] = useTransition();
  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors, isDirty },
    reset,
  } = useForm<RegistrationInput>({ resolver: zodResolver(registrationSchema), defaultValues: defaults });

  const f = (name: keyof RegistrationInput) => ({
    id: name,
    ...register(name),
    "aria-invalid": Boolean(errors[name]),
    "aria-describedby": errors[name] ? `${name}-error` : undefined,
  });

  const saveDraft = () =>
    startTransition(async () => {
      setResult(undefined);
      const r = await saveRegistrationDraft(getValues());
      setResult(r.ok ? { tone: "success", text: r.message ?? "Draft saved." } : { tone: "danger", text: r.error });
      if (r.ok) reset(getValues());
    });

  const missingDocs = REQUIRED_DOCS.filter((d) => !docs[d]);

  return (
    <form
      noValidate
      className="space-y-8"
      onSubmit={handleSubmit((values) =>
        startTransition(async () => {
          setResult(undefined);
          if (missingDocs.length) {
            setResult({ tone: "danger", text: `Upload your ${missingDocs.map((d) => DOCUMENT_LABELS[d]).join(", ")} first.` });
            return;
          }
          const r = await submitRegistration(values);
          if (r.ok) router.refresh();
          else setResult({ tone: "danger", text: r.error });
        }),
      )}
    >
      <section aria-labelledby="personal-heading" className="space-y-4">
        <h2 id="personal-heading" className="text-base font-semibold text-ink">Personal details</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name (as on CNIC)" name="full_name" error={errors.full_name?.message}><Input autoComplete="name" {...f("full_name")} /></Field>
          <Field label="Father's name" name="father_name" error={errors.father_name?.message}><Input {...f("father_name")} /></Field>
          <Field label="CNIC number" name="cnic" error={errors.cnic?.message} hint="Format 12345-1234567-1"><Input inputMode="numeric" placeholder="12345-1234567-1" {...f("cnic")} /></Field>
          <Field label="Mobile number" name="phone" error={errors.phone?.message}><Input type="tel" autoComplete="tel" {...f("phone")} /></Field>
          <Field label="Personal email (optional)" name="personal_email" error={errors.personal_email?.message}><Input type="email" {...f("personal_email")} /></Field>
          <Field label="Date of birth (optional)" name="date_of_birth" error={errors.date_of_birth?.message}><Input type="date" {...f("date_of_birth")} /></Field>
        </div>
        <Field label="Home address" name="address" error={errors.address?.message}><Textarea rows={2} autoComplete="street-address" {...f("address")} /></Field>
      </section>

      <section aria-labelledby="emergency-heading" className="space-y-4">
        <h2 id="emergency-heading" className="text-base font-semibold text-ink">Emergency contact</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Name" name="emergency_name" error={errors.emergency_name?.message}><Input {...f("emergency_name")} /></Field>
          <Field label="Relationship (optional)" name="emergency_relationship" error={errors.emergency_relationship?.message}><Input {...f("emergency_relationship")} /></Field>
          <Field label="Phone" name="emergency_phone" error={errors.emergency_phone?.message}><Input type="tel" {...f("emergency_phone")} /></Field>
        </div>
      </section>

      <section aria-labelledby="docs-heading" className="space-y-4">
        <div>
          <h2 id="docs-heading" className="text-base font-semibold text-ink">Photograph and CNIC</h2>
          <p className="text-sm text-ink-muted">JPG, PNG or WebP up to 5 MB. The CNIC images may also be PDF. Only you and HR can see these files.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          {REQUIRED_DOCS.map((d) => (
            <DocumentUpload key={d} userId={userId} docType={d} done={docs[d]} onUploaded={(name) => setDocs((s) => ({ ...s, [d]: name }))} />
          ))}
        </div>
      </section>

      {result ? <Alert tone={result.tone} title={result.text} /> : null}
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-6">
        <Button type="submit" disabled={pending}>
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          Submit for HR verification
        </Button>
        <Button type="button" variant="secondary" onClick={saveDraft} disabled={pending}>Save draft</Button>
        {isDirty ? <span className="text-xs text-ink-subtle">You have unsaved changes.</span> : null}
      </div>
    </form>
  );
}

function Field({ label, name, error, hint, children }: { label: string; name: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <Label htmlFor={name}>{label}</Label>
      {children}
      {error ? <FieldError id={`${name}-error`} message={error} /> : hint ? <FieldHint id={`${name}-hint`}>{hint}</FieldHint> : null}
    </div>
  );
}

function DocumentUpload({ userId, docType, done, onUploaded }: { userId: string; docType: DocType; done?: string; onUploaded: (name: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const accept = docType === "photo" ? ALLOWED_UPLOAD_TYPES.filter((t) => t.startsWith("image/")) : ALLOWED_UPLOAD_TYPES;

  const upload = async (file: File) => {
    setError(undefined);
    if (!accept.includes(file.type)) return setError("This file type is not allowed.");
    if (file.size > MAX_UPLOAD_BYTES) return setError("The file is larger than 5 MB.");
    setBusy(true);
    try {
      const path = `${userId}/${docType}-${crypto.randomUUID()}.${EXT[file.type]}`;
      const { error: upErr } = await createClient().storage.from("employee-documents").upload(path, file, { contentType: file.type, upsert: false });
      if (upErr) return setError(`Upload failed: ${upErr.message}`);
      const r = await recordDocument({ docType, path, mimeType: file.type, size: file.size });
      if (!r.ok) return setError(r.error);
      onUploaded(file.name);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  const id = `doc-${docType}`;
  return (
    <div className="rounded-lg border border-dashed border-line p-4">
      <p className="text-sm font-medium text-ink">{DOCUMENT_LABELS[docType]}</p>
      <p className="mt-1 flex items-center gap-1 text-xs text-ink-subtle">
        {done ? <><CheckCircle2 className="size-3.5 text-success-600" aria-hidden /> Uploaded</> : "Not uploaded"}
      </p>
      <label htmlFor={id} className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm font-medium text-ink hover:bg-canvas focus-within:ring-2 focus-within:ring-brand-100">
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Upload className="size-4" aria-hidden />}
        {busy ? "Uploading…" : done ? "Replace" : "Choose file"}
        <input
          ref={input}
          id={id}
          type="file"
          accept={accept.join(",")}
          className="sr-only"
          disabled={busy}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
        />
      </label>
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}
