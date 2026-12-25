"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { BlockView, ComplianceBadge, FreshnessBadge } from "@/components/domain";
import { Button, Checkbox, Notice, Panel } from "@/components/ui";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/verify";
import type { DuplicateGroup } from "@/server/bank/duplicates";

const PAGE = 10;
export function DuplicateGroups({ groups, canMerge }: { groups: DuplicateGroup[]; canMerge: boolean }) {
  const [shown, setShown] = useState(PAGE);
  return (
    <div className="space-y-5">
      <p className="tabular text-sm text-ink-2">{groups.length} {groups.length === 1 ? "group" : "groups"}</p>
      {!canMerge && <Notice>A reviewer, compliance or an admin can merge these.</Notice>}
      {groups.slice(0, shown).map((g) => <Group key={`${g.id}:${g.pairs.length}`} group={g} canMerge={canMerge} />)}
      {groups.length > shown && <Button onClick={() => setShown((n) => n + PAGE)}>Show more</Button>}
    </div>
  );
}

function Group({ group, canMerge }: { group: DuplicateGroup; canMerge: boolean }) {
  const router = useRouter();
  const [keep, setKeep] = useState(group.suggested);
  const [included, setIncluded] = useState(new Set(group.pairs.map((p) => p.id)));
  const [asVersions, setAsVersions] = useState(true);
  const [busy, setBusy] = useState(false);
  const others = group.pairs.filter((p) => p.id !== keep && included.has(p.id));
  async function merge() {
    setBusy(true);
    try {
      await api("/api/bank/merge", { body: { canonicalId: keep, otherIds: others.map((p) => p.id), keepAsVersions: asVersions } });
      toast.success(`${others.length} ${others.length === 1 ? "pair" : "pairs"} merged`); router.refresh();
    } catch (error) { toast.error((error as Error).message); } finally { setBusy(false); }
  }
  return (
    <Panel aria-label={group.pairs[0]!.questionText} className="overflow-hidden">
      <div className="grid divide-y divide-line md:grid-flow-col md:auto-cols-[minmax(20rem,1fr)] md:divide-x md:divide-y-0 md:overflow-x-auto">
        {group.pairs.map((p) => (
          <div key={p.id} className={cn("flex flex-col gap-2 p-4 text-sm", keep === p.id && "bg-navy-soft/50", !included.has(p.id) && "opacity-55")}>
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 font-medium"><input type="radio" name={`keep-${group.id}`} className="size-4 accent-navy" checked={keep === p.id} disabled={!canMerge} onChange={() => { setKeep(p.id); setIncluded((s) => new Set(s).add(p.id)); }} />{keep === p.id ? "Keep this answer" : "Keep this one instead"}</label>
              {keep !== p.id && canMerge && <label className="flex items-center gap-1.5 text-ink-2"><Checkbox checked={included.has(p.id)} onChange={() => setIncluded((s) => { const n = new Set(s); if (!n.delete(p.id)) n.add(p.id); return n; })} />Merge</label>}
            </div>
            <p className="font-medium"><Link className="hover:text-focus hover:underline" href={`/bank/${p.id}`}>{p.questionText}</Link></p>
            <p className="text-xs text-ink-2">{p.sourceTitle ?? "Added by hand"}. {p.strategy}. {formatDate(p.asOfDate)}</p>
            <div className="flex flex-wrap gap-1.5"><ComplianceBadge status={p.complianceStatus} /><FreshnessBadge freshness={p.freshness} asOfDate={p.asOfDate} reasons={p.stalenessReasons} /></div>
            <BlockView blocks={p.answerBlocks} className="max-h-56 overflow-y-auto text-ink-2" />
          </div>
        ))}
      </div>
      {canMerge && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-canvas px-4 py-2.5 text-sm">
        <label className="flex items-center gap-2"><Checkbox checked={asVersions} onChange={(e) => setAsVersions(e.target.checked)} />Also keep the other answers in its version history</label>
        <Button variant="primary" busy={busy} disabled={!others.length} onClick={merge}>Merge {others.length + 1} pairs</Button>
      </div>}
    </Panel>
  );
}
