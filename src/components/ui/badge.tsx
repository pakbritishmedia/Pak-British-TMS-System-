import { cva, type VariantProps } from "class-variance-authority";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const badge = cva("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", {
  variants: {
    tone: {
      neutral: "bg-canvas text-ink-muted ring-line",
      success: "bg-success-50 text-success-600 ring-success-600/20",
      warning: "bg-warning-50 text-warning-600 ring-warning-600/20",
      danger: "bg-danger-50 text-danger-600 ring-danger-600/20",
      info: "bg-info-50 text-info-600 ring-info-600/20",
      brand: "bg-brand-50 text-brand-700 ring-brand-600/20",
    },
  },
  defaultVariants: { tone: "neutral" },
});

export function Badge({ tone, children, className }: VariantProps<typeof badge> & { children: ReactNode; className?: string }) {
  return <span className={cn(badge({ tone }), className)}>{children}</span>;
}
