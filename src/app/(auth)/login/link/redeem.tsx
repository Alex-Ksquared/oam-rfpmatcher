"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Notice } from "@/components/ui";
import { api } from "@/lib/api-client";

/** Asks for a click, so mail scanners that open the link can't use it up. */
export function RedeemLink({ token }: { token: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(token ? null : "This sign-in link is incomplete. Ask for a new one.");
  return (
    <div className="mt-8 space-y-4">
      {error ? <Notice tone="danger">{error}</Notice> : (
        <Button variant="primary" className="w-full" busy={busy} onClick={async () => {
          setBusy(true);
          try { await api("/api/auth/link/redeem", { body: { token } }); router.replace("/"); router.refresh(); }
          catch (e) { setError(e instanceof Error ? e.message : "Sign-in failed. Try again."); }
        }}>Finish signing in</Button>
      )}
      {error && <Button asChild className="w-full"><Link href="/login">Back to sign in</Link></Button>}
    </div>
  );
}
