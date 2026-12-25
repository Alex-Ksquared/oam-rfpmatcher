import { diffWordsWithSpace } from "diff";

/** Word-level comparison. Removed text is struck through and added text is underlined, so it reads without color. */
export function TextDiff({ before, after }: { before: string; after: string }) {
  const parts = diffWordsWithSpace(before, after);
  if (parts.every((p) => !p.added && !p.removed)) return <p className="text-ink-3">No change</p>;
  return (
    <p className="whitespace-pre-wrap leading-relaxed">
      {parts.map((p, i) => p.added ? <ins key={i} className="bg-strong-soft text-strong underline decoration-1">{p.value}</ins> : p.removed ? <del key={i} className="bg-danger-soft text-danger">{p.value}</del> : <span key={i}>{p.value}</span>)}
    </p>
  );
}
