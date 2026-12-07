import Link from "next/link";
import { Clock3, LifeBuoy, ListChecks, NotebookPen, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Big, thumb-friendly shortcuts for the phone home screen. Hidden on large screens, where the sidebar does this job. */
export function QuickActions({ tasksHref, className }: { tasksHref: string; className?: string }) {
  const actions: { href: string; label: string; icon: LucideIcon; tint: string }[] = [
    { href: "/attendance", label: "Attendance", icon: Clock3, tint: "from-brand-500 to-brand-700 text-white shadow-[0_6px_16px_-4px_rgb(154_22_35/0.5)]" },
    { href: tasksHref, label: "Tasks", icon: ListChecks, tint: "bg-info-50 text-info-600" },
    { href: "/notes", label: "Notes", icon: NotebookPen, tint: "bg-warning-50 text-warning-600" },
    { href: "/tickets", label: "Tickets", icon: LifeBuoy, tint: "bg-success-50 text-success-600" },
  ];
  return (
    <nav aria-label="Quick actions" className={cn("mb-6 lg:hidden", className)}>
      <ul className="grid grid-cols-4 gap-2.5">
        {actions.map(({ href, label, icon: Icon, tint }) => (
          <li key={label}>
            <Link
              href={href}
              className="flex flex-col items-center gap-2 rounded-2xl border border-line bg-surface px-1 py-3 text-center text-xs font-medium text-ink shadow-[0_1px_2px_rgb(16_24_40/0.04)] transition-transform active:scale-95"
            >
              <span className={cn("flex size-11 items-center justify-center rounded-2xl", tint.startsWith("from-") ? `bg-gradient-to-br ${tint}` : tint)}>
                <Icon className="size-5" aria-hidden />
              </span>
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
