import type { ReactNode } from "react";
import { ApertureMark } from "@/components/shell/sidebar";

/** The mark opens to a page of questions: the firm's aperture is the only ornament. */
export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-dvh bg-surface lg:grid-cols-[1.05fr_1fr]">
      <div className="relative hidden overflow-hidden bg-navy-soft lg:block" aria-hidden>
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"><ApertureMark size={560} /></div>
      </div>
      <div className="flex flex-col justify-center px-6 py-10 sm:px-16">
        <div className="mx-auto w-full max-w-sm">
          <h1 className="text-3xl font-semibold tracking-tight">OAM RFP Matcher</h1>
          <p className="mt-2 text-ink-2">Match, draft, and deliver institutional RFP responses.</p>
          {children}
          <p className="mt-8 text-xs text-ink-3">Access is limited to Oberweis Asset Management staff.</p>
        </div>
      </div>
    </main>
  );
}
