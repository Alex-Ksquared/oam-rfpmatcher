import type { Metadata } from "next";
import Link from "next/link";
import { DuplicateGroups } from "@/components/bank/duplicates";
import { Page } from "@/components/shell/page";
import { EmptyState, PageHeader, Panel } from "@/components/ui";
import { can } from "@/lib/permissions";
import { requireUser } from "@/server/auth/session";
import { findDuplicates } from "@/server/bank/duplicates";

export const metadata: Metadata = { title: "Duplicates" };

export default async function DuplicatesPage() {
  const user = await requireUser();
  const groups = await findDuplicates();
  return (
    <Page width="wide">
      <PageHeader back={<Link href="/bank" className="hover:underline">Q&amp;A bank</Link>} title="Duplicates" description="Questions that ask nearly the same thing. Choose the answer to keep. The others are archived with a link to it, and nothing is deleted." />
      {groups.length ? <DuplicateGroups groups={groups} canMerge={can(user.role, "bank.merge")} /> : <Panel><EmptyState title="No duplicates found">Every active question in the bank is worded differently enough to stand alone.</EmptyState></Panel>}
    </Page>
  );
}
