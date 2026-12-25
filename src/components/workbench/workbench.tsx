"use client";
import { Keyboard, MoreHorizontal, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button, Dialog, Kbd, Menu, MenuContent, MenuItem, MenuTrigger, Progress } from "@/components/ui";
import { useJob } from "@/components/use-job";
import { api, ApiError } from "@/lib/api-client";
import type { Block } from "@/lib/types";
import { formatDate } from "@/lib/verify";
import type { QuestionDetail, Workbench as Data } from "@/server/rfps/workbench";
import { MatchesPane } from "./matches-pane";
import { applyFilters, Navigator, NO_FILTERS, type Filters } from "./navigator";
import { QuestionPane, type QuestionPaneHandle } from "./question-pane";

const SHORTCUTS: [string[], string][] = [
  [["J"], "Next question"], [["K"], "Previous question"], [["A"], "Approve the answer"], [["1", "2", "3"], "Go to a match"], [["⌘ or Ctrl", "Enter"], "Save now"], [["⌘ or Ctrl", "K"], "Search and commands"], [["?"], "Show this list"],
];

export function Workbench({ initial, initialQuestionId, can }: { initial: Data; initialQuestionId: string | null; can: { edit: boolean; approve: boolean } }) {
  const [data, setData] = useState(initial);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [selectedId, setSelectedId] = useState<string | null>(initialQuestionId ?? initial.questions[0]?.id ?? null);
  const [detail, setDetail] = useState<QuestionDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draftJobs, setDraftJobs] = useState<Record<string, string>>({});
  const [projectJob, setProjectJob] = useState(initial.activeJobId);
  const [draft, setDraft] = useState<Block[]>([]);
  const [help, setHelp] = useState(false);
  const pane = useRef<QuestionPaneHandle>(null);
  const selected = useRef(selectedId);
  const { id: projectId } = data.project;

  const refresh = useCallback(async () => {
    try { const next = await api<Data>(`/api/rfps/${projectId}/workbench`); setData(next); return next; } catch { return null; }
  }, [projectId]);
  const loadDetail = useCallback(async (id: string) => {
    try {
      const next = await api<QuestionDetail>(`/api/rfps/${projectId}/workbench/${id}`);
      if (selected.current !== id) return null;
      setDetail(next);
      setLoadError(null);
      return next;
    } catch (error) {
      if (selected.current === id) setLoadError(error instanceof ApiError ? error.message : "The question could not be loaded. Check your connection.");
      return null;
    }
  }, [projectId]);
  useEffect(() => { if (selectedId) void loadDetail(selectedId); }, [selectedId, loadDetail]);
  const reload = useCallback(async () => {
    const [next] = await Promise.all([selected.current ? loadDetail(selected.current) : null, refresh()]);
    return next;
  }, [loadDetail, refresh]);

  const select = useCallback((id: string) => {
    if (id === selected.current) return;
    selected.current = id;
    setSelectedId(id);
    window.history.replaceState(null, "", `?q=${id}`);
  }, []);
  const visible = useMemo(() => applyFilters(data.questions, filters), [data.questions, filters]);
  const step = useCallback((by: 1 | -1) => {
    const order = data.questions.map((q) => q.id), at = order.indexOf(selected.current ?? "");
    const next = by > 0 ? visible.find((q) => order.indexOf(q.id) > at) : visible.findLast((q) => order.indexOf(q.id) < at);
    if (next) select(next.id);
  }, [data.questions, visible, select]);

  const job = useJob(projectJob, async (j) => {
    setProjectJob(null);
    if (j.status === "failed") toast.error(j.error ?? "The job failed.");
    await reload();
    // Matching can queue drafting as a second job.
    const latest = await refresh();
    if (latest?.activeJobId && latest.activeJobId !== j.id) setProjectJob(latest.activeJobId);
  });
  useEffect(() => {
    if (!projectJob) return;
    const timer = setInterval(() => void reload(), 4_000);
    return () => clearInterval(timer);
  }, [projectJob, reload]);
  const match = async (draftToo: boolean) => {
    try { setProjectJob((await api<{ jobId: string }>(`/api/rfps/${projectId}/match`, { body: draftToo ? { draft: true } : {} })).jobId); } catch (error) { toast.error(error instanceof ApiError ? error.message : "Matching could not start."); }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"],[role="menu"]')) return;
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { e.preventDefault(); return pane.current?.save(); }
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      const target = e.target as HTMLElement;
      if (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      const key = e.key.toLowerCase();
      if (key === "j") step(1);
      else if (key === "k") step(-1);
      else if (key === "a") pane.current?.approve();
      else if (key === "?") setHelp(true);
      else if (/^[123]$/.test(key)) { const card = document.getElementById(`match-${key}`); card?.scrollIntoView({ block: "start", behavior: "smooth" }); card?.focus({ preventScroll: true }); }
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step]);

  const { project, questions } = data;
  const approved = questions.filter((q) => q.status === "Approved").length;
  const at = questions.findIndex((q) => q.id === selectedId);
  const shown = detail?.id === selectedId ? detail : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-line bg-surface px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[1.05rem] font-semibold leading-tight">{project.title}</h1>
          <p className="truncate text-xs text-ink-2">{[project.prospect, project.strategyName, project.dueDate && `Due ${formatDate(project.dueDate)}`].filter(Boolean).join(", ")}</p>
        </div>
        <div className="w-44">
          <p className="tabular mb-1 text-xs font-medium">{approved} of {questions.length} approved</p>
          <Progress value={questions.length ? approved / questions.length : 0} label={`${approved} of ${questions.length} approved`} />
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="ghost" size="icon" aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)" onClick={() => setHelp(true)}><Keyboard /></Button>
          {can.edit && (
            <Menu>
              <MenuTrigger asChild><Button size="sm" className="h-8" busy={!!projectJob} disabled={!!projectJob}>{projectJob ? "Working" : <><MoreHorizontal />Match and draft</>}</Button></MenuTrigger>
              <MenuContent>
                <MenuItem onSelect={() => void match(true)}>Match again, then draft unanswered questions</MenuItem>
                <MenuItem onSelect={() => void match(false)}><RefreshCw />Match again only</MenuItem>
              </MenuContent>
            </Menu>
          )}
          <Button size="sm" variant="primary" className="h-8" asChild><Link href={`/rfps/${projectId}/export`}>Export</Link></Button>
        </div>
      </header>
      {projectJob && (
        <div className="flex items-center gap-3 border-b border-line bg-navy-soft px-4 py-1.5 text-xs" role="status">
          <span className="min-w-0 flex-1 truncate">{job?.message ?? "Matching questions against the bank"}. You can keep working while this runs.</span>
          <Progress value={job?.progress ?? 0} label="Job progress" className="w-40 bg-surface" />
        </div>
      )}
      <div className="grid min-h-0 flex-1 grid-cols-[232px_minmax(0,1fr)_316px] xl:grid-cols-[272px_minmax(0,1fr)_372px] 2xl:grid-cols-[310px_minmax(0,1fr)_430px]">
        <Navigator data={data} visible={visible} selectedId={selectedId} onSelect={select} filters={filters} onFilters={setFilters} />
        {shown ? (
          <QuestionPane key={shown.id} ref={pane} projectId={projectId} strategyName={project.strategyName} strategies={data.strategies} users={data.users} detail={shown} can={can}
            draftJobId={draftJobs[shown.id] ?? null} onDraftJob={(jobId) => setDraftJobs(({ [shown.id]: _, ...rest }) => (jobId ? { ...rest, [shown.id]: jobId } : rest))}
            onDraft={setDraft} reload={reload}
            onStatus={(status) => setData((d) => ({ ...d, questions: d.questions.map((q) => (q.id === shown.id ? { ...q, status } : q)) }))}
            onPrev={at > 0 ? () => step(-1) : null} onNext={at < questions.length - 1 ? () => step(1) : null} />
        ) : (
          <div className="p-6">
            {loadError ? <div className="text-sm"><p className="text-danger">{loadError}</p><Button className="mt-3" onClick={() => selectedId && void loadDetail(selectedId)}>Try again</Button></div>
              : selectedId ? <div className="mx-auto max-w-[54rem] space-y-4" aria-label="Loading"><div className="h-6 w-3/4 animate-pulse rounded bg-sunken" /><div className="h-48 animate-pulse rounded bg-sunken" /></div>
              : <p className="text-sm text-ink-2">This RFP has no questions. Return to extraction review to add them.</p>}
          </div>
        )}
        <MatchesPane key={`matches-${selectedId}`} detail={shown} bankIsEmpty={data.bankIsEmpty} draft={draft} canInsert={can.edit && !!shown && !draftJobs[shown.id]} onInsert={(b) => pane.current?.insert(b)} />
      </div>
      <Dialog open={help} onOpenChange={setHelp} title="Keyboard shortcuts">
        <dl className="space-y-2 text-sm">{SHORTCUTS.map(([keys, label]) => <div key={label} className="flex justify-between"><dt>{label}</dt><dd className="flex gap-1">{keys.map((k) => <Kbd key={k}>{k}</Kbd>)}</dd></div>)}</dl>
      </Dialog>
    </div>
  );
}
