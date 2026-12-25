import type { Block, Inline, ListBlock } from "./types";

export const text = (s: string): Inline[] => (s ? [{ text: s }] : []);
export const p = (s: string): Block => ({ type: "paragraph", runs: parseInline(s) });
export const plain = (runs: Inline[]): string => runs.map((r) => r.text).join("");

const same = (a: Inline, b: Inline) => !!a.bold === !!b.bold && !!a.italic === !!b.italic && !!a.underline === !!b.underline;
export function mergeRuns(runs: Inline[]): Inline[] {
  const out: Inline[] = [];
  for (const run of runs) {
    if (!run.text) continue;
    const last = out.at(-1);
    if (last && same(last, run)) last.text += run.text;
    else out.push({ ...run });
  }
  return out;
}

/** Parses **bold**, *italic*, _italic_ and backslash escapes. */
export function parseInline(s: string): Inline[] {
  const runs: Inline[] = [];
  let bold = false, italic = false, buffer = "";
  const flush = () => {
    if (buffer) runs.push({ text: buffer, ...(bold && { bold }), ...(italic && { italic }) });
    buffer = "";
  };
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (ch === "\\" && /[\\*_|[\]#-]/.test(s[i + 1] ?? "")) { buffer += s[++i]; continue; }
    if (ch === "*" && s[i + 1] === "*" && (bold || s.indexOf("**", i + 2) > i + 2)) { flush(); bold = !bold; i++; continue; }
    if (ch === "*" || ch === "_") {
      const prev = s[i - 1] ?? " ", next = s[i + 1] ?? " ";
      const opens = !italic && /[\s([{"'*]/.test(prev) && /\S/.test(next) && closes(s, i + 1, ch);
      const ends = italic && /\S/.test(prev) && !/\w/.test(next);
      if (opens || ends) { flush(); italic = !italic; continue; }
    }
    buffer += ch;
  }
  flush();
  return mergeRuns(runs);
}
function closes(s: string, from: number, ch: string): boolean {
  for (let i = from; i < s.length; i++) {
    if (s[i] === ch && s[i - 1] !== "\\" && /\S/.test(s[i - 1] ?? " ") && !/\w/.test(s[i + 1] ?? " ")) return true;
  }
  return false;
}

const escapeInline = (s: string) => s.replace(/([\\*])/g, "\\$1").replace(/(^|[\s(])_(?=\S)/g, "$1\\_");
function inlineToMarkdown(runs: Inline[]): string {
  return mergeRuns(runs).map((r) => {
    const mark = r.bold && r.italic ? ["***", "***"] : r.bold ? ["**", "**"] : r.italic ? ["*", "*"] : ["", ""];
    if (!mark[0]) return escapeInline(r.text);
    const [, lead, core, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(r.text)!;
    return core ? `${lead}${mark[0]}${escapeInline(core)}${mark[1]}${trail}` : r.text;
  }).join("");
}

export function blocksToMarkdown(blocks: Block[]): string {
  return blocks.map((b) => {
    if (b.type === "paragraph") return inlineToMarkdown(b.runs).replace(/^(\d+)([.)])(?=\s)/, "$1\\$2").replace(/^([-#>])(?=\s)/, "\\$1");
    if (b.type === "list") {
      const counters: number[] = [];
      return b.items.map((item) => {
        counters.length = item.level + 1;
        counters[item.level] = (counters[item.level] ?? 0) + 1;
        return `${"   ".repeat(item.level)}${b.ordered ? `${counters[item.level]}.` : "-"} ${inlineToMarkdown(item.runs)}`;
      }).join("\n");
    }
    const cell = (c: string) => c.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\s*\n\s*/g, "<br>");
    const width = Math.max(1, ...b.rows.map((r) => r.length));
    const row = (r: string[]) => `| ${Array.from({ length: width }, (_, i) => cell(r[i] ?? "")).join(" | ")} |`;
    const head = b.header ? row(b.rows[0] ?? []) : row([]);
    return [...(b.caption ? [`${b.caption}\n`] : []), head, `|${" --- |".repeat(width)}`, ...b.rows.slice(b.header ? 1 : 0).map(row)].join("\n");
  }).join("\n\n");
}

const splitRow = (line: string) =>
  line.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "").split(/(?<!\\)\|/).map((c) => c.trim().replace(/<br\s*\/?>/gi, "\n").replace(/\\([\\|])/g, "$1"));

export function markdownToBlocks(markdown: string): Block[] {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ type: "paragraph", runs: parseInline(para.join(" ").replace(/^(\d+)\\([.)])/, "$1$2")) });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (!line.trim()) { flush(); continue; }
    if (/^\s*\|/.test(line) && /^\s*\|?[\s:|-]*-[\s:|-]*$/.test(lines[i + 1] ?? "")) {
      flush();
      const head = splitRow(line);
      const rows: string[][] = [];
      for (i += 2; i < lines.length && /^\s*\|/.test(lines[i]!); i++) rows.push(splitRow(lines[i]!));
      i--;
      const header = head.some(Boolean);
      blocks.push(normalizeTable(header ? [head, ...rows] : rows, header));
      continue;
    }
    const item = /^(\s*)([-*•]|\d+[.)])\s+(.*)$/.exec(line);
    if (item) {
      flush();
      const ordered = /\d/.test(item[2]!);
      const indent = item[1]!.replace(/\t/g, "   ").length;
      const level = indent < 2 ? 0 : Math.min(4, Math.max(1, Math.round(indent / 3)));
      const last = blocks.at(-1);
      const entry = { level, runs: parseInline(item[3]!) };
      if (last?.type === "list" && lines[i - 1]?.trim() && (level > 0 || last.ordered === ordered)) last.items.push(entry);
      else blocks.push({ type: "list", ordered, items: [{ ...entry, level: 0 }] });
      continue;
    }
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (heading) { flush(); blocks.push({ type: "paragraph", runs: parseInline(heading[1]!).map((r) => ({ ...r, bold: true })) }); continue; }
    const last = blocks.at(-1);
    if (/^\s{2,}\S/.test(line) && !para.length && last?.type === "list" && lines[i - 1]?.trim()) {
      const tail = last.items.at(-1)!;
      tail.runs = mergeRuns([...tail.runs, { text: " " }, ...parseInline(line.trim())]);
      continue;
    }
    para.push(line.trim());
  }
  flush();
  return blocks;
}

export function normalizeTable(rows: string[][], header: boolean, caption?: string): Block {
  const width = Math.max(1, ...rows.map((r) => r.length));
  return { type: "table", header, rows: rows.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? "")), ...(caption && { caption }) };
}

/** Plain text used for counting, comparison and Excel cells. */
export function blocksToText(blocks: Block[]): string {
  return blocks.map((b) => {
    if (b.type === "paragraph") return plain(b.runs);
    if (b.type === "list") return listLabels(b).map((label, i) => `${"  ".repeat(b.items[i]!.level)}${label} ${plain(b.items[i]!.runs)}`).join("\n");
    return b.rows.map((r) => r.map((c) => c.replace(/\n/g, " ")).join(" | ")).join("\n");
  }).join("\n\n");
}

/** Text without list numbers, so "1." is not counted as a word. */
export function blocksToCountableText(blocks: Block[]): string {
  return blocks.flatMap((b) => b.type === "paragraph" ? [plain(b.runs)] : b.type === "list" ? b.items.map((i) => plain(i.runs)) : b.rows.map((r) => r.filter(Boolean).join("; "))).join("\n");
}

export function listLabels(list: ListBlock): string[] {
  const counters: number[] = [];
  return list.items.map(({ level }) => {
    counters.length = level + 1;
    counters[level] = (counters[level] ?? 0) + 1;
    if (!list.ordered) return "•";
    const n = counters[level]!;
    return level % 3 === 1 ? `${String.fromCharCode(97 + ((n - 1) % 26))}.` : `${n}.`;
  });
}

export const isEmpty = (blocks: Block[]): boolean => !blocksToText(blocks).replace(/[|\s•]/g, "");

/** Applies `fn` to every text run and table cell. */
export function mapText(blocks: Block[], fn: (s: string) => string): Block[] {
  const runs = (rs: Inline[]) => rs.map((r) => ({ ...r, text: fn(r.text) }));
  return blocks.map((b) =>
    b.type === "paragraph" ? { ...b, runs: runs(b.runs) }
    : b.type === "list" ? { ...b, items: b.items.map((i) => ({ ...i, runs: runs(i.runs) })) }
    : { ...b, rows: b.rows.map((r) => r.map(fn)) });
}
