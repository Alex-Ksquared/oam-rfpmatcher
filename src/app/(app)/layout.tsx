import { requireUser } from "@/server/auth/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireUser();
  return <main className="mx-auto max-w-[1500px] p-6">{children}</main>;
}
