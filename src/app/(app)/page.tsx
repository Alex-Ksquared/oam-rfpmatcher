import type { Metadata } from "next";
import Link from "next/link";
import { Page } from "@/components/shell/page";
import { Badge, Button, EmptyState, Notice, PageHeader, Panel, Progress, Table, Td, Th } from "@/components/ui";
import { formatDate, ageInDays } from "@/lib/verify";
import { requireUser } from "@/server/auth/session";
import { getDashboard, type DashboardRfp } from "@/server/dashboard";

export const metadata: Metadata = { title: "Dashboard" };

function due(date: string | null): { text: string; urgent: boolean } {
  if (!date) return { text: "No due date", urgent: false };
  const days = -ageInDays(date);
  if (days < 0) return { text: `${-days} ${days === -1 ? "day" : "days"} overdue`, urgent: true };
  return { text: days === 0 ? "Due today" : `In ${days} ${days === 1 ? "day" : "days"}`, urgent: days <= 7 };
}
const href = (r: DashboardRfp) => (r.status === "active" ? `/rfps/${r.id}` : `/rfps/${r.id}/review`);
const STAGE: Partial<Record<DashboardRfp["status"], string>> = { extracting: "Reading the document", extraction_failed: "Couldn't read the document", review: "Waiting for extraction review" };

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  await requireUser();
  const { rfps, bank, exports, stalenessDays } = await getDashboard();
  const { denied } = await searchParams;
  const health = [
    { label: "Pairs in the bank", value: bank.total, href: "/bank", note: `${bank.approved} approved` },
    { label: "Stale", value: bank.stale, href: "/bank?freshness=Stale", note: `Time-sensitive and older than ${stalenessDays} days` },
    { label: "Needs refresh", value: bank.refresh, href: "/bank?status=Needs+Refresh", note: "Marked for an owner to update" },
  ];
  return (
    <Page>
      <PageHeader title="Dashboard" actions={<><Button asChild><Link href="/bank/upload">Upload past responses</Link></Button><Button asChild variant="primary"><Link href="/rfps/new">New RFP</Link></Button></>} />
      {denied && <Notice tone="partial" className="mb-5">Your role doesn&apos;t include that page. An administrator can change it.</Notice>}

      <section aria-labelledby="active-heading">
        <h2 id="active-heading" className="mb-2 text-base font-semibold">Active RFPs</h2>
        <Panel className="overflow-x-auto">
          {rfps.length === 0 ? (
            <EmptyState title="No active RFPs" action={<Button asChild variant="primary"><Link href="/rfps/new">Start a new RFP</Link></Button>}>Upload a questionnaire to find the closest past answers for every question.</EmptyState>
          ) : (
            <Table>
              <thead><tr><Th>RFP</Th><Th>Strategy</Th><Th>Due</Th><Th className="w-64">Progress</Th><Th className="text-right">To verify</Th></tr></thead>
              <tbody>
                {rfps.map((r) => {
                  const d = due(r.dueDate);
                  return (
                    <tr key={r.id} className="last:[&>td]:border-b-0">
                      <Td><Link href={href(r)} className="font-medium hover:underline">{r.title}</Link><p className="text-xs text-ink-3">{r.prospect}</p></Td>
                      <Td className="text-ink-2">{r.strategy}</Td>
                      <Td className="whitespace-nowrap"><span className="tabular">{formatDate(r.dueDate)}</span><p className={d.urgent ? "text-xs font-medium text-danger" : "text-xs text-ink-3"}>{r.dueDate && d.text}</p></Td>
                      <Td>{STAGE[r.status] ? <span className="text-ink-2">{STAGE[r.status]}</span> : <><Progress value={r.total ? r.approved / r.total : 0} label={`${r.title}: ${r.approved} of ${r.total} approved`} className="mt-1.5" /><p className="tabular mt-1.5 text-xs text-ink-3">{r.approved} of {r.total} approved, {r.drafted} drafted</p></>}</Td>
                      <Td className="tabular text-right">{r.verify || "—"}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </Panel>
      </section>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_1.4fr]">
        <section aria-labelledby="health-heading">
          <h2 id="health-heading" className="mb-2 text-base font-semibold">Bank health</h2>
          <dl className="divide-y divide-line border-y border-line">
            {health.map((h) => (
              <div key={h.label} className="flex items-center justify-between gap-4 py-3">
                <dt><Link href={h.href} className="text-sm font-medium hover:underline">{h.label}</Link><p className="text-xs text-ink-3">{h.note}</p></dt>
                <dd className="tabular text-2xl font-semibold tracking-tight">{h.value.toLocaleString("en-US")}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section aria-labelledby="exports-heading">
          <h2 id="exports-heading" className="mb-2 text-base font-semibold">Recent exports</h2>
          {exports.length === 0 ? <p className="border-y border-line py-4 text-sm text-ink-2">Exported responses will be listed here.</p> : (
            <ul className="divide-y divide-line border-y border-line">
              {exports.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-4 py-2.5">
                  <div className="min-w-0"><Link href={`/rfps/${e.projectId}/export`} className="block truncate text-sm font-medium hover:underline" title={e.filename}>{e.filename}</Link><p className="text-xs text-ink-3">{formatDate(e.createdAt)}{e.by && ` by ${e.by}`}</p></div>
                  <Badge tone={e.mode === "client" ? "strong" : "neutral"}>{e.mode === "client" ? "Client-ready" : "Internal"}</Badge>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Page>
  );
}
