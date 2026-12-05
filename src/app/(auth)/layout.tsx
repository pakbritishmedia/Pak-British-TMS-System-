import { ClipboardCheck, ShieldCheck, UsersRound } from "lucide-react";
import { BrandMark } from "@/components/brand";

const HIGHLIGHTS = [
  { icon: ClipboardCheck, title: "Tasks that move", body: "Assign, prioritise and review work across every company." },
  { icon: UsersRound, title: "People and HR in one place", body: "Registration, verification and employee records." },
  { icon: ShieldCheck, title: "Private by design", body: "Each person sees only what their role allows." },
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden flex-col justify-between overflow-hidden bg-sidebar p-12 lg:flex">
        <div
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{ background: "radial-gradient(60% 50% at 85% 100%, rgb(200 16 46 / 0.25), transparent 70%)" }}
          aria-hidden
        />
        <BrandMark tone="light" />
        <div className="relative max-w-md">
          <p className="text-sm font-medium uppercase tracking-widest text-brand-500">One group, one workspace</p>
          <h1 className="mt-4 text-4xl font-semibold leading-tight tracking-tight text-white">
            Tasks, people and HR for every Pak British company.
          </h1>
          <ul className="mt-10 space-y-6">
            {HIGHLIGHTS.map(({ icon: Icon, title, body }) => (
              <li key={title} className="flex gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-white/5 ring-1 ring-white/10">
                  <Icon className="size-5 text-brand-500" aria-hidden />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-white">{title}</span>
                  <span className="block text-sm text-zinc-400">{body}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-zinc-500">Authorised staff only. Activity is recorded.</p>
        <div className="pointer-events-none absolute -right-24 -bottom-24 size-96 rounded-full border border-white/5" aria-hidden />
        <div className="pointer-events-none absolute -right-8 -bottom-8 size-64 rounded-full border border-brand-600/30" aria-hidden />
      </section>
      <section className="flex items-center justify-center bg-canvas px-4 py-12 sm:px-6">
        <div className="w-full max-w-md">
          <div className="mb-8 lg:hidden">
            <BrandMark />
          </div>
          <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm sm:p-8">{children}</div>
          <p className="mt-6 text-center text-xs text-ink-subtle">© {new Date().getFullYear()} Pak British Group</p>
        </div>
      </section>
    </div>
  );
}
