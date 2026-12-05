"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError, FieldHint, Label } from "@/components/ui/field";
import { Textarea } from "@/components/ui/select";
import { reviewRegistration } from "@/server/actions/people";

export function ReviewForm({ userId }: { userId: string }) {
  const router = useRouter();
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string>();
  const [commentError, setCommentError] = useState<string>();
  const [done, setDone] = useState<string>();
  const [pending, startTransition] = useTransition();

  const decide = (decision: "approved" | "returned") => {
    setError(undefined);
    setCommentError(undefined);
    if (decision === "returned" && comment.trim().length < 3) {
      setCommentError("Say what needs correcting so the employee can fix it.");
      return;
    }
    startTransition(async () => {
      const r = await reviewRegistration({ userId, decision, comment: comment.trim() || undefined });
      if (r.ok) {
        setDone(r.message);
        router.refresh();
      } else setError(r.error);
    });
  };

  if (done) return <Alert tone="success" title={done} />;
  return (
    <div className="space-y-4">
      {error ? <Alert tone="danger" title="Could not save the decision">{error}</Alert> : null}
      <div>
        <Label htmlFor="review-comment">Comment for the employee</Label>
        <Textarea
          id="review-comment"
          rows={3}
          maxLength={1000}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          aria-invalid={Boolean(commentError)}
          aria-describedby={commentError ? "review-comment-error" : "review-comment-hint"}
        />
        {commentError ? <FieldError id="review-comment-error" message={commentError} /> : <FieldHint id="review-comment-hint">Required when you return the registration. Optional when approving.</FieldHint>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => decide("approved")} disabled={pending}>Approve registration</Button>
        <Button type="button" variant="secondary" onClick={() => decide("returned")} disabled={pending}>Return for corrections</Button>
      </div>
    </div>
  );
}
