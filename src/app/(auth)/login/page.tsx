import type { Metadata } from "next";
import { LoginForm } from "./login-form";
import { Alert } from "@/components/ui/alert";
import { InstallAppButton } from "@/components/app/install-app-button";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next, error, notice } = await searchParams;
  return (
    <>
      <h2 className="text-2xl font-semibold tracking-tight text-ink">Sign in</h2>
      <p className="mt-1 text-sm text-ink-muted">Welcome back. Use your email or username.</p>
      {notice === "pin" ? (
        <div className="mt-6">
          <Alert tone="warning" title="App PIN turned off">Too many wrong PINs. Sign in with your password, then set a new PIN under My account.</Alert>
        </div>
      ) : null}
      <div className="mt-8">
        <LoginForm next={typeof next === "string" ? next : undefined} linkError={typeof error === "string" ? error : undefined} />
      </div>
      <InstallAppButton className="mt-8" />
    </>
  );
}
