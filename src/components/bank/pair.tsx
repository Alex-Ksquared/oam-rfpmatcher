"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ComplianceBadge, FreshnessBadge, QuestionNumber } from "@/components/domain";
import { AnswerEditor } from "@/components/editor/answer-editor";
import { Badge, Button, Dialog, Field, Input, Notice, PageHeader, Panel, Select, Textarea } from "@/components/ui";
import { api } from "@/lib/api-client";
import { blocksToText } from "@/lib/blocks";
import { CATEGORIES, COMPLIANCE_STATUSES, DOCUMENT_TYPE_LABELS, type Block, type ComplianceStatus } from "@/lib/types";
import { freshnessReason } from "@/lib/staleness";
import { formatDate } from "@/lib/verify";
import type { BankOptions, PairDetail, PairVersion } from "@/server/bank/service";
import { TextDiff } from "./text-diff";

export function PairEditor({ pair, versions, options, canApprove }: { pair: PairDetail; versions: PairVersion[]; options: BankOptions; canApprove: boolean }) {
  const router = useRouter();
  const start = { questionNumber: pair.questionNumber, questionText: pair.questionText, section: pair.sectionPath.join(" > "), strategyId: pair.strategyId ?? "", customStrategy: pair.customStrategy ?? "", category: pair.category, asOfDate: pair.asOfDate ?? "", ownerId: pair.ownerId ?? "", complianceStatus: pair.complianceStatus as ComplianceStatus };
  const [form, setForm] = useState(start);
  const [answer, setAnswer] = useState<Block[] | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState<PairVersion | null>(null);
  const dirty = !!answer || JSON.stringify(form) !== JSON.stringify(start);
  const set = (values: Partial<typeof form>) => setForm((f) => ({ ...f, ...values }));
  const custom = options.strategies.find((s) => s.id === form.strategyId)?.name === "Custom";
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  async function save() {
    setBusy(true);
    try {
      // Only changed fields are sent, so history records what the edit was about.
      const changes: Record<string, unknown> = {};
      for (const key of ["questionNumber", "questionText", "category", "complianceStatus"] as const) if (form[key] !== start[key]) changes[key] = form[key];
      for (const key of ["strategyId", "asOfDate", "ownerId", "customStrategy"] as const) if (form[key] !== start[key]) changes[key] = form[key] || null;
      if (!custom && start.customStrategy && form.strategyId !== start.strategyId) changes.customStrategy = null;
      if (form.section !== start.section) changes.sectionPath = form.section.split(">").map((s) => s.trim()).filter(Boolean);
      if (answer) changes.answerBlocks = answer;
      const { version } = await api<{ version: number }>(`/api/bank/${pair.id}`, { method: "PATCH", body: { expectedVersion: pair.version, ...(note.trim() && { changeNote: note.trim() }), ...changes } });
      toast.success(`Saved as version ${version}`);
      router.refresh();
    } catch (error) { toast.error((error as Error).message); } finally { setBusy(false); }
  }
  async function restore(version: number) {
    setBusy(true);
    try { await api(`/api/bank/${pair.id}/restore`, { body: { version } }); toast.success(`Version ${version} restored`); setViewing(null); router.refresh(); } catch (error) { toast.error((error as Error).message); } finally { setBusy(false); }
  }
  const downgrade = pair.complianceStatus === "Approved" && !canApprove && form.complianceStatus === "Approved" && (!!answer || form.questionText !== start.questionText || form.asOfDate !== start.asOfDate || form.section !== start.section);

  return (
    <>
      <PageHeader back={<Link href="/bank" className="hover:underline">Q&amp;A bank</Link>} title={<span className="line-clamp-2 max-w-[60ch] text-xl"><QuestionNumber className="mr-2">{pair.questionNumber}</QuestionNumber>{pair.questionText}</span>}
        actions={<><ComplianceBadge status={pair.complianceStatus} /><FreshnessBadge freshness={pair.freshness} asOfDate={pair.asOfDate} reasons={pair.stalenessReasons} /><Badge className="tabular">Version {pair.version}</Badge></>} />
      {pair.canonicalPairId && <Notice className="mb-4">This pair was merged and is not used for matching. <Link className="text-focus underline" href={`/bank/${pair.canonicalPairId}`}>Open the answer that replaced it</Link></Notice>}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="space-y-4">
          <Field label="Question"><Textarea rows={Math.min(8, Math.max(2, Math.ceil(form.questionText.length / 95)))} value={form.questionText} onChange={(e) => set({ questionText: e.target.value })} /></Field>
          <div>
            <p className="mb-1 text-sm font-medium">Answer</p>
            <div className="rounded-md border border-line-strong bg-surface"><AnswerEditor blocks={pair.answerBlocks} onChange={setAnswer} ariaLabel="Answer" /></div>
            {pair.stalenessReasons.length > 0 && <p className="mt-1.5 text-sm text-ink-2">{freshnessReason(pair.asOfDate, pair.stalenessReasons, pair.freshness)}. {pair.freshness === "Stale" && "Drafts will mark these figures [VERIFY]."}</p>}
          </div>
          <div className="sticky bottom-0 flex flex-wrap items-end justify-end gap-2 border-t border-line bg-canvas py-3">
            {dirty && <Input aria-label="What changed" placeholder="What changed (optional)" className="max-w-sm flex-1" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />}
            <Button variant="primary" disabled={!dirty} busy={busy} onClick={save}>Save changes</Button>
          </div>
          {downgrade && <Notice tone="partial">Saving returns this pair to Needs Refresh until a reviewer approves the new wording.</Notice>}
        </div>
        <aside className="space-y-7">
          <section className="space-y-3">
            <Field label="Status"><Select value={form.complianceStatus} onChange={(e) => set({ complianceStatus: e.target.value as ComplianceStatus })}>{COMPLIANCE_STATUSES.map((s) => <option key={s} disabled={s === "Approved" && !canApprove && pair.complianceStatus !== "Approved"}>{s}</option>)}</Select></Field>
            <Field label="Figures as of"><Input type="date" value={form.asOfDate} onChange={(e) => set({ asOfDate: e.target.value })} /></Field>
            <Field label="Strategy"><Select value={form.strategyId} onChange={(e) => set({ strategyId: e.target.value })}><option value="">Not set</option>{options.strategies.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
            {custom && <Field label="Custom strategy name"><Input value={form.customStrategy} onChange={(e) => set({ customStrategy: e.target.value })} /></Field>}
            <Field label="Category"><Select value={form.category} onChange={(e) => set({ category: e.target.value })}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
            <Field label="Owner"><Select value={form.ownerId} onChange={(e) => set({ ownerId: e.target.value })}><option value="">No owner</option>{options.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
            <div className="grid grid-cols-[5.5rem_1fr] gap-3">
              <Field label="Number"><Input className="font-mono" value={form.questionNumber} onChange={(e) => set({ questionNumber: e.target.value })} /></Field>
              <Field label="Section"><Input value={form.section} onChange={(e) => set({ section: e.target.value })} /></Field>
            </div>
          </section>
          <section>
            <h2 className="mb-1.5 text-sm font-semibold">Source</h2>
            {pair.source?.id ? <div className="text-sm">
              <p>{pair.source.title}</p>
              <p className="text-ink-2">{[pair.source.prospect, DOCUMENT_TYPE_LABELS[pair.source.docType!], pair.sourcePage && `page ${pair.sourcePage}`].filter(Boolean).join(", ")}</p>
              <p className="mt-1 flex gap-3"><a className="text-focus hover:underline" href={`/api/documents/${pair.source.id}/file`}>Download original</a><Link className="text-focus hover:underline" href={`/bank?source=${pair.source.id}`}>All pairs from it</Link></p>
              {pair.source.isSample && <p className="mt-1.5"><Badge>Sample data</Badge></p>}
            </div> : <p className="text-sm text-ink-2">Added by hand</p>}
            {pair.merged.length > 0 && <div className="mt-3 text-sm"><p className="text-ink-2">Also replaces</p><ul className="mt-0.5 space-y-1">{pair.merged.map((m) => <li key={m.id}><Link className="text-focus hover:underline" href={`/bank/${m.id}`}>{m.sourceTitle ?? m.questionText}</Link> <span className="text-ink-3">{formatDate(m.asOfDate)}</span></li>)}</ul></div>}
          </section>
          <section>
            <h2 className="mb-1.5 text-sm font-semibold">Version history</h2>
            <ol className="space-y-2.5 border-l border-line pl-3 text-sm">{versions.map((v) => (
              <li key={v.version}>
                <button className="block text-left hover:text-focus" onClick={() => setViewing(v)}><span className="tabular font-medium">Version {v.version}</span>{v.version === pair.version && <span className="text-ink-3"> (current)</span>}</button>
                <p className="text-ink-2">{v.changeNote ?? "Edited"}</p>
                <p className="text-xs text-ink-3">{v.editor ?? "System"}, {formatDate(v.editedAt)}</p>
              </li>))}</ol>
          </section>
        </aside>
      </div>
      {viewing && (
        <Dialog wide open onOpenChange={(o) => !o && setViewing(null)} title={`Version ${viewing.version}`} description={viewing.version === pair.version ? "This is the current version." : "Struck-through text was in this version. Underlined text was added since."}
          footer={<><Button onClick={() => setViewing(null)}>Close</Button>{viewing.version !== pair.version && <Button variant="primary" busy={busy} disabled={dirty} title={dirty ? "Save or discard your edits first" : undefined} onClick={() => restore(viewing.version)}>Restore this version</Button>}</>}>
          <Panel className="divide-y divide-line text-sm">
            {([["Question", viewing.snapshot.questionText, pair.questionText], ["Answer", blocksToText(viewing.snapshot.answerBlocks), blocksToText(pair.answerBlocks)], ["Details", describe(viewing.snapshot, options), describe(pair, options)]] as const).map(([label, before, after]) => (
              <div key={label} className="grid grid-cols-[6rem_1fr] gap-3 px-4 py-3"><p className="font-medium">{label}</p>{viewing.version === pair.version ? <p className="whitespace-pre-wrap">{before}</p> : <TextDiff before={before} after={after} />}</div>
            ))}
          </Panel>
        </Dialog>
      )}
    </>
  );
}
function describe(s: { strategyId: string | null; customStrategy: string | null; category: string; asOfDate: string | null; ownerId: string | null; complianceStatus: string }, options: BankOptions): string {
  return [`Strategy: ${s.customStrategy || options.strategies.find((x) => x.id === s.strategyId)?.name || "Not set"}`, `Category: ${s.category}`, `As of: ${formatDate(s.asOfDate)}`, `Owner: ${options.people.find((x) => x.id === s.ownerId)?.name ?? "No owner"}`, `Status: ${s.complianceStatus}`].join("\n");
}
