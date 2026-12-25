import { Copy, Download, Upload } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BankFiltersBar } from "@/components/bank/filters";
import { BankTable } from "@/components/bank/table";
import { Page } from "@/components/shell/page";
import { Button, EmptyState, Notice, PageHeader, Panel } from "@/components/ui";
import { can } from "@/lib/permissions";
import { requireUser } from "@/server/auth/session";
import { bankOptions, BankQuery, listPairs, listSavedFilters } from "@/server/bank/service";
import { openBatches } from "@/server/bank/staging";
import { getDb, t } from "@/server/db";

export const metadata: Metadata = { title: "Q&A bank" };

export default async function BankPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const raw = Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const filters = BankQuery.parse(raw);
  const [result, options, saved, batches, size] = await Promise.all([listPairs(filters), bankOptions(), listSavedFilters(user.id), openBatches(), getDb().then((db) => db.$count(t.qaPairs))]);
  const { page: _page, sort: _sort, ...narrowing } = filters;
  const filtered = Object.values(narrowing).some(Boolean);

  return (
    <Page width="wide">
      <PageHeader title="Q&A bank" description="Past answers that new questions are matched against." actions={<>
        <Button asChild><a href="/api/bank/export"><Download aria-hidden />Export to Excel</a></Button>
        <Button asChild><Link href="/bank/duplicates"><Copy aria-hidden />Find duplicates</Link></Button>
        <Button asChild variant="primary"><Link href="/bank/upload"><Upload aria-hidden />Upload past responses</Link></Button>
      </>} />
      {batches.length > 0 && (
        <Notice className="mb-4" title={`${batches.length} ${batches.length === 1 ? "upload is" : "uploads are"} waiting for review`}>
          <ul className="mt-0.5 space-y-0.5">{batches.slice(0, 4).map((b) => <li key={b.batchId}><Link className="text-focus hover:underline" href={`/bank/staging/${b.batchId}`}>{b.titles[0]}{b.titles.length > 1 && ` and ${b.titles.length - 1} more`}</Link>{b.pairs > 0 && <span className="tabular text-ink-2">, {b.pairs} {b.pairs === 1 ? "pair" : "pairs"}</span>}</li>)}</ul>
        </Notice>
      )}
      {size === 0 ? (
        <Panel><EmptyState title="The bank is empty" action={<Button asChild variant="primary"><Link href="/bank/upload">Upload past responses</Link></Button>}>Upload completed RFPs or DDQs. Their questions and answers go to a review screen first, then into the bank.</EmptyState></Panel>
      ) : (
        <>
          <BankFiltersBar filters={raw} options={options} saved={saved} />
          {result.keywordOnly && <Notice tone="partial" className="mb-3">Meaning-based search is unavailable right now. These results match on keywords only.</Notice>}
          <BankTable key={JSON.stringify(raw)} result={result} options={options} query={raw} filtered={filtered} canApprove={can(user.role, "bank.approve")} />
        </>
      )}
    </Page>
  );
}
