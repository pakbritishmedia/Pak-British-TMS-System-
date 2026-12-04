import { AlertCircle, CheckCircle2, Info, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const tones = {
  info: { box: "bg-info-50 text-info-600 border-info-600/20", Icon: Info },
  success: { box: "bg-success-50 text-success-600 border-success-600/20", Icon: CheckCircle2 },
  warning: { box: "bg-warning-50 text-warning-600 border-warning-600/20", Icon: TriangleAlert },
  danger: { box: "bg-danger-50 text-danger-600 border-danger-600/20", Icon: AlertCircle },
};

export function Alert({ tone = "info", title, children }: { tone?: keyof typeof tones; title?: string; children?: ReactNode }) {
  const { box, Icon } = tones[tone];
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={cn("flex gap-3 rounded-lg border px-4 py-3 text-sm", box)}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="text-ink">
        {title ? <p className="font-medium">{title}</p> : null}
        {children ? <div className={cn(title && "mt-0.5", "text-ink-muted")}>{children}</div> : null}
      </div>
    </div>
  );
}
