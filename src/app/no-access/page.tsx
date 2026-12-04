import { Alert } from "@/components/ui/alert";
import { BrandMark } from "@/components/brand";
import { requireUser } from "@/lib/auth/context";

export const metadata = { title: "No portal assigned" };

export default async function NoAccess() {
  const ctx = await requireUser();
  return (
    <main className="mx-auto max-w-xl px-6 py-16">
      <BrandMark />
      <h1 className="mt-10 text-2xl font-semibold tracking-tight">Your account has no portal yet</h1>
      <div className="mt-6 space-y-4">
        <Alert tone="info">
          You are signed in as <strong>{ctx.email}</strong>, but no role has been assigned to this account. Please ask your administrator to
          assign one.
        </Alert>
        <form action="/auth/signout" method="post">
          <button className="text-sm font-medium text-brand-700 hover:underline">Sign out</button>
        </form>
      </div>
    </main>
  );
}
