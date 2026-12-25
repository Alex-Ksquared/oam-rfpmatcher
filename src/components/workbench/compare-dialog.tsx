"use client";
import { diffWordsWithSpace } from "diff";
import { useMemo } from "react";
import { Dialog } from "@/components/ui";
import { blocksToText } from "@/lib/blocks";
import type { Block } from "@/lib/types";

/** Side-by-side word diff. The left side shows what only it has; the right side shows what was added. */
export function CompareDialog({ open, onClose, title, left, right }: { open: boolean; onClose: () => void; title: string; left: { label: string; blocks: Block[] }; right: { label: string; blocks: Block[] } }) {
  const parts = useMemo(() => (open ? diffWordsWithSpace(blocksToText(left.blocks), blocksToText(right.blocks)) : []), [open, left, right]);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} title={title} description="Differences are marked word by word." wide>
      <div className="grid gap-5 text-sm md:grid-cols-2">
        <section aria-label={left.label}>
          <h3 className="mb-2 font-semibold">{left.label}</h3>
          <p className="whitespace-pre-wrap leading-relaxed">{parts.map((p, i) => (p.added ? null : p.removed ? <del key={i} className="bg-danger-soft text-danger decoration-danger/50">{p.value}</del> : <span key={i}>{p.value}</span>))}</p>
        </section>
        <section aria-label={right.label} className="md:border-l md:border-line md:pl-5">
          <h3 className="mb-2 font-semibold">{right.label}</h3>
          <p className="whitespace-pre-wrap leading-relaxed">{parts.map((p, i) => (p.removed ? null : p.added ? <ins key={i} className="bg-strong-soft text-strong no-underline">{p.value}</ins> : <span key={i}>{p.value}</span>))}</p>
        </section>
      </div>
    </Dialog>
  );
}
