import type { SourceBlock } from "@/lib/types";
import { parseLabel } from "./labels";

const isRow = (l: string) => /^\s*\|.*\|\s*$/.test(l) || (l.match(/\t/g)?.length ?? 0) >= 1 && !/^\s*\S{1,8}\t/.test(l);
const isRule = (l: string) => /^\s*\|?[\s:|+-]*-{3,}[\s:|+-]*$/.test(l) && l.includes("|");
const cells = (l: string) => (l.includes("|") ? l.trim().replace(/^\||\|$/g, "").split("|") : l.split("\t")).map((c) => c.trim());

/** Pasted text. Blank lines separate paragraphs, and hard-wrapped lines are joined. */
export function parseText(input: string): { blocks: SourceBlock[]; warnings: string[] } {
  const text = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").replace(/\u00A0/g, " ");
  const blocks: SourceBlock[] = [];
  let page = 1;
  const paged = text.includes("\f");
  const push = (b: Omit<SourceBlock, "index">) => blocks.push({ index: blocks.length, ...b, ...(paged && { page }) });
  let para: string[] = [];
  const flush = () => {
    if (!para.length) return;
    const joined = para.join(" ").replace(/[ \t]+/g, " ").trim();
    const indent = /^\s*/.exec(para[0]!)![0].replace(/\t/g, "    ").length;
    para = [];
    const markdown = /^(#{1,6})\s+(.*)$/.exec(joined);
    if (markdown) return push({ kind: "heading", level: markdown[1]!.length, text: markdown[2]!.replace(/\*\*/g, "") });
    const bold = /^\*\*(.+)\*\*$/.exec(joined);
    const content = bold ? bold[1]! : joined;
    const { label, rest } = parseLabel(content);
    if (label?.type === "bullet" && rest) return push({ kind: "list_item", level: Math.min(4, Math.floor(indent / 2)), label: "•", ordered: false, text: rest });
    push({ kind: "paragraph", text: content, ...(bold && { bold: true }) });
  };
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i]!;
    while (line.includes("\f")) { flush(); page++; push({ kind: "page_break", text: "" }); line = line.replace("\f", ""); }
    if (!line.trim()) { flush(); continue; }
    if (isRow(line) && i + 1 < lines.length && (isRow(lines[i + 1]!) || isRule(lines[i + 1]!))) {
      flush();
      const rows: string[][] = [];
      for (; i < lines.length && (isRow(lines[i]!) || isRule(lines[i]!)); i++) if (!isRule(lines[i]!)) rows.push(cells(lines[i]!));
      i--;
      const width = Math.max(...rows.map((r) => r.length));
      const even = rows.map((r) => Array.from({ length: width }, (_, k) => r[k] ?? ""));
      push({ kind: "table", rows: even, text: even.map((r) => r.join(" | ")).join("\n") });
      continue;
    }
    if (/^\s*[-=_*]{4,}\s*$/.test(line)) { flush(); continue; }
    const prev = para.at(-1);
    const starts = parseLabel(line).label || /^#{1,6}\s/.test(line);
    // Without blank lines between paragraphs, a short or finished line ends its paragraph.
    if (prev && (starts || ((prev.length < 55 || /[.?!:]["')\]]?\s*$/.test(prev)) && !/^\s*[a-z(,;]/.test(line)))) flush();
    para.push(line);
  }
  flush();
  return { blocks, warnings: [] };
}
