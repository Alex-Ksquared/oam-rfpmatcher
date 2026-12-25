"use client";
import { CircleAlert, CircleCheck, CircleDashed, MessageSquare, PencilLine, UserRoundSearch } from "lucide-react";
import { useEffect, useRef } from "react";
import { QuestionNumber } from "@/components/domain";
import { Badge, Button, Select } from "@/components/ui";
import { cn } from "@/lib/cn";
import { bandFor } from "@/lib/score";
import { QUESTION_STATUSES, type QuestionStatus } from "@/lib/types";
import type { NavQuestion, Workbench } from "@/server/rfps/workbench";

export type Filters = { status: QuestionStatus | ""; assignee: string; fresh: boolean; verify: boolean; over: boolean };
export const NO_FILTERS: Filters = { status: "", assignee: "", fresh: false, verify: false, over: false };
export function applyFilters(questions: NavQuestion[], f: Filters): NavQuestion[] {
  return questions.filter((q) =>
    (!f.status || q.status === f.status) && (!f.assignee || (f.assignee === "none" ? !q.assigneeId : q.assigneeId === f.assignee)) &&
    (!f.fresh || q.noStrongMatch) && (!f.verify || q.verifyCount > 0) && (!f.over || !!q.overLimit));
}

const ICON = { Unreviewed: CircleDashed, Drafted: PencilLine, "Needs SME": UserRoundSearch, Approved: CircleCheck };
const ICON_COLOR = { Unreviewed: "text-ink-3", Drafted: "text-focus", "Needs SME": "text-partial", Approved: "text-strong" };
const SCORE_COLOR = { exact: "text-exact", strong: "text-strong", partial: "text-partial", weak: "text-weak" };

export function Navigator({ data, visible, selectedId, onSelect, filters, onFilters }: { data: Workbench; visible: NavQuestion[]; selectedId: string | null; onSelect: (id: string) => void; filters: Filters; onFilters: (f: Filters) => void }) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { list.current?.querySelector(`[data-question="${selectedId}"]`)?.scrollIntoView({ block: "nearest" }); }, [selectedId]);
  const { questions } = data;
  const active = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);
  const toggle = (key: "fresh" | "verify" | "over", label: string, n: number) => (
    <button type="button" aria-pressed={filters[key]} onClick={() => onFilters({ ...filters, [key]: !filters[key] })} className={cn("rounded-sm border px-1.5 py-0.5 text-xs", filters[key] ? "border-navy bg-navy text-white" : "border-line-strong text-ink-2 hover:bg-canvas")}>
      {label} <span className="tabular opacity-75">{n}</span>
    </button>
  );
  let lastSection = "", lastGroup = "";
  return (
    <nav aria-label="Questions" className="flex min-h-0 flex-col border-r border-line bg-surface">
      <div className="space-y-2 border-b border-line p-3">
        <div className="grid grid-cols-2 gap-1.5">
          <Select aria-label="Filter by status" className="h-8 px-2 text-xs" value={filters.status} onChange={(e) => onFilters({ ...filters, status: e.target.value as QuestionStatus | "" })}>
            <option value="">All statuses</option>
            {QUESTION_STATUSES.map((s) => <option key={s}>{s}</option>)}
          </Select>
          <Select aria-label="Filter by assignee" className="h-8 px-2 text-xs" value={filters.assignee} onChange={(e) => onFilters({ ...filters, assignee: e.target.value })}>
            <option value="">Anyone</option>
            <option value="none">Unassigned</option>
            {data.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </Select>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {toggle("fresh", "No strong prior match", questions.filter((q) => q.noStrongMatch).length)}
          {toggle("verify", "Has [VERIFY]", questions.filter((q) => q.verifyCount).length)}
          {toggle("over", "Over limit", questions.filter((q) => q.overLimit).length)}
        </div>
      </div>
      <div ref={list} className="min-h-0 flex-1 overflow-y-auto pb-6">
        {visible.length === 0 && <div className="px-4 py-10 text-center text-sm text-ink-2">No questions match these filters.{active && <Button variant="link" size="inline" className="mt-2 block w-full" onClick={() => onFilters(NO_FILTERS)}>Clear filters</Button>}</div>}
        <ul>
          {visible.map((q) => {
            const section = q.sectionPath[0] ?? "", group = q.sectionPath.slice(1).join(" / ");
            const showSection = section !== lastSection, showGroup = !!group && (showSection || group !== lastGroup);
            lastSection = section; lastGroup = group;
            const Icon = ICON[q.status];
            const selected = q.id === selectedId;
            return (
              <li key={q.id}>
                {showSection && section && <h2 className="sticky top-0 z-10 border-b border-line bg-canvas px-3 py-1.5 text-xs font-semibold text-ink">{section}</h2>}
                {showGroup && <h3 className="px-3 pb-0.5 pt-2 text-xs font-medium text-ink-3">{group}</h3>}
                <button type="button" data-question={q.id} aria-current={selected ? "true" : undefined} onClick={() => onSelect(q.id)} className={cn("flex w-full gap-2 border-l-[3px] border-transparent px-2.5 py-2 text-left hover:bg-canvas", selected && "border-navy bg-navy-soft hover:bg-navy-soft")}>
                  <Icon className={cn("mt-0.5 size-3.5 shrink-0", ICON_COLOR[q.status])} aria-label={q.status} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <QuestionNumber className="text-xs">{q.number}</QuestionNumber>
                      <span className={cn("tabular text-xs font-semibold", q.topScore === null ? "text-ink-3" : SCORE_COLOR[bandFor(q.topScore)])}>{q.matchState === "queued" ? "Matching" : q.topScore === null ? "No match" : `${q.topScore}%`}</span>
                    </span>
                    <span className="mt-0.5 line-clamp-2 text-[0.8rem] leading-snug text-ink-2">{q.text}</span>
                    {(q.verifyCount > 0 || q.overLimit || q.openComments > 0) && (
                      <span className="mt-1 flex flex-wrap gap-1">
                        {q.verifyCount > 0 && <Badge className="bg-verify/60 px-1 text-2xs text-[#4b3a00]">{q.verifyCount} to verify</Badge>}
                        {q.overLimit && <Badge tone="danger" className="px-1 text-2xs"><CircleAlert aria-hidden />{q.overLimit}</Badge>}
                        {q.openComments > 0 && <Badge className="px-1 text-2xs"><MessageSquare aria-hidden />{q.openComments}<span className="sr-only">open comments</span></Badge>}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}
