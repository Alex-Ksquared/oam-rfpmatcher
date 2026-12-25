import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Page } from "@/components/shell/page";
import { DueDate, ProjectStatusBadge, projectHref } from "@/components/rfps/project-status";
import { Badge, Button, EmptyState, PageHeader, Panel, Progress, Table, Td, Th } from "@/components/ui";
import { can } from "@/lib/permissions";
import { requireUser } from "@/server/auth/session";
import { listProjects } from "@/server/rfps/projects";

export const metadata: Metadata = { title: "RFPs" };

export default async function RfpsPage() {
  const user = await requireUser();
  const projects = await listProjects();
  const add = can(user.role, "rfp.create") && <Button asChild variant="primary"><Link href="/rfps/new"><Plus aria-hidden />New RFP</Link></Button>;
  return (
    <Page>
      <PageHeader title="RFPs" description="Open one to review matches and drafts, or start from a new document." actions={add} />
      <Panel className="overflow-x-auto">
        {projects.length ? (
          <Table>
            <thead><tr><Th>RFP</Th><Th>Strategy</Th><Th>Due</Th><Th className="w-56">Approved</Th><Th>Status</Th></tr></thead>
            <tbody>
              {projects.map((p) => (
                <tr key={p.id} className="hover:bg-canvas">
                  <Td className="max-w-md">
                    <Link href={projectHref(p)} className="font-medium text-ink underline-offset-2 hover:underline">{p.title}</Link>
                    <p className="text-ink-2">{[p.prospect, p.rfpId].filter(Boolean).join(", ") || "No prospect recorded"}</p>
                  </Td>
                  <Td>{p.strategyName}</Td>
                  <Td className="whitespace-nowrap"><DueDate date={p.dueDate} done={p.status === "submitted"} /></Td>
                  <Td>
                    {p.total ? (
                      <>
                        <div className="tabular mb-1.5 flex justify-between text-xs text-ink-2"><span>{p.approved} of {p.total}</span>{p.needsSme > 0 && <Badge tone="partial">{p.needsSme} need SME</Badge>}</div>
                        <Progress value={p.approved / p.total} label={`${p.approved} of ${p.total} approved`} />
                      </>
                    ) : <span className="text-ink-3">—</span>}
                  </Td>
                  <Td><ProjectStatusBadge status={p.status} /></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : <EmptyState title="No RFPs yet" action={add}>Upload a Word or PDF questionnaire, or paste its text. The app finds the closest past answers for every question.</EmptyState>}
      </Panel>
    </Page>
  );
}
