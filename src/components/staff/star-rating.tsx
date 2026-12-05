"use client";

import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

const WORDS = ["", "Poor", "Below expectations", "Meets expectations", "Good", "Excellent"];

/** 1 to 5 star rating as a radio group (keyboard: arrow keys). */
export function StarRating({ name, value, onChange, label }: { name: string; value?: number; onChange: (v: number) => void; label: string }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium text-ink">{label}</legend>
      <div className="flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="cursor-pointer rounded p-0.5 focus-within:ring-2 focus-within:ring-brand-100">
            <input type="radio" name={name} value={n} checked={value === n} onChange={() => onChange(n)} className="sr-only" />
            <Star className={cn("size-6", value && n <= value ? "fill-amber-500 text-amber-500" : "text-ink-subtle")} aria-hidden />
            <span className="sr-only">{n} star{n > 1 ? "s" : ""}, {WORDS[n]}</span>
          </label>
        ))}
        <span className="ml-2 text-sm text-ink-muted" aria-live="polite">{value ? `${value}/5 · ${WORDS[value]}` : "Not rated"}</span>
      </div>
    </fieldset>
  );
}

export function Stars({ value }: { value: number | null | undefined }) {
  if (!value) return <span className="text-ink-subtle">Not rated</span>;
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={cn("size-4", n <= value ? "fill-amber-500 text-amber-500" : "text-line")} aria-hidden />
      ))}
    </span>
  );
}
