import type { InputHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Label({ htmlFor, children }: { htmlFor: string; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-ink">
      {children}
    </label>
  );
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "block h-11 w-full rounded-lg border border-line bg-surface px-3 text-base text-ink placeholder:text-ink-subtle sm:h-10 sm:text-sm",
        "focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100",
        "aria-[invalid=true]:border-danger-600 aria-[invalid=true]:ring-danger-50",
        className,
      )}
      {...props}
    />
  );
}

export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1.5 text-sm text-danger-600">
      {message}
    </p>
  );
}

export function FieldHint({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} className="mt-1.5 text-xs text-ink-subtle">
      {children}
    </p>
  );
}
