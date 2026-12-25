import "@fontsource-variable/inter";
import "@fontsource-variable/source-serif-4";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import type { Metadata } from "next";
import { Toaster } from "sonner";

export const metadata: Metadata = {
  title: { default: "OAM RFP Matcher", template: "%s | OAM RFP Matcher" },
  description: "Match, draft, and deliver institutional RFP responses.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <Toaster position="bottom-right" toastOptions={{ style: { fontFamily: "var(--font-sans)", borderRadius: "6px" } }} />
      </body>
    </html>
  );
}
