export type LabelType = "decimal" | "roman" | "upper" | "q" | "lower" | "lower_roman" | "bullet" | "compound" | "section_word";
export type Label = { raw: string; type: LabelType; /** Label without its closing punctuation, as stored in question_number. */ number: string; depth: number; /** Last counter as an integer, for sequence checks. */ ordinal: number; prefix: string };

const ROMAN: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100 };
export function romanToInt(s: string): number {
  let total = 0;
  const n = [...s.toLowerCase()].map((c) => ROMAN[c] ?? 0);
  n.forEach((v, i) => { total += v < (n[i + 1] ?? 0) ? -v : v; });
  return total;
}
export function toRoman(n: number): string {
  const table: [number, string][] = [[100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
  let out = "";
  for (const [v, s] of table) while (n >= v) { out += s; n -= v; }
  return out;
}
const isRoman = (s: string) => /^[ivxlc]+$/i.test(s) && toRoman(romanToInt(s)) === s.toLowerCase();
const letter = (s: string) => s.toLowerCase().charCodeAt(0) - 96;
const strip = (s: string) => s.trim().replace(/[.:]+$/, "");

const RULES: [RegExp, (m: RegExpExecArray) => Omit<Label, "raw"> | null][] = [
  // Q12, Q.12:, Question 12
  [/^(?:Q\.?\s?|Question\s+(?:No\.?\s*)?)(\d+(?:\.\d+)*)(\([a-z]\))?\s*[.:)]?(?=\s|$)/i, (m) => ({ type: "q", number: strip(m[0]), depth: m[1]!.split(".").length, ordinal: Number(m[1]!.split(".").at(-1)), prefix: m[1]!.split(".").slice(0, -1).join(".") })],
  // Section 3:, Part A., Module II
  [/^(?:Section|Part|Module|Appendix|Schedule|Attachment|Exhibit)\s+([A-Z]|\d+|[IVXLC]+)\s*[.:)\u2013\u2014-]?(?=\s|$)/i, (m) => ({ type: "section_word", number: strip(m[0]), depth: 1, ordinal: /^\d+$/.test(m[1]!) ? Number(m[1]) : isRoman(m[1]!) ? romanToInt(m[1]!) : letter(m[1]!), prefix: "" })],
  // 2.3(a), 4(b)
  [/^(\d+(?:\.\d+)*)\s?\(([a-z]{1,4})\)[.:]?(?=\s|$)/i, (m) => ({ type: "compound", number: strip(m[0]), depth: m[1]!.split(".").length + 1, ordinal: letter(m[2]!), prefix: m[1]! })],
  // IV.7, A.1, A1., IV-7
  [/^([IVXLC]+|[A-Z])([.-]?)(\d+(?:\.\d+)*)[.:)]?(?=\s|$)/, (m) => ({ type: "decimal", number: strip(m[0]).replace(/\)$/, ")"), depth: m[3]!.split(".").length + 1, ordinal: Number(m[3]!.split(".").at(-1)), prefix: [m[1], ...m[3]!.split(".").slice(0, -1)].join(".") })],
  // 1.1, 1.1., 12), 12.
  [/^(\d{1,3}(?:\.\d{1,3})+)[.:)]?(?=\s|$)/, (m) => ({ type: "decimal", number: strip(m[0]), depth: m[1]!.split(".").length, ordinal: Number(m[1]!.split(".").at(-1)), prefix: m[1]!.split(".").slice(0, -1).join(".") })],
  [/^\(?(\d{1,3})[.):](?=\s|$)/, (m) => ({ type: "decimal", number: strip(m[0]), depth: 1, ordinal: Number(m[1]), prefix: "" })],
  // IV.
  [/^([IVXLC]+)[.):](?=\s|$)/, (m) => (isRoman(m[1]!) ? { type: "roman", number: strip(m[0]), depth: 1, ordinal: romanToInt(m[1]!), prefix: "" } : null)],
  [/^([A-Z])[.):](?=\s|$)/, (m) => ({ type: "upper", number: strip(m[0]), depth: 1, ordinal: letter(m[1]!), prefix: "" })],
  // (a), a), a., (iv)
  [/^\(?([a-z])[).](?=\s|$)/, (m) => ({ type: "lower", number: strip(m[0]), depth: 1, ordinal: letter(m[1]!), prefix: "" })],
  [/^\(?([ivxlc]{1,5})[).](?=\s|$)/, (m) => (isRoman(m[1]!) ? { type: "lower_roman", number: strip(m[0]), depth: 2, ordinal: romanToInt(m[1]!), prefix: "" } : null)],
  [/^[•\u2022\u25CF\u25CB\u25AA\u25E6\u2023\uF0B7\u00B7](?=\s|\S)/, () => ({ type: "bullet", number: "", depth: 1, ordinal: 0, prefix: "" })],
  [/^[-*\u2013](?=\s)/, () => ({ type: "bullet", number: "", depth: 1, ordinal: 0, prefix: "" })],
];

/** Splits a leading numbering label from the text that follows it. */
export function parseLabel(text: string): { label: Label | null; rest: string } {
  const s = text.trimStart();
  for (const [pattern, build] of RULES) {
    const m = pattern.exec(s);
    if (!m) continue;
    const label = build(m);
    if (!label) continue;
    return { label: { ...label, raw: m[0].trim() }, rest: s.slice(m[0].length).trim() };
  }
  return { label: null, rest: s.trim() };
}
export const isSubLabel = (l: Label | null | undefined): boolean => l?.type === "lower" || l?.type === "lower_roman";
