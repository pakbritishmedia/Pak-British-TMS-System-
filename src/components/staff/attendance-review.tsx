"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/field";
import { Textarea } from "@/components/ui/select";
import { reviewAttendance } from "@/server/actions/staff";
import { StarRating } from "./star-rating";

/** A senior's day-end review of one attendance record. */
export function AttendanceReviewForm({ id }: { id: string }) {
  const router = useRouter();
  const [behaviour, setBehaviour] = useState<number>();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const run = (decision: "approved" | "flagged") =>
    startTransition(async () => {
      setError(undefined);
      if (decision === "flagged" && !note.trim()) return setError("Add a note saying what is wrong.");
      const r = await reviewAttendance({ id, decision, behaviour, note });
      if (!r.ok) return setError(r.error);
      router.refresh();
    });
  return (
    <div className="space-y-3">
      <StarRating name={`behaviour-${id}`} label="Behaviour today" value={behaviour} onChange={setBehaviour} />
      <div>
        <Label htmlFor={`note-${id}`}>Note (needed when flagging)</Label>
        <Textarea id={`note-${id}`} rows={2} className="min-h-16" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="flex gap-2">
        <Button onClick={() => run("approved")} disabled={pending}>Approve</Button>
        <Button variant="secondary" onClick={() => run("flagged")} disabled={pending}>Flag</Button>
      </div>
    </div>
  );
}
