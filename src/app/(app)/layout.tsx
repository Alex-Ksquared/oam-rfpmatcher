import { Sidebar } from "@/components/shell/sidebar";
import { aiMode } from "@/server/ai";
import { requireUser } from "@/server/auth/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <div className="flex h-dvh">
      <a href="#main" className="sr-only z-50 rounded-md bg-navy px-3 py-2 text-white focus:not-sr-only focus:absolute focus:left-3 focus:top-3">Skip to content</a>
      <Sidebar user={{ name: user.name, email: user.email, role: user.role }} demoAi={aiMode() === "demo"} />
      <main id="main" tabIndex={-1} className="flex min-h-0 min-w-0 flex-1 flex-col outline-none">{children}</main>
    </div>
  );
}
