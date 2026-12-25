import type { Metadata } from "next";
import Link from "next/link";
import { NewRfpForm } from "@/components/rfps/new-rfp-form";
import { Page } from "@/components/shell/page";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/server/auth/session";
import { getSettings, listStrategies } from "@/server/settings";

export const metadata: Metadata = { title: "New RFP" };

export default async function NewRfpPage() {
  await requireUser("rfp.create");
  const [strategies, settings] = await Promise.all([listStrategies({ activeOnly: true }), getSettings()]);
  return (
    <Page>
      <PageHeader back={<Link href="/rfps" className="hover:underline">RFPs</Link>} title="New RFP" description="Add the questionnaire. You'll check the extracted questions against the original before matching starts." />
      <NewRfpForm strategies={strategies.map((s) => ({ id: s.id, name: s.name }))} maxUploadMb={settings.maxUploadMb} />
    </Page>
  );
}
