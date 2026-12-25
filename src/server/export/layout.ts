import type { Inline, TableBlock } from "@/lib/types";
import { VERIFY_PATTERN } from "@/lib/verify";

const NUMERIC = /^(?:[-–(]?\s?(?:US)?[$€£]?\s?\d[\d,]*(?:\.\d+)?\s?(?:%|bps|x|[MBK]|mm|bn|million|billion)?\)?|[-–—]|n\/a)$/i;
export const isNumericCell = (s: string): boolean => NUMERIC.test(s.trim());

/** Which columns hold numbers, and how wide each column should be as a share of the table. */
export function tableLayout(table: TableBlock): { numeric: boolean[]; shares: number[] } {
  const body = table.header ? table.rows.slice(1) : table.rows;
  const columns = table.rows[0]?.length ?? 1;
  const numeric = Array.from({ length: columns }, (_, c) => {
    const cells = body.map((r) => r[c]!.trim()).filter(Boolean);
    return cells.some((s) => /\d/.test(s)) && cells.every(isNumericCell);
  });
  const cellsOf = (c: number) => table.rows.map((r) => r[c] ?? "");
  // The least a column needs so its longest word stays whole, padding included, on a page that fits about 90 characters.
  const floors = Array.from({ length: columns }, (_, c) => (Math.max(...cellsOf(c).flatMap((s) => s.split(/[\s/-]+/).map((w) => w.length))) * 1.25 + 4) / 90);
  const weights = Array.from({ length: columns }, (_, c) => Math.max(8, Math.min(42, Math.max(...cellsOf(c).flatMap((s) => s.split("\n").map((l) => l.length)))), floors[c]! * 90));
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  if (sum(floors) >= 1) return { numeric, shares: floors.map((f) => f / sum(floors)) };
  // Share the page by weight, but hold any column that would fall below its floor.
  const held = new Set<number>();
  for (;;) {
    const free = 1 - sum(floors.filter((_, c) => held.has(c)));
    const total = sum(weights.filter((_, c) => !held.has(c)));
    const shares = weights.map((w, c) => (held.has(c) ? floors[c]! : (w / total) * free));
    const short = shares.findIndex((s, c) => !held.has(c) && s < floors[c]! - 1e-9);
    if (short < 0) return { numeric, shares };
    held.add(short);
  }
}

/** Splits text so [VERIFY: …] markers can be highlighted. */
export function splitMarkers(text: string): { text: string; marker: boolean }[] {
  const out: { text: string; marker: boolean }[] = [];
  let last = 0;
  for (const m of text.matchAll(VERIFY_PATTERN)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), marker: false });
    out.push({ text: m[0], marker: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), marker: false });
  return out;
}
export const markRuns = (runs: Inline[]): (Inline & { marker: boolean })[] => runs.flatMap((r) => splitMarkers(r.text).map((s) => ({ ...r, ...s })));

export function reviewLine(r: { status: string; assignee: string; matches: { scorePct: number; source: string; vintage: string; preliminary: boolean }[]; noStrongMatch: boolean; overLimit: string }): string[] {
  const top = r.matches[0];
  return [
    `Status: ${r.status}${r.assignee ? `, assigned to ${r.assignee}` : ""}`,
    top ? `Top match: ${top.scorePct}%${top.preliminary ? " (preliminary)" : ""}, ${top.source}, ${top.vintage}` : "Top match: none found",
    ...(r.noStrongMatch ? ["No strong prior match"] : []),
    ...(r.overLimit ? [`Over limit: ${r.overLimit}`] : []),
  ];
}
