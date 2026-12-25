"use client";
import { ArrowUpRight, Columns2, Copy, CornerDownLeft } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { ApertureScore, BandBadge, BlockView, ComplianceBadge, FreshnessBadge, QuestionNumber } from "@/components/domain";
import { Button } from "@/components/ui";
import { blocksToText } from "@/lib/blocks";
import type { Block } from "@/lib/types";
import { formatDate } from "@/lib/verify";
import type { QuestionDetail } from "@/server/rfps/workbench";
import { CompareDialog } from "./compare-dialog";

export function MatchesPane({ detail, bankIsEmpty, draft, canInsert, onInsert }: { detail: QuestionDetail | null; bankIsEmpty: boolean; draft: Block[]; canInsert: boolean; onInsert: (blocks: Block[]) => void }) {
  const [comparing, setComparing] = useState<number | null>(null);
  const compared = detail?.matches.find((m) => m.rank === comparing);
  return (
    <aside aria-label="Top 3 historical matches" className="min-h-0 overflow-y-auto border-l border-line bg-surface">
      <h2 className="sticky top-0 z-10 border-b border-line bg-surface px-4 py-2.5 text-sm font-semibold">Top 3 historical matches</h2>
      {detail && (detail.matchState === "none" || detail.matchState === "queued") && detail.matches.length === 0 ? (
        <p className="px-4 py-8 text-sm text-ink-2">{detail.matchState === "queued" ? "Matching is running. Results appear here as they finish." : "This question has not been matched yet. Choose Match again at the top of the page."}</p>
      ) : detail && bankIsEmpty ? (
        <div className="px-4 py-8 text-sm text-ink-2"><p>The Q&amp;A bank is empty, so there is nothing to match against.</p><Link href="/bank/upload" className="mt-2 inline-block text-focus hover:underline">Upload past RFPs</Link></div>
      ) : detail ? (
        <ol className="divide-y divide-line">
          {[1, 2, 3].map((rank) => {
            const m = detail.matches.find((x) => x.rank === rank);
            if (!m) return (
              <li key={rank} className="flex items-center gap-3 px-4 py-4 text-sm text-ink-3"><ApertureScore score={null} size={44} />No match found</li>
            );
            const marked = m.guardNotes.length > 0;
            return (
              <li key={rank} id={`match-${rank}`} tabIndex={-1} className="px-4 py-4 outline-offset-[-3px]" aria-label={`Match ${rank}, ${m.scorePct}%`}>
                <div className="flex gap-3">
                  <ApertureScore score={m.scorePct} preliminary={m.preliminary} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1"><BandBadge band={m.band} preliminary={m.preliminary} /></div>
                    <p className="mt-1 text-sm font-semibold leading-snug">{m.pair.sourceTitle}</p>
                    <p className="tabular text-xs text-ink-2">{m.pair.strategyName}, {m.pair.asOfDate ? formatDate(m.pair.asOfDate) : "no date"}</p>
                    <div className="mt-1.5 flex flex-wrap gap-1"><ComplianceBadge status={m.pair.complianceStatus} /><FreshnessBadge freshness={m.pair.freshness} asOfDate={m.pair.asOfDate} reasons={m.pair.stalenessReasons} /></div>
                  </div>
                </div>
                {m.preliminary && <p className="mt-2 text-xs text-ink-2">Preliminary (retrieval only). A full score follows when the service is available.</p>}
                <p className="mt-2.5 text-[0.82rem] leading-snug text-ink-2">{m.rationale}</p>
                {m.gaps.length > 0 && <p className="mt-1 text-[0.82rem] leading-snug text-ink-2"><span className="font-medium text-ink">Not covered:</span> {m.gaps.join("; ")}</p>}
                <div className="mt-3 border-t border-line pt-2.5 text-[0.85rem]">
                  <p className="font-medium leading-snug">{m.pair.questionNumber && <><QuestionNumber>{m.pair.questionNumber}</QuestionNumber> </>}{m.pair.questionText}</p>
                  <Clamped><BlockView blocks={m.pair.answerBlocks} className="mt-1.5 text-ink-2" /></Clamped>
                </div>
                <div className="-ml-2 mt-2 flex flex-wrap items-center">
                  <Button size="sm" variant="ghost" title={marked ? m.guardNotes.join(" ") : undefined} disabled={!canInsert} onClick={() => { onInsert(m.insertBlocks); toast.success(marked ? "Inserted. Figures and names that need checking are marked." : "Inserted into the answer"); }}><CornerDownLeft />Insert into answer</Button>
                  <Button size="sm" variant="ghost" onClick={async () => { try { await navigator.clipboard.writeText(blocksToText(m.insertBlocks)); toast.success(marked ? "Copied. Figures and names that need checking are marked." : "Copied"); } catch { toast.error("The browser blocked access to the clipboard."); } }}><Copy />Copy</Button>
                  <Button size="sm" variant="ghost" onClick={() => setComparing(rank)}><Columns2 />Compare</Button>
                  <Button size="sm" variant="ghost" asChild><Link href={`/bank/${m.pair.id}`} target="_blank"><ArrowUpRight className="size-4" />Open in bank</Link></Button>
                </div>
              </li>
            );
          })}
        </ol>
      ) : <div className="space-y-4 p-4" aria-hidden>{[0, 1, 2].map((i) => <div key={i} className="h-32 animate-pulse rounded-md bg-canvas" />)}</div>}
      {compared && <CompareDialog open onClose={() => setComparing(null)} title={`Compare with match ${compared.rank}`} left={{ label: `${compared.pair.sourceTitle} (${compared.scorePct}%)`, blocks: compared.pair.answerBlocks }} right={{ label: "Current answer", blocks: draft }} />}
    </aside>
  );
}

function Clamped({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [tall, setTall] = useState(false);
  return (
    <>
      <div ref={(el) => { if (el && !open && el.scrollHeight > el.clientHeight + 4 !== tall) setTall(el.scrollHeight > el.clientHeight + 4); }} className={open ? undefined : "relative max-h-44 overflow-hidden"}>
        {children}
        {!open && tall && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-surface" />}
      </div>
      {(tall || open) && <Button variant="link" size="inline" className="mt-1 text-xs" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Show less" : "Show the full answer"}</Button>}
    </>
  );
}
