"use client";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/cn";
import type { SourceBlock } from "@/lib/types";

export type SourceViewerProps = {
  blocks: SourceBlock[];
  /** Inclusive range of block indexes to highlight. The first one scrolls into view when the range changes. */
  highlight?: [number, number];
  /** Makes blocks clickable, for moving a boundary. */
  onPick?: (index: number) => void;
  className?: string;
};

/** The original document as it was read, block by block. */
export function SourceViewer({ blocks, highlight, onPick, className }: SourceViewerProps) {
  const box = useRef<HTMLDivElement>(null);
  const [from, to] = highlight ?? [-1, -1];
  useEffect(() => {
    if (from < 0 || !box.current) return;
    const target = box.current.querySelector<HTMLElement>(`[data-index="${from}"]`);
    if (target) box.current.scrollTo({ top: target.offsetTop - 72 });
  }, [from]);

  return (
    <div ref={box} tabIndex={0} role="region" aria-label="Original document" className={cn("relative overflow-y-auto bg-surface px-6 py-5 font-serif text-[0.95rem] leading-relaxed", className)}>
      {blocks.map((block) => {
        const on = block.index >= from && block.index <= to;
        const pick = onPick && block.kind !== "page_break" ? { role: "button", tabIndex: 0, onClick: () => onPick(block.index), onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(block.index); } } } : {};
        const shell = cn("-mx-3 border-l-[3px] border-transparent px-3 py-1", on && "border-navy bg-navy-soft/70", onPick && "hover:bg-canvas", onPick && on && "hover:bg-navy-soft");
        if (block.kind === "page_break") {
          return <div key={block.index} data-index={block.index} className="my-3 flex items-center gap-3 font-sans text-2xs text-ink-3"><span className="h-px flex-1 bg-line" />Page {block.page}<span className="h-px flex-1 bg-line" /></div>;
        }
        if (block.kind === "table") {
          return (
            <div key={block.index} data-index={block.index} className={shell} {...pick}>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse font-sans text-xs leading-snug">
                  <tbody>{block.rows?.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j} className="whitespace-pre-line border border-line px-2 py-1 align-top">{cell}</td>)}</tr>)}</tbody>
                </table>
              </div>
            </div>
          );
        }
        const label = block.label && <span className="mr-2 tabular">{block.label}</span>;
        return (
          <div key={block.index} data-index={block.index} className={cn(shell, block.kind === "heading" && "pt-3 text-lg font-semibold", block.kind === "list_item" && "pl-7", block.bold && "font-semibold")} style={block.kind === "list_item" ? { paddingLeft: `${1.75 + (block.level ?? 0) * 1.25}rem` } : undefined} {...pick}>
            {label}
            {block.text}
          </div>
        );
      })}
    </div>
  );
}
