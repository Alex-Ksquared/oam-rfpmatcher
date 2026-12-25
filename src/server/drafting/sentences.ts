import { blocksToText, parseInline } from "@/lib/blocks";
import type { Block } from "@/lib/types";

import { countWords } from "@/lib/text";

const ABBR = /(?:\b(?:Inc|Ltd|LLC|Co|Corp|Mr|Ms|Mrs|Dr|vs|e\.g|i\.e|etc|No|U\.S|U\.K|St|Jr|Sr|approx|Sec)\.)$/i;

/** Splits prose into sentences, leaving [VERIFY: …] markers and common abbreviations intact. */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  let start = 0, depth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === "[") depth++;
    else if (ch === "]") depth = Math.max(0, depth - 1);
    else if (/[.!?]/.test(ch) && depth === 0 && /^["')\]\u201D]*(?:\s+["'(\[\u201C]?[\p{Lu}\p{N}]|\s*$)/u.test(text.slice(i + 1, i + 8)) && !ABBR.test(text.slice(Math.max(0, i - 8), i + 1))) {
      let end = i + 1;
      while (/["')\u201D]/.test(text[end] ?? "")) end++;
      out.push(text.slice(start, end).trim());
      start = end;
    }
  }
  const rest = text.slice(start).trim();
  if (rest) out.push(rest);
  return out.filter((s) => countWords(s) > 0);
}

/** Turns a question into a short noun phrase: "Describe how your universe is screened." → "how the Firm's universe is screened". */
export function request(question: string): string {
  // A yes-or-no question has no topic to name, only an answer to give.
  if (/^(?:does|do|is|are|has|have|will|would|can|did)\b/i.test(question.trim())) return "Yes or No, with an explanation where needed";
  const core = question.split(/(?<=[?.])\s/)[0]!.trim().replace(/[?.;:]+$/, "").replace(/^(?:please\s+)?(?:describe|provide|explain|list|discuss|state|identify|detail|outline|attach|give)\s+(?:in detail\s+)?/i, "").replace(/^any\s+/i, "")
    .replace(/\b(?:your firm|the firm)'s\b/gi, "the Firm's").replace(/\b(?:your|the) firm\b/gi, "the Firm").replace(/\byour\b/gi, "the Firm's").replace(/\bdo you\b/gi, "the Firm does").replace(/\byou\b/gi, "the Firm");
  const words = core.split(/\s+/);
  const text = words.slice(0, 22).join(" ").replace(/,$/, "") + (words.length > 22 ? "…" : "");
  return /^(?:[A-Z]{2}|Form ADV)/.test(text) ? text : text.charAt(0).toLowerCase() + text.slice(1);
}

/** Notes to colleagues that past answers sometimes carry. They go to the reviewer, never into an answer. */
const INTERNAL = /^sample data\b|\bcanonical firm facts\b|^(?:please )?(?:confirm|verify|check|update|replace|do not reuse|do not copy)\b|\b(?:must|should|needs? to) (?:confirm|answer|provide|review|update|approve|supply)\b[^.]{0,60}\b(?:this (?:answer|question|response)|submission|ownership change|\[(?:VERIFY|EXAMPLE))|^if there (?:was|were) (?:a|any) change|\bmust be (?:confirmed|updated|verified|refreshed)\b|\bbefore (?:this answer is used|each submission|submission)\b/i;
/** Separates those notes from the answer. A lettered part that was only a note keeps its letter and gets `marker`. */
export function stripDirections(blocks: Block[], marker: string): { blocks: Block[]; directions: string[] } {
  const directions: string[] = [];
  const kept = blocks.flatMap((b): Block[] => {
    if (b.type !== "paragraph") return [b];
    const text = blocksToText([b]), label = /^\([a-z0-9]{1,4}\)\s+/i.exec(text)?.[0] ?? "";
    const all = splitSentences(text.slice(label.length)), notes = all.filter(isDirection);
    if (!notes.length) return [b];
    directions.push(...notes.map((n) => n.replace(/^\[EXAMPLE \/ VERIFY\]\s*/, "")));
    const rest = all.filter((s) => !isDirection(s)).join(" ") || (label && marker);
    return rest ? [{ type: "paragraph", runs: parseInline(label + rest) }] : [];
  });
  return { blocks: kept, directions };
}
const isDirection = (s: string) => INTERNAL.test(s.replace(/^\[EXAMPLE \/ VERIFY\]\s*/, ""));
