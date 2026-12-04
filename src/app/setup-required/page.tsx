import { Alert } from "@/components/ui/alert";
import { BrandMark } from "@/components/brand";
import { publicSupabaseEnv } from "@/lib/env";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata = { title: "Setup required" };

/** Shown instead of a broken login when the deployment has no Supabase settings. */
export default function SetupRequired() {
  if (publicSupabaseEnv().configured) redirect("/login");
  return (
    <main className="mx-auto max-w-xl px-6 py-16">
      <BrandMark />
      <h1 className="mt-10 text-2xl font-semibold tracking-tight">This deployment is not connected to Supabase yet</h1>
      <div className="mt-6">
        <Alert tone="warning" title="Supabase: not configured">
          Set <code>NEXT_PUBLIC_SUPABASE_URL</code>, <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> and{" "}
          <code>SUPABASE_SECRET_KEY</code>, then redeploy. The README lists every step.
        </Alert>
      </div>
    </main>
  );
}
