import type { Metadata } from "next";
import { LoginForm } from "./login-form";
import { InstallAppButton } from "@/components/app/install-app-button";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next, error } = await searchParams;
  return (
    <>
      <h2 className="text-2xl font-semibold tracking-tight text-ink">Sign in</h2>
      <p className="mt-1 text-sm text-ink-muted">Welcome back. Use your email or username.</p>
      <div className="mt-8">
        <LoginForm next={typeof next === "string" ? next : undefined} linkError={typeof error === "string" ? error : undefined} />
      </div>
      <InstallAppButton className="mt-8" />
    </>
  );
}
