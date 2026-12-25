"use client";
import { ArrowDown, ArrowUp, Check, CircleAlert, History, RotateCcw, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { toast } from "sonner";
import { BlockView, FreshnessBadge, NoStrongMatchBadge, QuestionNumber, StatusChip } from "@/components/domain";
import { AnswerEditor, type AnswerEditorHandle } from "@/components/editor/answer-editor";
import { Badge, Button, Dialog, Input, Kbd, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Notice, Select, Tabs, TabsContent, TabsList, TabsTrigger, Textarea } from "@/components/ui";
import { useJob } from "@/components/use-job";
import { api, ApiError } from "@/lib/api-client";
import { isEmpty } from "@/lib/blocks";
import { cn } from "@/lib/cn";
import { describeLimits, hasLimits, limitStatus } from "@/lib/limits";
import type { Block, DraftControl, QuestionStatus } from "@/lib/types";
import { findVerifyMarkers } from "@/lib/verify";
import type { CommentView } from "@/server/rfps/comments";
import type { QuestionDetail, VersionView } from "@/server/rfps/workbench";
import { CompareDialog } from "./compare-dialog";
import { useAnswer } from "./use-answer";

export type QuestionPaneHandle = { approve: () => void; save: () => void; insert: (blocks: Block[]) => void };
type Props = {
  ref?: Ref<QuestionPaneHandle>;
  projectId: string; strategyName: string; strategies: string[]; users: { id: string; name: string }[]; detail: QuestionDetail;
  can: { edit: boolean; approve: boolean };
  draftJobId: string | null; onDraftJob: (jobId: string | null) => void;
  onDraft: (blocks: Block[]) => void;
  /** Reloads this question and the navigator. */
  reload: () => Promise<QuestionDetail | null>; onStatus: (status: QuestionStatus) => void;
  onPrev: (() => void) | null; onNext: (() => void) | null;
};
const ORIGIN = { claude: "Draft", match_verbatim: "Adopted match", manual: "Edited" };
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const message = (error: unknown) => (error instanceof ApiError ? error.message : "The request failed. Try again.");

export function QuestionPane({ ref, projectId, strategyName, strategies, users, detail, can, draftJobId, onDraftJob, onDraft, reload, onStatus, onPrev, onNext }: Props) {
  const base = `/api/rfps/${projectId}/questions/${detail.id}`;
  const editor = useRef<AnswerEditorHandle>(null);
  const [status, setStatus] = useState(detail.status);
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState<{ version: number; blocks: Block[] } | null>(null);
  const [theirs, setTheirs] = useState<Block[] | null>(null);
  const answer = useAnswer({ url: `${base}/answer`, blocks: detail.answer?.blocks ?? EMPTY, version: detail.answer?.version ?? 0, onSaved: (r) => { setStatus(r.status); onStatus(r.status); } });
  const { blocks } = answer;
  const job = useJob(draftJobId, async (j) => {
    if (j.status === "failed") toast.error(j.error ?? "The draft could not be written.");
    const fresh = await reload();
    if (fresh) { answer.replace(fresh.answer?.blocks ?? EMPTY, fresh.answer?.version ?? 0); setStatus(fresh.status); }
    onDraftJob(null);
  });
  const drafting = !!draftJobId;
  const readOnly = !can.edit || drafting;

  useEffect(() => { onDraft(blocks); }, [blocks, onDraft]);
  // The parent refreshes details when a project-wide job finishes. Unsaved typing is never replaced.
  const seen = useRef(detail);
  useEffect(() => {
    if (seen.current === detail) return;
    seen.current = detail;
    setStatus(detail.status);
    if (answer.state === "saved" && (detail.answer?.version ?? 0) > answer.version()) answer.replace(detail.answer?.blocks ?? EMPTY, detail.answer?.version ?? 0);
  }, [detail, answer]);

  const changeStatus = async (to: "Drafted" | "Needs SME" | "Approved") => {
    if (busy || drafting) return;
    if (to === "Approved" && !can.approve) return void toast.error("Only a Reviewer, Compliance or an Admin can approve answers.");
    if (to !== "Needs SME" && isEmpty(blocks)) return void toast.error("Write an answer first.");
    setBusy(true);
    try {
      if (!(await answer.flush())) return;
      const r = await api<{ status: QuestionStatus }>(`${base}/status`, { body: { status: to, answerVersion: answer.version() } });
      setStatus(r.status);
      onStatus(r.status);
      await reload();
      toast.success(to === "Approved" ? `${detail.number ? `Question ${detail.number}` : "Answer"} approved` : to === "Needs SME" ? "Sent to an SME" : "Returned to Drafted");
    } catch (error) {
      toast.error(message(error));
      if (error instanceof ApiError && error.code === "conflict") await reload();
    } finally { setBusy(false); }
  };
  const generate = async (control: DraftControl) => {
    if (readOnly) return;
    try {
      if (!(await answer.flush(false))) return;
      const { jobId } = await api<{ jobId: string }>(`${base}/draft`, { body: { control } });
      onDraftJob(jobId);
    } catch (error) { toast.error(message(error)); }
  };
  const save = async () => { if (await answer.flush(false)) { toast.success("Saved"); void reload(); } };
  const restore = async (version: number) => {
    try {
      if (!(await answer.flush(false))) return;
      await api(`${base}/versions`, { body: { version, expectedVersion: answer.version() } });
      const fresh = await reload();
      if (fresh?.answer) { answer.replace(fresh.answer.blocks, fresh.answer.version); setStatus(fresh.status); }
      setViewing(null);
      toast.success(`Version ${version} restored`);
    } catch (error) { toast.error(message(error)); }
  };
  useImperativeHandle(ref, () => ({ approve: () => void changeStatus("Approved"), save: () => void save(), insert: (b) => editor.current?.insertBlocks(b) }));

  const limits = limitStatus(blocks, detail.limits);
  const markers = findVerifyMarkers(blocks);
  const openComments = detail.comments.filter((c) => !c.resolved).length;

  return (
    <section aria-label={`Question ${detail.number}`} className="min-h-0 min-w-0 overflow-y-auto">
      <div className="mx-auto max-w-[54rem] px-5 py-4">
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 pt-1 text-xs text-ink-3">{detail.sectionPath.join(" / ")}</p>
          <div className="flex shrink-0">
            <Button variant="ghost" size="icon" aria-label="Previous question (K)" title="Previous question (K)" disabled={!onPrev} onClick={() => onPrev?.()}><ArrowUp /></Button>
            <Button variant="ghost" size="icon" aria-label="Next question (J)" title="Next question (J)" disabled={!onNext} onClick={() => onNext?.()}><ArrowDown /></Button>
          </div>
        </div>
        <h2 className="whitespace-pre-line text-[1.08rem] font-semibold leading-snug"><QuestionNumber className="mr-1 text-ink">{detail.number}</QuestionNumber> {detail.text}</h2>
        {detail.subQuestions.length > 0 && <ul className="mt-2 space-y-1 text-sm">{detail.subQuestions.map((s, i) => <li key={i} className="flex gap-2"><QuestionNumber>{s.label}</QuestionNumber><span>{s.text}</span></li>)}</ul>}
        {(detail.instructions || hasLimits(detail.limits)) && (
          <p className="mt-2 text-sm text-ink-2">{hasLimits(detail.limits) && <span className="mr-2 font-medium text-ink">Limit: {describeLimits(detail.limits)}.</span>}{detail.instructions}</p>
        )}
        {detail.templateBlocks.length > 0 && <details className="mt-2 text-sm"><summary className="cursor-pointer text-focus">Show the prospect&rsquo;s blank form</summary><BlockView blocks={detail.templateBlocks} className="mt-2" /></details>}
        {detail.noStrongMatch && <div className="mt-2.5"><NoStrongMatchBadge /></div>}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <StatusChip status={status} />
          <label className="flex items-center gap-1.5 text-xs text-ink-2"><span className="sr-only min-[1400px]:not-sr-only">Assignee</span>
            <Assignee key={detail.assigneeId} value={detail.assigneeId} users={users} disabled={!can.edit} url={`${base}/assignee`} onChanged={reload} />
          </label>
          <span className="flex-1" />
          {can.edit && status !== "Needs SME" && status !== "Approved" && <Button size="sm" disabled={busy || drafting} onClick={() => void changeStatus("Needs SME")}>Send to SME</Button>}
          {can.edit && (status === "Needs SME" || status === "Approved") && <Button size="sm" disabled={busy || drafting} onClick={() => void changeStatus("Drafted")}>Return to Drafted</Button>}
          {status !== "Approved" && (
            <Button size="sm" variant="primary" busy={busy} disabled={drafting || !can.approve || isEmpty(blocks)} title={can.approve ? "Approve (A)" : "Only a Reviewer, Compliance or an Admin can approve"} onClick={() => void changeStatus("Approved")}><Check />Approve</Button>
          )}
        </div>

        <div className="mt-2.5">
          {drafting && <Notice className="mb-2" title={job?.message ?? "Writing the draft"}>You can keep working on other questions. The current text stays in version history.</Notice>}
          <AnswerEditor ref={editor} blocks={blocks} onChange={answer.edit} readOnly={readOnly} ariaLabel={`Final answer to question ${detail.number}`} />
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-2">
            <Count label="words" value={limits.words} limit={detail.limits.words} always />
            <Count label="characters" value={limits.chars} limit={detail.limits.chars} />
            <Count label="sentences" value={limits.sentences} limit={detail.limits.sentences} />
            {markers.length > 0 && <span className="verify-mark">{markers.length} to verify</span>}
            <span className="flex-1" />
            <span aria-live="polite" className={cn(answer.state === "error" && "text-danger")}>{{ saved: detail.answer ? "Saved" : "", dirty: "Editing", saving: "Saving", error: "Not saved", conflict: "Changed by someone else" }[answer.state]}</span>
            {can.edit && <Button size="sm" variant="ghost" onClick={() => void save()} disabled={readOnly || answer.state === "saving"}>Save <Kbd>⌘↵</Kbd></Button>}
          </div>
        </div>

        {can.edit && <Regenerate detail={detail} words={limits.words} strategyName={strategyName} strategies={strategies} disabled={readOnly} empty={isEmpty(blocks)} onGenerate={generate} />}
        <Sources detail={detail} />
        {detail.answer?.reviewerNotes && <div className="mt-4 rounded-md bg-navy-soft px-3.5 py-2.5 text-sm"><h3 className="font-semibold">Notes for the reviewer</h3><p className="mt-0.5 whitespace-pre-line text-ink-2">{detail.answer.reviewerNotes}</p></div>}

        <Tabs defaultValue="comments" className="mt-5">
          <TabsList>
            <TabsTrigger value="comments">Comments{openComments > 0 && ` (${openComments})`}</TabsTrigger>
            <TabsTrigger value="versions">Versions{detail.versions.length > 0 && ` (${detail.versions.length})`}</TabsTrigger>
            <TabsTrigger value="activity">Status history</TabsTrigger>
          </TabsList>
          <TabsContent value="comments" className="py-3"><Comments comments={detail.comments} url={`${base}/comments`} canEdit={can.edit} reload={reload} /></TabsContent>
          <TabsContent value="versions" className="py-3">
            <Versions versions={detail.versions} current={detail.answer?.version ?? 0} canEdit={!readOnly} onRestore={restore}
              onView={async (version) => { try { setViewing(await api(`${base}/versions?version=${version}`)); } catch (error) { toast.error(message(error)); } }} />
          </TabsContent>
          <TabsContent value="activity" className="py-3">
            {detail.events.length === 0 ? <p className="text-sm text-ink-2">No status changes yet.</p> : (
              <ul className="space-y-2 text-sm">{detail.events.map((e, i) => <li key={i} className="flex flex-wrap items-center gap-2"><StatusChip status={e.from} /><span className="text-ink-3">to</span><StatusChip status={e.to} /><span className="text-ink-2">{e.by ?? "Automatic"}, {when(e.at)}{e.reason ? `. ${e.reason}` : ""}</span></li>)}</ul>
            )}
          </TabsContent>
        </Tabs>
      </div>

      {viewing && <CompareDialog open onClose={() => setViewing(null)} title={`Version ${viewing.version}`} left={{ label: `Version ${viewing.version}`, blocks: viewing.blocks }} right={{ label: "Current answer", blocks }} />}
      <Dialog open={answer.state === "conflict"} onOpenChange={() => {}} title="Someone else changed this answer" description="Your text has not been saved. Choose which one to keep."
        footer={<>
          <Button onClick={async () => { const d = await api<QuestionDetail>(`/api/rfps/${projectId}/workbench/${detail.id}`); setTheirs(d.answer?.blocks ?? EMPTY); }}>Compare</Button>
          <Button onClick={async () => { const d = await reload(); if (d) { answer.replace(d.answer?.blocks ?? EMPTY, d.answer?.version ?? 0); setStatus(d.status); } }}>Use their version</Button>
          <Button variant="primary" onClick={async () => { if (await answer.keepMine()) { toast.success("Your version is saved"); void reload(); } }}>Keep my version</Button>
        </>}>
        <p className="text-sm text-ink-2">Keeping yours saves it as a new version on top of theirs. Using theirs discards what you typed since your last save.</p>
      </Dialog>
      {theirs && <CompareDialog open onClose={() => setTheirs(null)} title="Compare the two versions" left={{ label: "Their version", blocks: theirs }} right={{ label: "Your version", blocks }} />}
    </section>
  );
}
const EMPTY: Block[] = [];

function Count({ label, value, limit, always }: { label: string; value: number; limit?: number; always?: boolean }) {
  if (!limit && !always) return null;
  const over = !!limit && value > limit;
  return <span className={cn("tabular", over && "font-semibold text-danger")}>{over && <CircleAlert className="mr-0.5 inline size-3.5 align-[-0.15em]" aria-hidden />}{value.toLocaleString("en-US")}{limit ? ` of ${limit.toLocaleString("en-US")}` : ""} {label}{over && ", over the limit"}</span>;
}

function Assignee({ value, users, disabled, url, onChanged }: { value: string | null; users: { id: string; name: string }[]; disabled: boolean; url: string; onChanged: () => Promise<unknown> }) {
  const [current, setCurrent] = useState(value ?? "");
  return (
    <Select className="h-7 w-32 px-2 text-xs min-[1400px]:w-40" value={current} disabled={disabled} onChange={async (e) => {
      const next = e.target.value, before = current;
      setCurrent(next);
      try { await api(url, { method: "PATCH", body: { assigneeId: next || null } }); await onChanged(); } catch (error) { setCurrent(before); toast.error(message(error)); }
    }}>
      <option value="">Unassigned</option>
      {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
    </Select>
  );
}

function Regenerate({ detail, words, strategyName, strategies, disabled, empty, onGenerate }: { detail: QuestionDetail; words: number; strategyName: string; strategies: string[]; disabled: boolean; empty: boolean; onGenerate: (c: DraftControl) => Promise<void> }) {
  const [instruction, setInstruction] = useState("");
  const target = detail.limits.words ?? Math.max(50, Math.round((words * 0.7) / 25) * 25);
  const button = (label: string, control: DraftControl, needsText = true) => <Button size="sm" disabled={disabled || (needsText && empty)} onClick={() => void onGenerate(control)}>{label}</Button>;
  return (
    <div className="mt-3 rounded-md bg-sunken/60 p-3">
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" variant={empty ? "primary" : "secondary"} disabled={disabled} onClick={() => void onGenerate({ type: "generate" })}><Sparkles />{empty ? "Draft an answer" : "Draft again"}</Button>
        {button(`Tighten to ${target} words`, { type: "tighten", words: target })}
        <Menu>
          <MenuTrigger asChild><Button size="sm" disabled={disabled || empty}>Tailor for a strategy</Button></MenuTrigger>
          <MenuContent align="start">{[...new Set([strategyName, ...strategies])].map((s) => <MenuItem key={s} onSelect={() => void onGenerate({ type: "tailor", strategy: s })}>Tailor for {s}</MenuItem>)}</MenuContent>
        </Menu>
        {button("More concise", { type: "concise" })}
        {button("More detailed", { type: "detailed" })}
        <Menu>
          <MenuTrigger asChild><Button size="sm" disabled={disabled || detail.matches.length === 0}>Adopt a match verbatim</Button></MenuTrigger>
          <MenuContent align="start">{detail.matches.map((m) => <MenuItem key={m.rank} onSelect={() => void onGenerate({ type: "adopt", rank: m.rank as 1 | 2 | 3 })}>Adopt Match #{m.rank} verbatim<span className="tabular ml-auto pl-3 text-ink-3">{m.scorePct}%</span></MenuItem>)}
            <MenuSeparator /><p className="max-w-60 px-2.5 py-1 text-xs text-ink-3">Figures that are out of date or not approved are marked to verify.</p></MenuContent>
        </Menu>
      </div>
      <form className="mt-2 flex gap-1.5" onSubmit={async (e) => { e.preventDefault(); if (!instruction.trim()) return; await onGenerate({ type: "instruction", text: instruction.trim() }); setInstruction(""); }}>
        <Input aria-label="Instruction for the next draft" placeholder="Or say what to change, for example: lead with the research process" className="h-8 text-[0.82rem]" maxLength={1000} value={instruction} disabled={disabled} onChange={(e) => setInstruction(e.target.value)} />
        <Button type="submit" size="sm" className="h-8" disabled={disabled || !instruction.trim()}>Redraft</Button>
      </form>
    </div>
  );
}

function Sources({ detail }: { detail: QuestionDetail }) {
  const sources = detail.answer?.sourcesUsed ?? [];
  if (!detail.answer) return null;
  return (
    <div className="mt-4">
      <h3 className="text-sm font-semibold">Sources used</h3>
      {sources.length === 0 ? <p className="mt-1 text-sm text-ink-2">This answer doesn&rsquo;t draw on a bank match or a firm fact.</p> : (
        <ul className="mt-1.5 divide-y divide-line border-y border-line text-sm">
          {sources.map((s, i) => (
            <li key={i} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1.5">
              {s.kind === "pair"
                ? <><Link href={`/bank/${s.pairId}`} target="_blank" className="font-medium text-focus hover:underline">{s.label}</Link>{s.scorePct !== undefined && <span className="tabular text-xs text-ink-2">{s.scorePct}%</span>}<PairFreshness detail={detail} pairId={s.pairId} /></>
                : <><Link href="/facts" target="_blank" className="font-medium text-focus hover:underline">{s.label}</Link><Badge tone={s.verified ? "strong" : "partial"}>{s.verified ? "Verified fact" : "Unverified fact"}</Badge></>}
              <span className="basis-full text-ink-2 sm:basis-auto">{s.howUsed}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
function PairFreshness({ detail, pairId }: { detail: QuestionDetail; pairId: string }) {
  const m = detail.matches.find((x) => x.pair.id === pairId);
  return m ? <FreshnessBadge freshness={m.pair.freshness} asOfDate={m.pair.asOfDate} reasons={m.pair.stalenessReasons} /> : null;
}

function Comments({ comments, url, canEdit, reload }: { comments: CommentView[]; url: string; canEdit: boolean; reload: () => Promise<unknown> }) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async (method: "POST" | "PATCH", payload: unknown) => {
    setBusy(true);
    try { await api(url, { method, body: payload }); await reload(); return true; } catch (error) { toast.error(message(error)); return false; } finally { setBusy(false); }
  };
  return (
    <div className="space-y-3 text-sm">
      {comments.length === 0 && <p className="text-ink-2">No comments yet.</p>}
      {comments.map((c) => (
        <div key={c.id} className={cn(c.resolved && "opacity-60")}>
          <p className="text-xs text-ink-2"><span className="font-semibold text-ink">{c.author}</span>, {when(c.createdAt)}{c.resolved && ", resolved"}{canEdit && <Button variant="link" size="inline" className="ml-2 text-xs" disabled={busy} onClick={() => void send("PATCH", { commentId: c.id, resolved: !c.resolved })}>{c.resolved ? "Reopen" : "Resolve"}</Button>}</p>
          <p className="whitespace-pre-line">{c.body}</p>
        </div>
      ))}
      {canEdit && (
        <form className="space-y-2" onSubmit={async (e) => { e.preventDefault(); if (body.trim() && (await send("POST", { body }))) setBody(""); }}>
          <Textarea aria-label="New comment" placeholder="Add a comment for your colleagues. Comments never appear in client-ready exports." className="min-h-16" maxLength={5000} value={body} onChange={(e) => setBody(e.target.value)} />
          <Button type="submit" size="sm" busy={busy} disabled={!body.trim()}>Add comment</Button>
        </form>
      )}
    </div>
  );
}

function Versions({ versions, current, canEdit, onView, onRestore }: { versions: VersionView[]; current: number; canEdit: boolean; onView: (v: number) => void; onRestore: (v: number) => void }) {
  if (!versions.length) return <p className="text-sm text-ink-2">Versions appear once this question has an answer.</p>;
  return (
    <ul className="divide-y divide-line text-sm">
      {versions.map((v) => (
        <li key={v.version} className="flex flex-wrap items-center gap-2 py-1.5">
          <span className="tabular font-medium">Version {v.version}</span>
          <span className="min-w-0 flex-1 text-ink-2">{v.label ?? ORIGIN[v.origin]}, {v.createdBy ?? (v.origin === "manual" ? "Former user" : "Automatic draft")}, {when(v.createdAt)}</span>
          {v.version === current ? <Badge>Current</Badge> : <>
            <Button size="sm" variant="ghost" onClick={() => onView(v.version)}><History />Compare</Button>
            <Button size="sm" variant="ghost" disabled={!canEdit} onClick={() => onRestore(v.version)}><RotateCcw />Restore</Button>
          </>}
        </li>
      ))}
    </ul>
  );
}
