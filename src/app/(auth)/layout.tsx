import Image from "next/image";
import { ClipboardCheck, Clock3, ShieldCheck, UsersRound } from "lucide-react";
import { BrandMark } from "@/components/brand";

const HIGHLIGHTS = [
  { icon: ClipboardCheck, title: "Work that gets done", body: "Assign tasks, track progress and rate every finished job." },
  { icon: Clock3, title: "Attendance you can trust", body: "Check in, check out and a daily review by each team lead." },
  { icon: UsersRound, title: "Every person, every company", body: "Staff records, HR, multiple roles and companies in one profile." },
  { icon: ShieldCheck, title: "Private by design", body: "Each person sees only what their role allows." },
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden flex-col overflow-hidden bg-surface lg:flex">
        <div className="brand-stripe h-1.5 w-full" aria-hidden />
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(55% 45% at 100% 100%, rgb(185 28 43 / 0.10), transparent 70%), radial-gradient(40% 35% at 0% 100%, rgb(199 154 44 / 0.12), transparent 70%)",
          }}
          aria-hidden
        />
        <Image
          src="/brand/pak-british-mark.png"
          alt=""
          width={256}
          height={256}
          className="pointer-events-none absolute -right-28 -bottom-28 size-[26rem] opacity-[0.07]"
          aria-hidden
        />
        <div className="relative flex flex-1 flex-col justify-between p-12">
          <BrandMark className="max-w-[300px]" />
          <div className="max-w-md">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold-500">Since 1997 · One group, one workspace</p>
            <h1 className="mt-4 text-4xl font-semibold leading-tight tracking-tight text-charcoal">
              One portal to run every <span className="text-brand-600">Pak British</span> company.
            </h1>
            <p className="mt-4 text-base leading-relaxed text-ink-muted">
              Tasks, attendance, performance, HR and support, all in one secure place for the whole team.
            </p>
            <ul className="mt-8 space-y-5">
              {HIGHLIGHTS.map(({ icon: Icon, title, body }) => (
                <li key={title} className="flex gap-4">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 ring-1 ring-brand-100">
                    <Icon className="size-5 text-brand-600" aria-hidden />
                  </span>
                  <span>
                    <span className="block text-sm font-semibold text-ink">{title}</span>
                    <span className="block text-sm text-ink-muted">{body}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <p className="text-xs text-ink-subtle">Authorised staff only. Activity is recorded.</p>
        </div>
      </section>
      <section className="relative flex items-center justify-center overflow-hidden border-l border-line bg-canvas px-4 py-12 sm:px-6">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-80 lg:hidden"
          style={{ background: "radial-gradient(90% 70% at 50% 0%, rgb(185 28 43 / 0.12), transparent 70%), radial-gradient(50% 40% at 100% 10%, rgb(199 154 44 / 0.14), transparent 70%)" }}
          aria-hidden
        />
        <div className="relative w-full max-w-md">
          <div className="mb-8 flex flex-col items-center gap-3 text-center lg:hidden">
            <BrandMark className="max-w-[240px] text-center" />
            <p className="max-w-xs text-sm text-ink-muted">One portal to run every <span className="font-semibold text-brand-700">Pak British</span> company.</p>
          </div>
          <div className="rounded-2xl border border-line bg-surface p-6 shadow-[0_8px_30px_rgb(16_24_40/0.06)] sm:p-8">{children}</div>
          <p className="mt-6 text-center text-xs text-ink-subtle">© {new Date().getFullYear()} Pak British Educational Services (Pvt.) Ltd</p>
        </div>
      </section>
    </div>
  );
}
