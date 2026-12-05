import Image from "next/image";
import type { ReactNode } from "react";
import { karachiGreeting } from "@/lib/utils";

/** Dashboard greeting in the brand colours. */
export function WelcomeBanner({ name, subtitle, actions }: { name: string; subtitle: string; actions?: ReactNode }) {
  const { greeting, date } = karachiGreeting();
  return (
    <section className="relative mb-4 overflow-hidden rounded-3xl bg-gradient-to-br from-brand-700 via-brand-600 to-brand-800 px-5 py-6 sm:px-6 sm:py-7 lg:mb-6 text-white shadow-[0_10px_30px_rgb(154_22_35/0.25)] sm:px-8">
      <Image
        src="/brand/pak-british-mark.png"
        alt=""
        width={256}
        height={256}
        className="pointer-events-none absolute -top-10 -right-10 size-56 opacity-15 mix-blend-luminosity"
        aria-hidden
      />
      <span className="pointer-events-none absolute -bottom-16 -left-10 size-44 rounded-full bg-white/5 ring-1 ring-white/10" aria-hidden />
      <span className="pointer-events-none absolute -bottom-24 left-24 size-56 rounded-full bg-gold-400/10" aria-hidden />
      <div className="absolute inset-x-0 bottom-0 h-1 bg-gradient-to-r from-gold-500 via-gold-400 to-transparent" aria-hidden />
      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-white/70">{date}</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
            {greeting}, {name}
          </h1>
          <p className="mt-1 text-sm text-white/80">{subtitle}</p>
        </div>
        {actions}
      </div>
    </section>
  );
}
