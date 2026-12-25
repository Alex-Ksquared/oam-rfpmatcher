"use client";
import { ArrowDownToLine, Download, Merge, RotateCcw, Scissors, SquareSplitVertical, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { QuestionNumber } from "@/components/domain";
import { AnswerEditor } from "@/components/editor/answer-editor";
import { SourceViewer } from "@/components/ingest/source-viewer";
import { Badge, Button, Checkbox, Dialog, EmptyState, Field, Input, Notice, Select, Textarea } from "@/components/ui";
import { api } from "@/lib/api-client";
import { isEmpty } from "@/lib/blocks";
import { cn } from "@/lib/cn";
import { CATEGORIES, DOCUMENT_TYPE_LABELS, DOCUMENT_TYPES, type Block } from "@/lib/types";
import { formatDate } from "@/lib/verify";
import type { BankOptions } from "@/server/bank/service";
import type { Batch, StagingRow } from "@/server/bank/staging";

/** Saves unsaved edits. Resolves false when saving failed, so the caller can stop before losing them. */
type Flush = { flush: () => Promise<boolean> };
type Pick = "start" | "end" | "split" | null;
const LOW = 0.6;
const PROMPTS: Record<Exclude<Pick, null>, string> = { start: "Click the paragraph where the answer starts.", end: "Click the last paragraph of the answer.", split: "Click the paragraph that starts the next question." };

export function StagingReview({ batchId, initial, options, canApprove }: { batchId: string; initial: Batch; options: BankOptions; canApprove: boolean }) {
  const router = useRouter();
  const [batch, setBatch] = useState(initial);
  const [documentId, setDocumentId] = useState((batch.documents.find((d) => d.parseStatus === "parsed") ?? batch.documents.find((d) => d.parseStatus !== "committed") ?? batch.documents[0]!).id);
  const [lowFirst, setLowFirst] = useState(true);
  const [showDropped, setShowDropped] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pick, setPick] = useState<Pick>(null);
  const [busy, setBusy] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [approve, setApprove] = useState(false);
  const [showDetails, setShowDetails] = useState(false);

  const form = useRef<Flush>(null);
  /** Runs an action that leaves or replaces the open pair, after saving its edits. */
  const after = async (action: () => unknown) => { if (await (form.current?.flush() ?? true)) await action(); };

  const doc = batch.documents.find((d) => d.id === documentId)!;
  const pairs = useMemo(() => {
    const own = batch.pairs.filter((p) => p.sourceDocumentId === documentId && p.reviewState !== "committed" && (showDropped || p.reviewState !== "dropped"));
    return lowFirst ? [...own].sort((a, b) => Number(b.confidence < LOW) - Number(a.confidence < LOW) || a.orderIndex - b.orderIndex) : own;
  }, [batch, documentId, lowFirst, showDropped]);
  const selected = pairs.find((p) => p.id === selectedId) ?? pairs[0] ?? null;
  const live = batch.pairs.filter((p) => p.reviewState === "pending" || p.reviewState === "accepted");
  const unanswered = live.filter((p) => isEmpty(p.answerBlocks)).length;
  const ready = live.length - unanswered;
  const dropped = batch.pairs.filter((p) => p.sourceDocumentId === documentId && p.reviewState === "dropped").length;
  const low = live.filter((p) => p.confidence < LOW && p.reviewState === "pending").length;

  // Pick up documents that are still being read.
  const reading = batch.documents.some((d) => d.parseStatus === "parsing");
  useEffect(() => {
    if (!reading) return;
    const timer = setInterval(() => void api<Batch>(`/api/staging/${batchId}`).then(setBatch).catch(() => {}), 2500);
    return () => clearInterval(timer);
  }, [reading, batchId]);

  async function send(body: Record<string, unknown>, message?: string): Promise<boolean> {
    setBusy(true);
    try {
      await api(`/api/staging/${batchId}`, { method: "PATCH", body });
      setBatch(await api<Batch>(`/api/staging/${batchId}`));
      if (message) toast.success(message);
      return true;
    } catch (error) { toast.error((error as Error).message); return false; } finally { setBusy(false); }
  }
  async function onPick(index: number) {
    if (!selected || !pick) return;
    const range = selected.metadata.sourceRange!;
    const body = pick === "split" ? { op: "split", at: index } : { op: "range", from: pick === "start" ? index : Math.min(range[0] + 1, index), to: pick === "end" ? index : Math.max(range[1], index) };
    if (await send({ ...body, pairId: selected.id }, pick === "split" ? "Pair split" : "Answer updated")) setPick(null);
  }
  function startCommit() {
    const undated = batch.documents.find((d) => !d.asOfDate && live.some((p) => p.sourceDocumentId === d.id && !p.metadata.asOfDate && !isEmpty(p.answerBlocks)));
    if (!undated) return setCommitting(true);
    setDocumentId(undated.id); setSelectedId(null); setPick(null); setShowDetails(true);
    toast.info(`Enter the as-of date for “${undated.title}” first`);
  }
  async function commit() {
    setBusy(true);
    try {
      const { committed, left } = await api<{ committed: number; left: number }>(`/api/staging/${batchId}/commit`, { body: { approve } });
      toast.success(`${committed} ${committed === 1 ? "pair" : "pairs"} added to the bank`);
      setCommitting(false);
      if (left) { setBatch(await api<Batch>(`/api/staging/${batchId}`)); setLowFirst(true); toast.info(`${left} ${left === 1 ? "pair has" : "pairs have"} no answer and stayed here`); } else { router.push("/bank"); router.refresh(); }
    } catch (error) { toast.error((error as Error).message); } finally { setBusy(false); }
  }
  const movable = !!selected?.metadata.sourceRange && doc.blocks?.[selected.metadata.sourceRange[0]]?.kind !== "table";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-5 py-3">
        <div className="min-w-0">
          <div className="text-xs text-ink-3"><Link href="/bank" className="hover:underline">Q&amp;A bank</Link></div>
          <h1 className="text-lg font-semibold">Review before adding to the bank</h1>
          <p className="tabular text-sm text-ink-2">{ready} {ready === 1 ? "pair" : "pairs"} to add{low > 0 && `, ${low} to check closely`}{unanswered > 0 && `, ${unanswered} without an answer`}</p>
        </div>
        <Button variant="primary" disabled={!ready || reading} onClick={() => after(startCommit)}><ArrowDownToLine aria-hidden />Commit to bank</Button>
      </header>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-surface px-5 py-2 text-sm">
        {batch.documents.length > 1
          ? <Select aria-label="Document" className="w-auto max-w-md" value={documentId} onChange={(e) => { const id = e.target.value; void after(() => { setDocumentId(id); setSelectedId(null); setPick(null); }); }}>{batch.documents.map((d) => <option key={d.id} value={d.id}>{d.title}{d.parseStatus === "committed" ? " (added)" : d.parseStatus === "failed" ? " (could not be read)" : ""}</option>)}</Select>
          : <span className="max-w-xl truncate font-medium">{doc.title}</span>}
        <span className="text-ink-2">{[doc.prospect, options.strategies.find((s) => s.id === doc.strategyId)?.name ?? doc.customStrategy, doc.asOfDate && `as of ${formatDate(doc.asOfDate)}`].filter(Boolean).join(", ")}</span>
        {!doc.asOfDate && doc.parseStatus === "parsed" && <Badge tone="partial">As-of date missing</Badge>}
        <Button size="sm" onClick={() => setShowDetails(true)} disabled={doc.parseStatus === "committed"}>Edit details</Button>
        <a className="inline-flex items-center gap-1 text-focus hover:underline" href={`/api/documents/${doc.id}/file`}><Download className="size-3.5" aria-hidden />Original file</a>
      </div>
      {doc.parseStatus === "failed" ? (
        <div className="p-6"><Notice tone="danger" title="This document could not be read">{doc.parseError}</Notice></div>
      ) : doc.parseStatus === "parsing" || doc.parseStatus === "uploaded" ? <EmptyState title="Reading this document">Pairs appear here as soon as it is done.</EmptyState> : (
        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[17rem_minmax(0,1.15fr)_minmax(0,1fr)]">
          <section aria-label="Extracted pairs" className="flex min-h-0 flex-col border-r border-line bg-surface">
            <div className="space-y-1.5 border-b border-line px-3 py-2.5 text-sm">
              <label className="flex items-center gap-2"><Checkbox checked={lowFirst} onChange={(e) => setLowFirst(e.target.checked)} />Low confidence first</label>
              {dropped > 0 && <label className="flex items-center gap-2"><Checkbox checked={showDropped} onChange={(e) => setShowDropped(e.target.checked)} />Show {dropped} dropped</label>}
            </div>
            <ul className="min-h-0 flex-1 overflow-y-auto">
              {pairs.map((p) => (
                <li key={p.id}><button onClick={() => after(() => { setSelectedId(p.id); setPick(null); })} aria-current={p.id === selected?.id || undefined} className={cn("block w-full border-b border-line px-3 py-2 text-left text-sm hover:bg-canvas", p.id === selected?.id && "bg-navy-soft hover:bg-navy-soft", p.reviewState === "dropped" && "opacity-60")}>
                  <span className={cn("line-clamp-2", p.reviewState === "dropped" && "line-through")}><QuestionNumber className="mr-1.5">{p.questionNumber}</QuestionNumber>{p.questionText}</span>
                  <span className="mt-1 flex flex-wrap gap-1">
                    {p.confidence < LOW && p.reviewState === "pending" && <Badge tone="partial">Check</Badge>}
                    {isEmpty(p.answerBlocks) && <Badge tone="danger">No answer</Badge>}
                    {p.reviewState === "accepted" && <Badge tone="strong">Reviewed</Badge>}
                  </span>
                </button></li>
              ))}
            </ul>
          </section>
          <section aria-label="Selected pair" className="min-h-0 overflow-y-auto border-r border-line">
            {selected ? (
              <PairForm ref={form} key={`${selected.id}:${JSON.stringify(selected.metadata.sourceRange)}:${selected.answerBlocks.length}`} pair={selected} options={options} busy={busy}
                onSave={(values) => send({ op: "edit", pairId: selected.id, values }, "Saved")}
                onReviewed={async () => { const i = pairs.findIndex((p) => p.id === selected.id); const next = pairs[i + 1]?.id ?? null; if (await send({ op: "state", pairIds: [selected.id], state: "accepted" })) setSelectedId(next ?? selected.id); }}
                tools={<>
                  <Button size="sm" disabled={!movable || busy} onClick={() => after(() => setPick("start"))} aria-pressed={pick === "start"}><SquareSplitVertical aria-hidden />Set answer start</Button>
                  <Button size="sm" disabled={!movable || busy} onClick={() => after(() => setPick("end"))} aria-pressed={pick === "end"}><SquareSplitVertical aria-hidden />Set answer end</Button>
                  <Button size="sm" disabled={!movable || busy} onClick={() => after(() => setPick("split"))} aria-pressed={pick === "split"}><Scissors aria-hidden />Split</Button>
                  <Button size="sm" disabled={busy || selected.reviewState === "dropped"} onClick={() => after(() => send({ op: "merge", pairId: selected.id }, "Merged with the next pair"))}><Merge aria-hidden />Merge with next</Button>
                  {selected.reviewState === "dropped"
                    ? <Button size="sm" disabled={busy} onClick={() => send({ op: "state", pairIds: [selected.id], state: "pending" }, "Pair restored")}><RotateCcw aria-hidden />Restore</Button>
                    : <Button size="sm" disabled={busy} onClick={() => send({ op: "state", pairIds: [selected.id], state: "dropped" }, "Pair dropped")}><Trash2 aria-hidden />Drop</Button>}
                </>} />
            ) : <EmptyState title={doc.parseStatus === "committed" ? "Everything here is in the bank" : "No pairs left in this document"} action={<Button asChild><Link href="/bank">Open the bank</Link></Button>} />}
          </section>
          <section aria-label="Source" className="flex min-h-0 flex-col max-lg:h-[60dvh]">
            {pick ? <div className="flex items-center justify-between gap-3 bg-navy px-4 py-2 text-sm text-white" role="status">{PROMPTS[pick]}<button className="underline" onClick={() => setPick(null)}>Cancel</button></div>
              : doc.warnings.length > 0 && <details className="border-b border-line bg-partial-soft/60 px-4 py-2 text-sm"><summary className="cursor-pointer font-medium">{doc.warnings.length} {doc.warnings.length === 1 ? "note" : "notes"} about reading this document</summary><ul className="mt-1.5 list-disc space-y-1 pl-5">{doc.warnings.map((w) => <li key={w}>{w}</li>)}</ul></details>}
            <SourceViewer className="min-h-0 flex-1" blocks={doc.blocks ?? []} highlight={selected?.metadata.sourceRange} onPick={pick ? onPick : undefined} />
          </section>
        </div>
      )}
      <Dialog open={committing} onOpenChange={setCommitting} title={`Add ${ready} ${ready === 1 ? "pair" : "pairs"} to the bank?`} footer={<><Button onClick={() => setCommitting(false)}>Cancel</Button><Button variant="primary" busy={busy} onClick={commit}>Commit to bank</Button></>}>
        <div className="space-y-3 text-sm">
          {low > 0 && <Notice tone="partial">{low} low-confidence {low === 1 ? "pair has" : "pairs have"} not been marked reviewed.</Notice>}
          {unanswered > 0 && <p>{unanswered} {unanswered === 1 ? "pair has" : "pairs have"} no answer and will stay in review.</p>}
          {canApprove ? <label className="flex items-start gap-2"><Checkbox className="mt-0.5" checked={approve} onChange={(e) => setApprove(e.target.checked)} /><span>Add them as Approved. Otherwise they are added as Needs Refresh.</span></label> : <p>They are added as Needs Refresh until a reviewer approves them.</p>}
        </div>
      </Dialog>
      {showDetails && <DetailsDialog doc={doc} options={options} busy={busy} onClose={() => setShowDetails(false)} onSave={async (values) => { if (await send({ op: "document", documentId: doc.id, values }, "Details saved")) setShowDetails(false); }} />}
    </div>
  );
}

function PairForm({ ref, pair, options, busy, tools, onSave, onReviewed }: { ref: React.Ref<Flush>; pair: StagingRow; options: BankOptions; busy: boolean; tools: React.ReactNode; onSave: (values: Record<string, unknown>) => Promise<boolean>; onReviewed: () => Promise<void> }) {
  const [form, setForm] = useState({ questionNumber: pair.questionNumber, questionText: pair.questionText, section: pair.sectionPath.join(" > "), category: pair.metadata.category ?? "Other", strategyId: pair.metadata.strategyId ?? "", asOfDate: pair.metadata.asOfDate ?? "", ownerId: pair.metadata.ownerId ?? "" });
  const [answer, setAnswer] = useState<Block[] | null>(null);
  const [dirty, setDirty] = useState(false);
  const set = (values: Partial<typeof form>) => { setForm((f) => ({ ...f, ...values })); setDirty(true); };
  const save = async () => {
    const { section, strategyId, asOfDate, ownerId, ...rest } = form;
    const ok = await onSave({ ...rest, sectionPath: section.split(">").map((s) => s.trim()).filter(Boolean), strategyId: strategyId || null, asOfDate: asOfDate || null, ownerId: ownerId || null, ...(answer && { answerBlocks: answer }) });
    if (ok) setDirty(false);
    return ok;
  };
  useImperativeHandle(ref, () => ({ flush: async () => !dirty || save() }));
  const flags = pair.metadata.flags ?? [];
  return (
    <div className="space-y-4 p-5">
      <div className="flex flex-wrap gap-1.5">{tools}</div>
      {flags.length > 0 && pair.reviewState === "pending" && <Notice tone="partial">{flags.join(". ")}.</Notice>}
      <div className="grid grid-cols-[6rem_1fr] gap-3">
        <Field label="Number"><Input className="font-mono" value={form.questionNumber} onChange={(e) => set({ questionNumber: e.target.value })} /></Field>
        <Field label="Section"><Input value={form.section} onChange={(e) => set({ section: e.target.value })} /></Field>
      </div>
      <Field label="Question"><Textarea rows={Math.min(8, Math.max(2, Math.ceil(form.questionText.length / 62)))} value={form.questionText} onChange={(e) => set({ questionText: e.target.value })} /></Field>
      <div>
        <p className="mb-1 text-sm font-medium">Answer</p>
        <div className="rounded-md border border-line-strong bg-surface"><AnswerEditor blocks={pair.answerBlocks} onChange={(b) => { setAnswer(b); setDirty(true); }} ariaLabel="Answer" /></div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Category"><Select value={form.category} onChange={(e) => set({ category: e.target.value })}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
        <Field label="Owner"><Select value={form.ownerId} onChange={(e) => set({ ownerId: e.target.value })}><option value="">Me</option>{options.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
        <Field label="Strategy"><Select value={form.strategyId} onChange={(e) => set({ strategyId: e.target.value })}><option value="">Same as document</option>{options.strategies.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
        <Field label="Figures as of" hint="Blank uses the document's date"><Input type="date" value={form.asOfDate} onChange={(e) => set({ asOfDate: e.target.value })} /></Field>
      </div>
      <div className="sticky bottom-0 -mx-5 -mb-5 flex justify-end gap-2 border-t border-line bg-canvas px-5 py-3">
        <Button disabled={!dirty} busy={busy && dirty} onClick={save}>Save changes</Button>
        <Button variant="primary" disabled={busy || pair.reviewState === "dropped"} onClick={async () => { if (!dirty || (await save())) await onReviewed(); }}>Mark reviewed, next</Button>
      </div>
    </div>
  );
}

function DetailsDialog({ doc, options, busy, onClose, onSave }: { doc: Batch["documents"][number]; options: BankOptions; busy: boolean; onClose: () => void; onSave: (values: Record<string, unknown>) => void }) {
  const [v, setV] = useState({ title: doc.title, prospect: doc.prospect ?? "", consultant: doc.consultant ?? "", strategyId: doc.strategyId ?? "", customStrategy: doc.customStrategy ?? "", asOfDate: doc.asOfDate ?? "", docType: doc.docType });
  const custom = options.strategies.find((s) => s.id === v.strategyId)?.name === "Custom";
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Document details" description="These apply to every pair in this document unless a pair says otherwise."
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={busy} onClick={() => onSave({ ...v, prospect: v.prospect || null, consultant: v.consultant || null, strategyId: v.strategyId || null, customStrategy: custom ? v.customStrategy || null : null, asOfDate: v.asOfDate || null })}>Save details</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Title" className="sm:col-span-2"><Input value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} /></Field>
        <Field label="Prospect or client"><Input value={v.prospect} onChange={(e) => setV({ ...v, prospect: e.target.value })} /></Field>
        <Field label="Consultant"><Input value={v.consultant} onChange={(e) => setV({ ...v, consultant: e.target.value })} /></Field>
        <Field label="Strategy"><Select value={v.strategyId} onChange={(e) => setV({ ...v, strategyId: e.target.value })}><option value="">Not set</option>{options.strategies.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
        {custom && <Field label="Custom strategy name"><Input value={v.customStrategy} onChange={(e) => setV({ ...v, customStrategy: e.target.value })} /></Field>}
        <Field label="Figures as of" hint="Usually the submission date"><Input type="date" value={v.asOfDate} onChange={(e) => setV({ ...v, asOfDate: e.target.value })} /></Field>
        <Field label="Type"><Select value={v.docType} onChange={(e) => setV({ ...v, docType: e.target.value as typeof v.docType })}>{DOCUMENT_TYPES.map((d) => <option key={d} value={d}>{DOCUMENT_TYPE_LABELS[d]}</option>)}</Select></Field>
      </div>
    </Dialog>
  );
}
