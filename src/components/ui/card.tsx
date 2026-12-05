import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-2xl border border-line bg-surface shadow-[0_1px_2px_rgb(16_24_40/0.04)]", className)} {...props} />;
}

export function CardHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
      <div>
        <h2 className="text-sm font-semibold text-ink">{title}</h2>
        {description ? <p className="mt-0.5 text-sm text-ink-subtle">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function StatCard({ label, value, hint, href }: { label: string; value: number | string; hint?: string; href?: string }) {
  const body = (
    <>
      <p className="text-xs font-medium text-ink-muted sm:text-sm">{label}</p>
      <p className="mt-1.5 text-2xl sm:mt-2 sm:text-3xl font-semibold tracking-tight text-ink tabular-nums">{value}</p>
      {hint ? <p className="mt-1 text-xs text-ink-subtle">{hint}</p> : null}
    </>
  );
  return href ? (
    <a
      href={href}
      className="group relative block overflow-hidden rounded-2xl border border-line bg-surface p-4 shadow-[0_1px_2px_rgb(16_24_40/0.04)] transition hover:-translate-y-0.5 active:scale-[0.98] sm:p-5 hover:border-brand-200 hover:shadow-md"
    >
      <span className="absolute inset-x-0 top-0 h-0.5 bg-brand-600 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
      {body}
    </a>
  ) : (
    <div className="rounded-2xl border border-line bg-surface p-4 sm:p-5 shadow-[0_1px_2px_rgb(16_24_40/0.04)]">{body}</div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="px-5 py-10 text-center">
      <p className="text-sm font-medium text-ink">{title}</p>
      {children ? <div className="mx-auto mt-1 max-w-md text-sm text-ink-subtle">{children}</div> : null}
    </div>
  );
}
