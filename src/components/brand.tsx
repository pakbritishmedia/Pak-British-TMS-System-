import Image from "next/image";
import { cn } from "@/lib/utils";

/**
 * Pak British Educational Services logo.
 * full: the complete logo with name; compact: the globe mark only (small headers).
 */
export function BrandMark({ compact = false, className, caption = true }: { compact?: boolean; className?: string; caption?: boolean; tone?: "dark" | "light" }) {
  if (compact) {
    return <Image src="/brand/pak-british-mark.png" alt="Pak British" width={32} height={32} className={cn("size-8", className)} priority />;
  }
  return (
    <div className={cn("max-w-[210px] px-1", className)}>
      <Image
        src="/brand/pak-british-logo.png"
        alt="Pak British Educational Services"
        width={959}
        height={210}
        className="h-auto w-full"
        priority
      />
      {caption ? <p className="mt-2 text-[11px] font-medium uppercase tracking-[0.18em] text-ink-subtle">Task & HR Portal</p> : null}
    </div>
  );
}
