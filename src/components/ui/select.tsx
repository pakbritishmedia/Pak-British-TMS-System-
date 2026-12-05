import type { SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "block h-11 w-full rounded-lg border border-line bg-surface px-3 text-base text-ink sm:h-10 sm:text-sm",
        "focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100 aria-[invalid=true]:border-danger-600",
        className,
      )}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "block min-h-24 w-full rounded-lg border border-line bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-subtle sm:text-sm",
        "focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100 aria-[invalid=true]:border-danger-600",
        className,
      )}
      {...props}
    />
  );
}
