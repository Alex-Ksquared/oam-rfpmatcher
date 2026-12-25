import { asc } from "drizzle-orm";
import type { Metadata } from "next";
import { Page } from "@/components/shell/page";
import { blocksToMarkdown } from "@/lib/blocks";
import { can } from "@/lib/permissions";
import { requireUser } from "@/server/auth/session";
import { getDb, t } from "@/server/db";
import { listFacts } from "@/server/facts";
import { listStrategies } from "@/server/settings";
import { FactsView } from "./facts-view";

export const metadata: Metadata = { title: "Firm facts" };

export default async function FactsPage() {
  const user = await requireUser();
  const db = await getDb();
  const [facts, strategies, boilerplate] = await Promise.all([listFacts(), listStrategies(), db.select().from(t.boilerplate).orderBy(asc(t.boilerplate.label))]);
  return (
    <Page width="wide">
      <FactsView facts={facts} strategies={strategies.map((s) => ({ id: s.id, name: s.name, isFirmWide: s.isFirmWide }))} boilerplate={boilerplate.map((b) => ({ key: b.key, label: b.label, blocks: b.blocks, markdown: blocksToMarkdown(b.blocks) }))} canEdit={can(user.role, "facts.edit")} />
    </Page>
  );
}
