import { cn } from "@/lib/utils";

export function BrandMark({ tone = "dark", compact = false }: { tone?: "dark" | "light"; compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 px-1">
      <span className="flex size-8 items-center justify-center rounded-lg bg-brand-600 text-sm font-bold text-white" aria-hidden>
        PB
      </span>
      {compact ? null : (
        <span className={cn("leading-tight", tone === "light" ? "text-white" : "text-ink")}>
          <span className="block text-sm font-semibold">Pak British Group</span>
          <span className={cn("block text-xs", tone === "light" ? "text-zinc-400" : "text-ink-subtle")}>Task & HR Management</span>
        </span>
      )}
    </div>
  );
}
