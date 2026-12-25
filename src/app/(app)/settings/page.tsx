import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { Page } from "@/components/shell/page";
import { PageHeader } from "@/components/ui";
import { can } from "@/lib/permissions";
import { requireUser } from "@/server/auth/session";
import { getDb, t } from "@/server/db";
import { getSettings, listStrategies } from "@/server/settings";
import { SettingsView } from "./settings-view";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await requireUser();
  const [settings, strategies, [row]] = await Promise.all([getSettings(), listStrategies(), (await getDb()).select({ hash: t.users.passwordHash }).from(t.users).where(eq(t.users.id, user.id))]);
  return (
    <Page>
      <PageHeader title="Settings" />
      <SettingsView user={user} hasPassword={!!row?.hash} canEdit={can(user.role, "settings.edit")} settings={{ stalenessDays: settings.stalenessDays, maxUploadMb: settings.maxUploadMb, brand: settings.brand, exportDefaults: settings.exportDefaults }}
        strategies={strategies.map((s) => ({ id: s.id, name: s.name, benchmarkLabel: s.benchmarkLabel, active: s.active, builtIn: s.isFirmWide || s.name === "Custom" }))} />
    </Page>
  );
}
