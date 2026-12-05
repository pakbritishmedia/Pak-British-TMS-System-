import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { BrandMark } from "@/components/brand";
import { getUserContext } from "@/lib/auth/context";

export const metadata = { title: "Account unavailable" };

export default async function AccountDisabled() {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login");
  if (ctx.enabled) redirect("/");
  return (
    <main className="mx-auto max-w-xl px-6 py-16">
      <BrandMark />
      <h1 className="mt-10 text-2xl font-semibold tracking-tight">This account is not active</h1>
      <div className="mt-6 space-y-4">
        <Alert tone="warning">
          The account for <strong>{ctx.email}</strong> is {ctx.accountStatus}. If you think this is a mistake, contact HR or your administrator.
        </Alert>
        <form action="/auth/signout" method="post">
          <button className="text-sm font-medium text-brand-700 hover:underline">Sign out</button>
        </form>
      </div>
    </main>
  );
}
