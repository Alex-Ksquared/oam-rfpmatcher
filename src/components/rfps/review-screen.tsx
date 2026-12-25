"use client";
import { ChevronDown, CircleAlert, PanelLeft, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { QuestionNumber } from "@/components/domain";
import { SourceViewer } from "@/components/ingest/source-viewer";
import { Badge, Button, Checkbox, Dialog, EmptyState, Notice, Progress, Tooltip } from "@/components/ui";
import { useJob } from "@/components/use-job";
import { api, ApiError } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { describeLimits, hasLimits } from "@/lib/limits";
import type { ProjectStatus, SourceBlock } from "@/lib/types";
import { formatDate } from "@/lib/verify";
import type { ReviewQuestion } from "@/server/rfps/review";
import { ProjectDetailsDialog } from "./project-details";
import { QuestionForm } from "./question-form";
import type { StrategyOption } from "./strategy-field";

export type ReviewProject = {
  id: string; title: string; prospect: string; rfpId: string | null; dueDate: string | null; submissionContact: string | null; strategyId: string | null; customStrategy: string | null; strategyName: string; status: ProjectStatus; filename: string; warnings: string[];
};
const LOW = 0.7;
export const needsCheck = (q: ReviewQuestion) => q.confidence < LOW || q.flags.length > 0;

export function ReviewScreen({ project, blocks, questions, strategies }: { project: ReviewProject; blocks: SourceBlock[]; questions: ReviewQuestion[]; strategies: StrategyOption[] }) {
  const router = useRouter();
  const editable = project.status === "review";
  const doubtful = questions.filter(needsCheck).length;
  const [order, setOrder] = useState<"attention" | "document">(doubtful ? "attention" : "document");
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [details, setDetails] = useState(false);
  const [showSource, setShowSource] = useState(true);
  const [draft, setDraft] = useState(true);
  const [jobId, setJobId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const dirty = useRef(false);
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
  const job = useJob(jobId, (done) => {
    if (done.status === "succeeded") return router.push(`/rfps/${project.id}`);
    setJobId(null);
    toast.error(done.error ?? "Matching stopped. Try again.");
  });
  const list = useMemo(() => (order === "document" ? questions : [...questions].sort((a, b) => Number(needsCheck(b)) - Number(needsCheck(a)) || (needsCheck(a) ? a.confidence - b.confidence : 0) || a.orderIndex - b.orderIndex)), [questions, order]);
  const open = questions.find((q) => q.id === openId) ?? null;

  /** Runs an action that closes the open form, asking first when it has unsaved changes. */
  const guard = (action: () => void) => { if (dirty.current) setLeaving(() => action); else action(); };
  const toggle = (id: string) => {
    guard(() => setOpenId((current) => (current === id ? null : id)));
  };
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => { if (openId) listRef.current?.querySelector("[aria-expanded=true]")?.closest("li")?.scrollIntoView({ block: "nearest" }); }, [openId]);
  useEffect(() => { if (openId && !open) setOpenId(null); }, [openId, open]);

  async function run() {
    setStarting(true);
    try {
      const { jobId: id } = await api<{ jobId: string }>(`/api/rfps/${project.id}/match`, { body: { draft } });
      setJobId(id);
    } catch (e) { toast.error(e instanceof ApiError ? e.message : "Matching could not start. Try again."); } finally { setStarting(false); }
  }

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-line bg-surface px-5 py-4 lg:px-7">
        <div className="min-w-0">
          <Link href="/rfps" className="text-sm text-ink-3 hover:underline">RFPs</Link>
          <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight"><span className="truncate">{project.title}</span><Button variant="ghost" size="icon" aria-label="Edit RFP details" onClick={() => setDetails(true)}><Pencil /></Button></h1>
          <p className="text-sm text-ink-2">{[project.prospect || "No prospect", project.strategyName === "Unassigned" ? "no strategy set" : project.strategyName, project.dueDate ? `due ${formatDate(project.dueDate)}` : "no due date"].join(", ")}</p>
        </div>
        {jobId ? (
          <div className="w-72" aria-live="polite"><p className="mb-1.5 text-sm">{job?.message ?? "Starting"}</p><Progress value={job?.progress ?? 0} label="Matching questions" /></div>
        ) : editable ? (
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={draft} onChange={(e) => setDraft(e.target.checked)} />Draft answers too</label>
            <Button variant="primary" onClick={run} busy={starting} disabled={!questions.length}>Match {questions.length} questions</Button>
          </div>
        ) : <Button asChild variant="primary"><Link href={`/rfps/${project.id}`}>Open workbench</Link></Button>}
      </header>

      <div className="flex min-h-0 flex-1">
        {showSource && (
          <section aria-label="Source document" className="hidden min-h-0 w-[46%] flex-col border-r border-line md:flex">
            <div className="flex h-11 items-center justify-between border-b border-line bg-surface px-5 text-sm"><span className="truncate text-ink-2">{project.filename}</span></div>
            <SourceViewer blocks={blocks} highlight={open?.range ?? undefined} className="min-h-0 flex-1" />
          </section>
        )}
        <section aria-label="Extracted questions" className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex h-11 items-center gap-3 border-b border-line bg-surface px-4 text-sm">
            <Tooltip content={showSource ? "Hide the original" : "Show the original"}><Button variant="ghost" size="icon" className="hidden md:inline-flex" aria-label={showSource ? "Hide the original" : "Show the original"} aria-pressed={showSource} onClick={() => setShowSource(!showSource)}><PanelLeft /></Button></Tooltip>
            <p className="flex-1">{questions.length} questions{doubtful > 0 && <>, <span className="font-medium text-partial">{doubtful} to check</span></>}</p>
            <label className="flex items-center gap-2 text-ink-2">Order
              <select value={order} onChange={(e) => setOrder(e.target.value as typeof order)} className="h-7 rounded-md border border-line-strong bg-surface px-2 text-ink">
                <option value="attention">To check first</option><option value="document">Document</option>
              </select>
            </label>
            {editable && <Button size="sm" onClick={() => guard(() => { setAdding(true); setOpenId(null); })}><Plus aria-hidden />Add</Button>}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {!editable && <Notice className="m-4">Matching has started, so questions can no longer be split, merged, added or removed. Wording and limits can still be corrected.</Notice>}
            {project.warnings.length > 0 && editable && <Notice tone="partial" className="m-4" title="Notes from reading the document"><ul className="list-disc pl-5">{project.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></Notice>}
            {adding && <div ref={(el) => el?.scrollIntoView({ block: "nearest" })} className="border-b border-line bg-surface p-4"><QuestionForm projectId={project.id} question={null} afterId={questions.at(-1)?.id ?? null} sectionPath={questions.at(-1)?.sectionPath ?? []} structural onDone={() => { setAdding(false); router.refresh(); }} onCancel={() => setAdding(false)} /></div>}
            {!questions.length && !adding && <EmptyState title="No questions were found">Add them by hand, or upload the document again as text.</EmptyState>}
            <ol ref={listRef}>
              {list.map((q, i) => {
                const section = q.sectionPath.join(" / ");
                const heading = order === "document" && section !== list[i - 1]?.sectionPath.join(" / ") ? section : null;
                const isOpen = q.id === openId;
                return (
                  <li key={q.id}>
                    {heading && <h2 className="border-b border-line bg-sunken/60 px-4 py-1.5 text-sm font-semibold">{heading}</h2>}
                    <div className={cn("border-b border-line bg-surface", isOpen && "shadow-[inset_3px_0_0_var(--color-navy)]")}>
                      <button type="button" aria-expanded={isOpen} onClick={() => toggle(q.id)} className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-canvas">
                        <QuestionNumber className="w-14 shrink-0 pt-px">{q.questionNumber}</QuestionNumber>
                        <span className="min-w-0 flex-1">
                          <span className={cn("block", !isOpen && "line-clamp-2")}>{q.questionText}</span>
                          <span className="mt-1.5 flex flex-wrap items-center gap-1.5 empty:hidden">
                            {needsCheck(q) && <Badge tone="partial"><CircleAlert aria-hidden />{q.flags[0] ?? "Check the boundaries"}</Badge>}
                            {q.subQuestions.length > 0 && <Badge>{q.subQuestions.length} sub-questions</Badge>}
                            {hasLimits(q.limits) && <Badge tone="navy">Limit {describeLimits(q.limits)}</Badge>}
                            {q.responseType !== "narrative" && <Badge>{{ yes_no: "Yes or no", table: "Table", attachment: "Attachment" }[q.responseType]}</Badge>}
                            {order === "attention" && section && <span className="text-xs text-ink-3">{q.sectionPath.at(-1)}</span>}
                          </span>
                        </span>
                        <ChevronDown className={cn("mt-0.5 size-4 shrink-0 text-ink-3 transition-transform", isOpen && "rotate-180")} aria-hidden />
                      </button>
                      {isOpen && (
                        <div className="px-4 pb-4 pl-[4.75rem]">
                          <QuestionForm key={`${q.id}:${q.questionText.length}`} projectId={project.id} question={q} structural={editable} isLast={q.orderIndex === questions.at(-1)?.orderIndex} onDirty={(d) => { dirty.current = d; }} onDone={(next) => { dirty.current = false; if (next === "close") setOpenId(null); router.refresh(); }} onCancel={() => toggle(q.id)} />
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>
      </div>
      <Dialog open={!!leaving} onOpenChange={(o) => !o && setLeaving(null)} title="Discard changes?" footer={<><Button onClick={() => setLeaving(null)}>Keep editing</Button><Button variant="primary" onClick={() => { dirty.current = false; leaving?.(); setLeaving(null); }}>Discard changes</Button></>}>
        <p>The changes to this question have not been saved.</p>
      </Dialog>
      {details && <ProjectDetailsDialog project={project} strategies={strategies} onClose={() => setDetails(false)} />}
    </>
  );
}
