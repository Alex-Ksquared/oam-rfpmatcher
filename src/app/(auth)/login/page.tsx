import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { NOT_ALLOWED } from "@/server/auth/access";
import { getCurrentUser } from "@/server/auth/session";
import { env } from "@/server/env";
import { AuthFrame } from "../frame";
import { LoginForm } from "./form";

export const metadata: Metadata = { title: "Sign in" };
const ERRORS: Record<string, string> = { sso: "Single sign-on didn't finish. Try again, or use another way to sign in.", denied: NOT_ALLOWED };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await getCurrentUser()) redirect("/");
  const { error } = await searchParams;
  return (
    <AuthFrame>
      <LoginForm sso={!!env.oidc} demo={env.demoMode} initialError={error ? (ERRORS[error] ?? null) : null} />
    </AuthFrame>
  );
}
