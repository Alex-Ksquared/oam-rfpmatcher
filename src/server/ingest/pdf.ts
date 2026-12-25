import "server-only";
import type { SourceBlock } from "@/lib/types";
import { unreadable } from "./errors";
import { parseLabel } from "./labels";

type Rect = { x0: number; y0: number; x1: number; y1: number };
type Item = { text: string; x: number; y: number; w: number; size: number; bold: boolean };
type Segment = { text: string; x: number; end: number };
type Line = { page: number; y: number; x: number; end: number; size: number; bold: boolean; text: string; segments: Segment[]; shaded: boolean };
type Table = { page: number; box: Rect; rows: string[][] };
type PageData = { number: number; width: number; height: number; lines: Line[]; tables: Table[] };
type Matrix = [number, number, number, number, number, number];

const MAX_PAGES = 1500;
const compose = (m: Matrix, n: Matrix): Matrix => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];

/** Reads text with positions, using ruling lines to rebuild tables. Coordinates are flipped so y grows down the page. */
export async function parsePdf(bytes: Uint8Array): Promise<{ blocks: SourceBlock[]; warnings: string[]; title?: string }> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), fontExtraProperties: true, useSystemFonts: false, verbosity: 0 });
  let doc: Awaited<typeof task.promise>;
  try {
    doc = await task.promise;
  } catch (error) {
    throw unreadable((error as Error).name === "PasswordException" ? "This PDF is password-protected. Remove the password and upload it again." : "This PDF is damaged and could not be read.");
  }
  try {
    if (doc.numPages > MAX_PAGES) throw unreadable(`This PDF has ${doc.numPages} pages. The limit is ${MAX_PAGES}.`);
    const pages: PageData[] = [];
    const empty: number[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const { width, height } = page.getViewport({ scale: 1 });
      const [vx, vy] = page.view as [number, number, number, number];
      const ops = await page.getOperatorList();
      const { rules, fills } = readShapes(ops as unknown as OpList, pdfjs.OPS as unknown as Record<string, number>, height, vx, vy);
      const content = await page.getTextContent();
      const items: Item[] = [];
      for (const raw of content.items) {
        if (!("str" in raw) || !raw.str.trim()) continue;
        const [a, b, c, d, e, f] = raw.transform as Matrix;
        if (Math.abs(b) > Math.abs(a)) continue; // Rotated text such as margin stamps
        const font = page.commonObjs.has(raw.fontName) ? (page.commonObjs.get(raw.fontName) as { name?: string; bold?: boolean; black?: boolean } | null) : null;
        items.push({ text: raw.str, x: e - vx, y: height - (f - vy), w: raw.width, size: Math.hypot(c, d) || Math.hypot(a, b), bold: !!(font?.bold || font?.black || /bold|black|heavy|semibold|demi/i.test(font?.name ?? "")) });
      }
      if (!items.length) empty.push(n);
      const tables = latticeTables(rules, items, n);
      const outside = items.filter((i) => !tables.some((t) => inside(i, t.box)));
      pages.push({ number: n, width, height, lines: toLines(outside, n, fills), tables });
      page.cleanup();
    }
    const warnings: string[] = [];
    if (empty.length === doc.numPages) throw unreadable("This PDF has no readable text. It looks like a scan. Run text recognition (OCR) on it, or upload the Word version.");
    if (empty.length) warnings.push(`No text was found on page${empty.length > 1 ? "s" : ""} ${empty.join(", ")}. ${empty.length > 1 ? "They" : "It"} may be scanned.`);
    warnings.push(...removeRunningText(pages));
    const meta = (await doc.getMetadata().catch(() => null))?.info as { Title?: string } | undefined;
    return { blocks: toBlocks(pages), warnings, title: meta?.Title?.trim() || undefined };
  } finally {
    await task.destroy();
  }
}

type OpList = { fnArray: number[]; argsArray: unknown[] };
function readShapes(ops: OpList, OPS: Record<string, number>, height: number, vx: number, vy: number): { rules: Rect[]; fills: Rect[] } {
  const rules: Rect[] = [], fills: Rect[] = [];
  let m: Matrix = [1, 0, 0, 1, 0, 0], color = "#000000";
  const stack: [Matrix, string][] = [];
  const paints = new Set([OPS.fill, OPS.eoFill, OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  const strokes = new Set([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  ops.fnArray.forEach((fn, i) => {
    const args = ops.argsArray[i] as unknown[] | null;
    if (fn === OPS.save) stack.push([m, color]);
    else if (fn === OPS.restore) { const top = stack.pop(); if (top) [m, color] = top; }
    else if (fn === OPS.transform) m = compose(m, Array.from(args as number[]) as Matrix);
    else if (fn === OPS.paintFormXObjectBegin) { stack.push([m, color]); if (args?.[0]) m = compose(m, Array.from(args[0] as number[]) as Matrix); }
    else if (fn === OPS.paintFormXObjectEnd) { const top = stack.pop(); if (top) [m, color] = top; }
    else if (fn === OPS.setFillRGBColor) color = String(args?.[0] ?? "");
    else if (fn === OPS.constructPath && paints.has(args?.[0] as number) && args?.[2]) {
      const b = Array.from(args[2] as ArrayLike<number>);
      if (b.length !== 4 || b.some((n) => !Number.isFinite(n))) return;
      const xs = [b[0]!, b[2]!].flatMap((x) => [b[1]!, b[3]!].map((y) => m[0] * x + m[2] * y + m[4] - vx));
      const ys = [b[0]!, b[2]!].flatMap((x) => [b[1]!, b[3]!].map((y) => height - (m[1] * x + m[3] * y + m[5] - vy)));
      const r = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
      const w = r.x1 - r.x0, h = r.y1 - r.y0;
      if (w > 1e4 || h > 1e4) return;
      if ((h <= 2.5 && w >= 6) || (w <= 2.5 && h >= 6)) rules.push(r);
      else if (strokes.has(args[0] as number) && w > 8 && h > 8) rules.push({ ...r, y1: r.y0 }, { ...r, y0: r.y1 }, { ...r, x1: r.x0 }, { ...r, x0: r.x1 });
      else if (w > 60 && h > 8 && !/^#f{6}$/i.test(color)) fills.push(r);
    }
  });
  return { rules, fills };
}

const inside = (i: Item, b: Rect) => { const cx = i.x + Math.min(i.w / 2, 4); return cx >= b.x0 - 1 && cx <= b.x1 + 1 && i.y >= b.y0 - 1 && i.y <= b.y1 + 2; };
function cluster(values: number[], tolerance = 3.5): number[] {
  const out: number[] = [];
  for (const v of [...values].sort((a, b) => a - b)) if (!out.length || v - out.at(-1)! > tolerance) out.push(v);
  return out;
}

function latticeTables(rules: Rect[], items: Item[], page: number): Table[] {
  // Rules that touch belong to the same grid.
  const groups: Rect[][] = [];
  const touches = (a: Rect, b: Rect) => a.x0 <= b.x1 + 3 && b.x0 <= a.x1 + 3 && a.y0 <= b.y1 + 3 && b.y0 <= a.y1 + 3;
  for (const rule of rules) {
    const hit = groups.filter((g) => g.some((r) => touches(r, rule)));
    const merged = [rule, ...hit.flat()];
    for (const g of hit) groups.splice(groups.indexOf(g), 1);
    groups.push(merged);
  }
  const tables: Table[] = [];
  for (const g of groups) {
    const vertical = g.filter((r) => r.y1 - r.y0 > r.x1 - r.x0), horizontal = g.filter((r) => r.x1 - r.x0 >= r.y1 - r.y0);
    const xs = cluster(vertical.map((r) => (r.x0 + r.x1) / 2)), ys = cluster(horizontal.map((r) => (r.y0 + r.y1) / 2));
    if (xs.length < 3 || ys.length < 2) continue;
    const box = { x0: xs[0]!, x1: xs.at(-1)!, y0: ys[0]!, y1: ys.at(-1)! };
    const grid = Array.from({ length: ys.length - 1 }, () => Array.from({ length: xs.length - 1 }, () => [] as Item[]));
    for (const item of items) {
      if (!inside(item, box)) continue;
      const cx = item.x + Math.min(item.w / 2, 4), cy = item.y - item.size * 0.3;
      const col = Math.max(0, xs.findLastIndex((x) => x <= cx + 1)), row = Math.max(0, ys.findLastIndex((y) => y <= cy + 1));
      grid[Math.min(row, grid.length - 1)]![Math.min(col, xs.length - 2)]!.push(item);
    }
    const rows = grid.map((r) => r.map((cell, c) => cellText(cell, page, xs[c + 1]! - xs[c]!)));
    if (rows.some((r) => r.some(Boolean))) tables.push({ page, box, rows });
  }
  return tables.sort((a, b) => a.box.y0 - b.box.y0);
}
function cellText(items: Item[], page: number, width: number): string {
  const lines = toLines(items, page, []);
  return lines.reduce((out, line, i) => {
    if (!i) return line.text;
    const prev = lines[i - 1]!;
    const wrapped = prev.end - prev.x > width * 0.62 && !parseLabel(line.text).label && line.y - prev.y < line.size * 1.75;
    return `${out}${wrapped ? " " : "\n"}${line.text}`;
  }, "");
}

function toLines(items: Item[], page: number, fills: Rect[]): Line[] {
  const rows: Item[][] = [];
  for (const item of [...items].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const row = rows.at(-1);
    if (row && Math.abs(row[0]!.y - item.y) <= Math.max(2, Math.min(row[0]!.size, item.size) * 0.4)) row.push(item);
    else rows.push([item]);
  }
  return rows.map((row) => {
    row.sort((a, b) => a.x - b.x);
    const segments: Segment[] = [];
    for (const item of row) {
      const last = segments.at(-1);
      const gap = last ? item.x - last.end : 0;
      const text = item.text.replace(/\s+/g, " ");
      if (last && gap < item.size * 1.6) {
        const space = gap > item.size * 0.12 && !last.text.endsWith(" ") && !text.startsWith(" ");
        last.text += (space ? " " : "") + text;
        last.end = item.x + item.w;
      } else segments.push({ text, x: item.x, end: item.x + item.w });
    }
    for (const s of segments) s.text = s.text.trim();
    const chars = row.reduce((n, i) => n + i.text.length, 0);
    const boldChars = row.reduce((n, i) => n + (i.bold ? i.text.length : 0), 0);
    const y = Math.max(...row.map((i) => i.y)), size = Math.max(...row.map((i) => i.size)), x = row[0]!.x;
    return { page, y, x, end: segments.at(-1)!.end, size, bold: boldChars > chars * 0.85, segments, text: segments.map((s) => s.text).join(" ").trim(), shaded: fills.some((f) => x >= f.x0 - 1 && x <= f.x1 && y - size * 0.4 >= f.y0 && y - size * 0.4 <= f.y1) };
  }).filter((l) => l.text);
}

/** Drops headers, footers and page numbers that repeat across pages. Changes `pages` and reports what went. */
function removeRunningText(pages: PageData[]): string[] {
  if (pages.length < 2) return [];
  const key = (l: Line, h: number) => `${l.y < h / 2 ? "t" : "b"}:${l.text.replace(/\d+/g, "#").toLowerCase()}`;
  const edge = (l: Line, p: PageData) => l.y < p.height * 0.095 || l.y > p.height * 0.915;
  const seen = new Map<string, number>();
  for (const p of pages) for (const k of new Set(p.lines.filter((l) => edge(l, p)).map((l) => key(l, p.height)))) seen.set(k, (seen.get(k) ?? 0) + 1);
  const threshold = Math.max(2, Math.ceil(pages.length * 0.4));
  const removed = new Set<string>();
  for (const p of pages) {
    p.lines = p.lines.filter((l) => {
      if (!edge(l, p) || !((seen.get(key(l, p.height)) ?? 0) >= threshold || /^(?:page\s*)?\d+(?:\s*(?:of|\/)\s*\d+)?$/i.test(l.text))) return true;
      if (!/^(?:page\s*)?\d+(?:\s*(?:of|\/)\s*\d+)?$/i.test(l.text)) removed.add(l.text.replace(/\s*\bpage\s*\d+(?:\s*of\s*\d+)?/i, "").trim());
      return false;
    });
  }
  const list = [...removed].filter(Boolean);
  return list.length ? [`Left out repeated page headers and footers: ${list.slice(0, 4).map((s) => `“${s}”`).join(", ")}${list.length > 4 ? ` and ${list.length - 4} more` : ""}.`] : [];
}

/** Aligned columns with no ruling lines: three or more consecutive lines that share column starts. */
function alignedTable(lines: Line[], from: number): { rows: string[][]; until: number } | null {
  const isLabelled = (l: Line) => l.segments.length === 2 && !!parseLabel(l.segments[0]!.text).label && !parseLabel(l.segments[0]!.text).rest;
  const first = lines[from]!;
  if (first.segments.length < 2 || isLabelled(first)) return null;
  const starts = first.segments.map((s) => s.x);
  const rows: string[][] = [];
  let i = from;
  for (; i < lines.length; i++) {
    const l = lines[i]!;
    if (l.page !== first.page || (i > from && l.y - lines[i - 1]!.y > l.size * 2.6) || isLabelled(l)) break;
    const cols = l.segments.map((s) => starts.findIndex((x, c) => Math.abs(x - s.x) < 7 || (s.x > x && s.x < (starts[c + 1] ?? Infinity) - 4 && l.segments.length === starts.length)));
    if (cols.some((c) => c < 0) || (l.segments.length === 1 && cols[0] === 0 && l.end > (starts[1] ?? 0))) break;
    const row = starts.map(() => "");
    l.segments.forEach((s, k) => { row[cols[k]!] = `${row[cols[k]!]} ${s.text}`.trim(); });
    rows.push(row);
  }
  return rows.filter((r) => r.filter(Boolean).length > 1).length >= 3 ? { rows, until: i } : null;
}

function toBlocks(pages: PageData[]): SourceBlock[] {
  const blocks: SourceBlock[] = [];
  const all = pages.flatMap((p) => p.lines);
  const weights = new Map<number, number>();
  for (const l of all) { const s = Math.round(l.size * 2) / 2; weights.set(s, (weights.get(s) ?? 0) + l.text.length); }
  const body = [...weights].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 11;
  const gaps = all.flatMap((l, i) => { const n = all[i + 1]; return n && n.page === l.page && n.y > l.y && Math.abs(n.size - l.size) < 0.5 ? [(n.y - l.y) / l.size] : []; }).sort((a, b) => a - b);
  // Line spacing inside paragraphs is the smallest common gap.
  const leading = Math.min(2.2, Math.max(1.05, gaps[Math.floor(gaps.length * 0.25)] ?? 1.3));
  const headingSizes = cluster([...weights.keys()].filter((s) => s >= body * 1.12), 0.6).reverse();
  const push = (b: Omit<SourceBlock, "index">) => blocks.push({ index: blocks.length, ...b });

  let open: { lines: Line[]; block: Omit<SourceBlock, "index"> } | null = null;
  const close = () => {
    if (!open) return;
    const text = open.lines.reduce((s, l) => (s ? (/\w-$/.test(s) && /^(?!(?:and|or|to)\b)\w/.test(l.text) ? s + l.text : `${s} ${l.text}`) : l.text), "");
    const { label, rest } = parseLabel(text);
    if (label?.type === "bullet" && rest) push({ ...open.block, kind: "list_item", label: "•", ordered: false, level: 0, text: rest });
    else push({ ...open.block, text });
    open = null;
  };
  let previous: Line | null = null;
  for (const page of pages) {
    if (page.number > 1) {
      // Keep a sentence that runs over the page break in one paragraph.
      const next = page.lines[0];
      const last = open as { lines: Line[] } | null;
      if (last && !(next && !/[.?!:;]["')\]]?$/.test(last.lines.at(-1)!.text) && /^[a-z(]/.test(next.text) && Math.abs(next.size - last.lines[0]!.size) < 0.6 && !(page.tables[0] && page.tables[0].box.y0 < next.y))) close();
      if (!open) push({ kind: "page_break", text: "", page: page.number });
    }
    const tables = [...page.tables];
    const emitTable = (t: Table) => {
      close();
      const last = blocks.at(-1)?.kind === "page_break" ? blocks.at(-2) : blocks.at(-1);
      const repeatsHeader = last?.kind === "table" && last.rows?.[0]?.join("|") === t.rows[0]!.join("|");
      if (last?.kind === "table" && last.page === page.number - 1 && last.rows![0]!.length === t.rows[0]!.length && !page.lines.some((l) => l.y < t.box.y0) && (repeatsHeader || blocks.at(-1)?.kind === "page_break")) {
        const rows = [...last.rows!, ...(repeatsHeader ? t.rows.slice(1) : t.rows)];
        last.rows = rows; last.text = rows.map((r) => r.join(" | ")).join("\n");
      } else push({ kind: "table", rows: t.rows, text: t.rows.map((r) => r.join(" | ")).join("\n"), page: page.number });
      previous = null;
    };
    for (let i = 0; i < page.lines.length; i++) {
      const line = page.lines[i]!;
      while (tables[0] && tables[0].box.y0 < line.y) emitTable(tables.shift()!);
      const aligned = alignedTable(page.lines, i);
      if (aligned) { emitTable({ page: page.number, box: { x0: 0, x1: 0, y0: line.y, y1: line.y }, rows: aligned.rows }); i = aligned.until - 1; continue; }
      const { label } = parseLabel(line.text);
      const crossing = !!previous && previous.page !== line.page;
      const cont: boolean = !!open && !!previous && !label && Math.abs(line.size - previous.size) < 0.6 && line.bold === previous.bold && line.shaded === previous.shaded
        && (crossing || (line.y - previous.y) / line.size <= leading * 1.18)
        // A line that stopped well short of the margin ended its paragraph, unless the text plainly runs on.
        && (previous.end > page.width * 0.6 || /^[a-z(]/.test(line.text) || (line.size > body * 1.12 && !/[.?!]$/.test(previous.text)));
      if (cont) (open as unknown as { lines: Line[] }).lines.push(line);
      else {
        close();
        const rank = headingSizes.findIndex((s) => Math.abs(s - line.size) < 0.6);
        const heading = rank >= 0 && line.text.length < 160;
        open = { lines: [line], block: { kind: heading ? "heading" : "paragraph", text: "", page: page.number, ...(heading && { level: Math.min(6, rank + 1) }), ...(line.bold && { bold: true }), ...(line.shaded && { shaded: true }) } };
      }
      previous = line;
    }
    for (const t of tables) emitTable(t);
  }
  close();
  return blocks;
}
