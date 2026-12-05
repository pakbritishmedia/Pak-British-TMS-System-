import { BrandMark } from "@/components/brand";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden flex-col justify-between overflow-hidden bg-sidebar p-12 lg:flex">
        <BrandMark tone="light" />
        <div className="max-w-md">
          <p className="text-sm font-medium uppercase tracking-widest text-brand-500">One group, one workspace</p>
          <h1 className="mt-4 text-4xl font-semibold leading-tight tracking-tight text-white">
            Tasks, people and HR for every Pak British company.
          </h1>
          <p className="mt-4 text-base text-zinc-400">
            Sign in with the account your administrator created for you. Your portal opens with the tools for your role.
          </p>
        </div>
        <p className="text-xs text-zinc-500">Authorised staff only. Activity is recorded.</p>
        <div className="pointer-events-none absolute -right-24 -bottom-24 size-96 rounded-full border border-white/5" aria-hidden />
        <div className="pointer-events-none absolute -right-8 -bottom-8 size-64 rounded-full border border-brand-600/30" aria-hidden />
      </section>
      <section className="flex items-center justify-center bg-surface px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-10 lg:hidden">
            <BrandMark />
          </div>
          {children}
        </div>
      </section>
    </div>
  );
}
