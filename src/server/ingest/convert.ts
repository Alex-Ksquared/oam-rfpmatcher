import { markdownToBlocks, normalizeTable, parseInline } from "@/lib/blocks";
import type { Block, SourceBlock } from "@/lib/types";

/** The first row is a header when it is fully labelled and holds no figures. */
export function looksLikeHeader(rows: string[][]): boolean {
  const [head, ...rest] = rows;
  if (!head || !rest.length) return false;
  return head.every((c, i) => (c.trim() || (i === 0 && rows.length > 2)) && !/^[$€£(-]?\d[\d,.%)]*$/.test(c.trim()) && c.length < 90);
}
export function tableBlock(rows: string[][]): Block {
  return normalizeTable(rows.map((r) => r.map((c) => c.trim())), looksLikeHeader(rows));
}
/** Escapes characters that would be read as emphasis, so source text survives unchanged. */
const verbatim = (s: string) => s.replace(/([\\*])/g, "\\$1").replace(/(^|[\s(])_(?=\S)/g, "$1\\_");

/** Turns part of the source stream into an answer, keeping lists, emphasis and tables. */
export function sourceToBlocks(source: SourceBlock[]): Block[] {
  const out: Block[] = [];
  for (const b of source) {
    if (b.kind === "page_break" || (!b.text.trim() && !b.rows)) continue;
    if (b.kind === "table") { out.push(tableBlock(b.rows!)); continue; }
    const runs = b.runs?.length ? b.runs : parseInline(verbatim(b.text));
    if (b.kind === "list_item") {
      const ordered = !!b.ordered && !!b.label;
      const last = out.at(-1);
      const item = { level: b.level ?? 0, runs };
      if (last?.type === "list" && (item.level > 0 || last.ordered === ordered)) last.items.push(item);
      else out.push({ type: "list", ordered, items: [{ ...item, level: 0 }] });
    } else out.push({ type: "paragraph", runs });
  }
  return out;
}

/** Table cells arrive as plain text with line breaks and list labels. */
export function cellToBlocks(cell: string): Block[] {
  const text = cell.split("\n").map((l) => l.trim()).filter(Boolean)
    .map((l) => (/^\|.*\|$/.test(l) ? l : /^[•▪◦‣·●]\s*/.test(l) ? `- ${verbatim(l.replace(/^[•▪◦‣·●]\s*/, ""))}` : verbatim(l)));
  // Consecutive table or list lines stay together. Everything else is its own paragraph.
  const joined = text.reduce((s, l, i) => {
    if (!i) return l;
    const kind = (x: string) => (x.startsWith("|") ? "t" : /^(-|\d+[.)])\s/.test(x) ? "l" : "p");
    const same = kind(l) !== "p" && kind(l) === kind(text[i - 1]!);
    return `${s}${same ? "\n" : "\n\n"}${l}`;
  }, "").replace(/(^|\n\n)(\|.*\|)\n(?!\|\s*---)/g, (_, a: string, row: string) => `${a}${row}\n|${" --- |".repeat(row.split("|").length - 2)}\n`);
  return markdownToBlocks(joined);
}
