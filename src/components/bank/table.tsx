"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ComplianceBadge, FreshnessBadge, QuestionNumber, VerifyText } from "@/components/domain";
import { Button, Checkbox, EmptyState, Panel, Select, Table, Td, Th } from "@/components/ui";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { CATEGORIES } from "@/lib/types";
import { formatDate } from "@/lib/verify";
import type { BankOptions, listPairs } from "@/server/bank/service";
import { toQuery } from "./filters";

type Props = { result: Awaited<ReturnType<typeof listPairs>>; options: BankOptions; query: Record<string, string | undefined>; filtered: boolean; canApprove: boolean };

export function BankTable({ result, options, query, filtered, canApprove }: Props) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const all = result.rows.length > 0 && result.rows.every((r) => selected.has(r.id));
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });

  async function apply(set: Record<string, unknown>, done: string) {
    setBusy(true);
    try {
      const { updated } = await api<{ updated: number }>("/api/bank/bulk", { body: { ids: [...selected], set } });
      toast.success(updated ? `${updated} ${updated === 1 ? "pair" : "pairs"} ${done}` : "Those pairs already had that value");
      setSelected(new Set()); router.refresh();
    } catch (error) { toast.error((error as Error).message); } finally { setBusy(false); }
  }
  const page = (n: number) => `/bank?${toQuery({ ...query, page: n > 1 ? String(n) : undefined })}`;
  const first = (result.page - 1) * 25 + 1;

  return (
    <Panel>
      <div className="flex min-h-13 flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2 text-sm">
        {selected.size ? (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Actions for selected pairs">
            <span className="tabular mr-1 font-medium">{selected.size} selected</span>
            <Select aria-label="Change strategy" className="w-44" value="" disabled={busy} onChange={(e) => apply({ strategyId: e.target.value }, "moved to the new strategy")}><option value="">Change strategy</option>{options.strategies.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
            <Select aria-label="Change category" className="w-44" value="" disabled={busy} onChange={(e) => apply({ category: e.target.value }, "moved to the new category")}><option value="">Change category</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select>
            <Select aria-label="Assign owner" className="w-40" value="" disabled={busy} onChange={(e) => apply({ ownerId: e.target.value }, "assigned")}><option value="">Assign owner</option>{options.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
            {canApprove && <Button disabled={busy} onClick={() => apply({ complianceStatus: "Approved" }, "approved")}>Approve</Button>}
            <Button disabled={busy} onClick={() => apply({ complianceStatus: "Needs Refresh" }, "marked Needs Refresh")}>Mark Needs Refresh</Button>
            <Button disabled={busy} onClick={() => apply({ complianceStatus: "Archived" }, "archived")}>Archive</Button>
            <Button variant="ghost" onClick={() => setSelected(new Set())}>Clear selection</Button>
          </div>
        ) : <p className="tabular text-ink-2">{result.total.toLocaleString("en-US")} {result.total === 1 ? "pair" : "pairs"}{filtered && " match"}{query.q && ", closest first"}</p>}
        {!query.q && !selected.size && (
          <label className="flex items-center gap-2 text-ink-2">Sort by
            <Select className="w-44" value={query.sort ?? "recent"} onChange={(e) => router.push(`/bank?${toQuery({ ...query, page: undefined, sort: e.target.value === "recent" ? undefined : e.target.value })}`, { scroll: false })}>
              <option value="recent">Last changed</option><option value="oldest">Least recently changed</option><option value="vintage">Newest vintage</option><option value="question">Question, A to Z</option>
            </Select>
          </label>
        )}
      </div>
      {result.rows.length ? (
        <div className="overflow-x-auto">
          <Table className="min-w-[1120px]">
            <thead><tr>
              <Th className="w-9"><Checkbox aria-label="Select all pairs on this page" checked={all} onChange={() => setSelected(all ? new Set() : new Set(result.rows.map((r) => r.id)))} /></Th>
              <Th className="w-[25%]">Question</Th><Th className="w-[25%]">Answer</Th><Th>Source</Th><Th>Strategy and category</Th><Th>Vintage</Th><Th>Owner</Th><Th>Status</Th><Th className="text-right">Version</Th>
            </tr></thead>
            <tbody>{result.rows.map((r) => (
              <tr key={r.id} className={cn("hover:bg-canvas/70", selected.has(r.id) && "bg-navy-soft/50")}>
                <Td><Checkbox aria-label={`Select ${r.questionText.slice(0, 80)}`} checked={selected.has(r.id)} onChange={() => toggle(r.id)} /></Td>
                <Td><Link href={`/bank/${r.id}`} className="line-clamp-3 font-medium hover:text-focus hover:underline"><QuestionNumber className="mr-1.5 font-normal">{r.questionNumber}</QuestionNumber>{r.questionText}</Link></Td>
                <Td className="text-ink-2"><span className="line-clamp-3"><VerifyText text={r.answerPreview} /></span></Td>
                <Td className="text-xs text-ink-2"><span className="line-clamp-3 min-w-28">{r.sourceTitle ?? "Added by hand"}</span></Td>
                <Td className="text-xs"><span className="block">{r.strategy}</span><span className="block text-ink-3">{r.category}</span></Td>
                <Td><span className="tabular block whitespace-nowrap pb-1 text-xs">{formatDate(r.asOfDate)}</span><FreshnessBadge freshness={r.freshness} asOfDate={r.asOfDate} reasons={r.stalenessReasons} /></Td>
                <Td className="text-xs text-ink-2">{r.ownerName ?? "No owner"}</Td>
                <Td><ComplianceBadge status={r.complianceStatus} /></Td>
                <Td className="tabular text-right text-xs text-ink-2">{r.version}</Td>
              </tr>))}</tbody>
          </Table>
        </div>
      ) : <EmptyState title="No pairs match">Try fewer filters or different words. Archived pairs appear only when you choose the Archived status.</EmptyState>}
      {result.pages > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-between px-3 py-2 text-sm text-ink-2">
          <span className="tabular">{first} to {first + result.rows.length - 1} of {result.total.toLocaleString("en-US")}</span>
          <span className="flex items-center gap-1">
            {result.page > 1 ? <Button asChild variant="ghost" size="sm"><Link href={page(result.page - 1)}><ChevronLeft aria-hidden />Previous</Link></Button> : <Button variant="ghost" size="sm" disabled><ChevronLeft aria-hidden />Previous</Button>}
            <span className="tabular px-2">Page {result.page} of {result.pages}</span>
            {result.page < result.pages ? <Button asChild variant="ghost" size="sm"><Link href={page(result.page + 1)}>Next<ChevronRight aria-hidden /></Link></Button> : <Button variant="ghost" size="sm" disabled>Next<ChevronRight aria-hidden /></Button>}
          </span>
        </nav>
      )}
    </Panel>
  );
}
