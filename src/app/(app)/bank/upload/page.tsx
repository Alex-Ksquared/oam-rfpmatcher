import type { Metadata } from "next";
import Link from "next/link";
import { BankUpload } from "@/components/bank/upload";
import { Page } from "@/components/shell/page";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/server/auth/session";
import { getSettings, listStrategies } from "@/server/settings";

export const metadata: Metadata = { title: "Upload past responses" };

export default async function UploadPage() {
  await requireUser("bank.upload");
  const [strategies, { maxUploadMb }] = await Promise.all([listStrategies({ activeOnly: true }), getSettings()]);
  return (
    <Page>
      <PageHeader back={<Link href="/bank" className="hover:underline">Q&amp;A bank</Link>} title="Upload past responses" description="Add completed RFPs, RFIs or DDQs. You review every question and answer before anything enters the bank." />
      <BankUpload strategies={strategies.map(({ id, name }) => ({ id, name }))} maxUploadMb={maxUploadMb} />
    </Page>
  );
}
