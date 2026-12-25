"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button, Field, Input, Notice } from "@/components/ui";
import { api } from "@/lib/api-client";
import { ROLE_LABELS, ROLES, type Role } from "@/lib/types";

export function LoginForm({ sso, demo, initialError }: { sso: boolean; demo: boolean; initialError: string | null }) {
  const router = useRouter();
  const emailRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(initialError);
  const [link, setLink] = useState<{ email: string; demoLink: string | null } | null>(null);

  const attempt = async (key: string, action: () => Promise<void>) => {
    setBusy(key); setError(null); setLink(null);
    try { await action(); } catch (e) { setError(e instanceof Error ? e.message : "Sign-in failed. Try again."); setBusy(null); }
  };
  const enter = () => { router.replace("/"); router.refresh(); };

  return (
    <>
      <form className="mt-8 space-y-4" onSubmit={(e) => { e.preventDefault(); void attempt("password", async () => { await api("/api/auth/login", { body: { email, password } }); enter(); }); }}>
        {error && <Notice tone="danger">{error}</Notice>}
        <Field label="Email"><Input ref={emailRef} type="email" name="email" autoComplete="username" placeholder="name@oberweis.net" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Password"><Input type="password" name="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <Button type="submit" variant="primary" className="w-full" busy={busy === "password"} disabled={!!busy}>Sign in</Button>
      </form>
      <div className="mt-3 space-y-3">
        <Button variant="link" size="inline" busy={busy === "link"} disabled={!!busy} onClick={() => {
          if (!emailRef.current?.value || !emailRef.current.checkValidity()) { setError("Enter your email address first."); emailRef.current?.focus(); return; }
          void attempt("link", async () => {
            const res = await api<{ demoLink: string | null }>("/api/auth/link", { body: { email } });
            setLink({ email, demoLink: res.demoLink }); setBusy(null);
          });
        }}>Email me a sign-in link instead</Button>
        {link && (
          <Notice tone="strong" title="Sign-in link ready">
            {link.demoLink ? <>Demo mode doesn&apos;t send email. <Link className="font-medium text-focus underline" href={link.demoLink}>Open the sign-in link</Link></> : <>Check {link.email}. The link works once and expires in 15 minutes.</>}
          </Notice>
        )}
        {sso && <Button asChild className="w-full"><a href="/api/auth/oidc/start">Sign in with single sign-on</a></Button>}
      </div>
      {demo && (
        <section className="mt-8 border-t border-line pt-5" aria-labelledby="demo-heading">
          <h2 id="demo-heading" className="text-sm font-medium">Try the demo as</h2>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {ROLES.map((role: Role) => <Button key={role} disabled={!!busy} busy={busy === role} onClick={() => void attempt(role, async () => { await api("/api/auth/demo", { body: { role } }); enter(); })}>{ROLE_LABELS[role]}</Button>)}
          </div>
        </section>
      )}
    </>
  );
}
