import { blocksToText } from "@/lib/blocks";
import type { Block } from "@/lib/types";
import { factVerification, formatDate } from "@/lib/verify";
import type { LoadedFact } from "./load";

const SCALE: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, mm: 1e6, million: 1e6, millions: 1e6, b: 1e9, bn: 1e9, billion: 1e9, billions: 1e9 };
const MONEY = /(?:US)?[$€£]\s?(\d[\d,]*(?:\.\d+)?)\s*(billion|million|thousand|bn|mm|b|m|k)?\b|\b(\d[\d,]*(?:\.\d+)?)\s*(billion|million)\b/gi;
const number = (s: string) => Number(s.replace(/,/g, ""));

type Figure = { value: number; text: string };
function money(s: string): Figure[] {
  return [...s.matchAll(MONEY)].map((m) => ({ value: number(m[1] ?? m[3]!) * (SCALE[(m[2] ?? m[4] ?? "").toLowerCase()] ?? 1), text: m[0].trim() }));
}
const counted = (noun: string) => (s: string): Figure[] =>
  [...s.matchAll(new RegExp(String.raw`\b(\d[\d,]*)\s+(?:\w+[- ]){0,2}?(?:${noun})\b`, "gi")), ...s.matchAll(new RegExp(String.raw`\b(?:${noun})\b[^\d.]{0,20}?(\d[\d,]*)\b(?!\s*%)`, "gi"))].map((m) => ({ value: number(m[1]!), text: m[1]! }));

/** How each fact shows up in prose. Facts without an entry have no figure that can be compared reliably. */
function rule(fact: LoadedFact): { cue: RegExp; read: (s: string) => Figure[]; strategyScoped: boolean } | null {
  const aum = /\b(?:AUM|assets? under management|(?:firm|strategy|total) assets)\b/i;
  if (fact.key === "firm_aum") return { cue: aum, read: money, strategyScoped: false };
  if (fact.key.startsWith("strategy_aum")) return { cue: aum, read: money, strategyScoped: true };
  if (fact.key === "total_employees") return { cue: /\bemployees\b/i, read: counted("employees"), strategyScoped: false };
  if (fact.key === "investment_professionals") return { cue: /\binvestment professionals\b/i, read: counted("investment professionals"), strategyScoped: false };
  if (fact.key === "sec_registration_date") return { cue: /\bregistered\b[^.|]*\b(?:SEC|Securities and Exchange Commission)\b/i, read: (s) => [...s.matchAll(/\b(?:19|20)\d{2}\b/g)].map((m) => ({ value: Number(m[0]), text: m[0] })), strategyScoped: false };
  return null;
}
function factValues(fact: LoadedFact): number[] {
  if (fact.key === "sec_registration_date") return [...fact.value.matchAll(/\b(?:19|20)\d{2}\b/g)].map((m) => Number(m[0]));
  if (!/aum/.test(fact.key)) return [...fact.value.matchAll(/\d[\d,]*/g)].slice(0, 1).map((m) => number(m[0]));
  const stated = money(fact.value);
  if (stated.some((s) => s.value >= 1e5)) return stated.map((s) => s.value);
  const unit = /billion/i.test(fact.unit ?? "") ? 1e9 : /million/i.test(fact.unit ?? "") ? 1e6 : 1;
  return [...fact.value.matchAll(/\d[\d,]*(?:\.\d+)?/g)].slice(0, 1).map((m) => number(m[0]) * unit);
}

/** Compares figures in an answer with Canonical Firm Facts. Rounding within 1% is accepted. */
export function figureMismatches(blocks: Block[], facts: LoadedFact[], stalenessDays: number, now = new Date()): string[] {
  const sentences = blocksToText(blocks).replace(/\[(?:VERIFY|EXAMPLE)[^\]]*\]/gi, " ").split(/\n+|(?<=[.!?])\s+(?=[A-Z])/);
  const strategies = facts.flatMap((f) => (f.strategyName ? [f.strategyName] : []));
  const found = new Set<string>();
  for (const fact of facts) {
    const r = rule(fact);
    if (!r) continue;
    for (const sentence of sentences) {
      if (!r.cue.test(sentence)) continue;
      const lower = sentence.toLowerCase();
      const named = strategies.filter((s) => lower.includes(s.toLowerCase()));
      if (r.strategyScoped ? !named.includes(fact.strategyName ?? "") : /aum/.test(fact.key) && (named.length > 0 || /\bstrategy\b/i.test(sentence))) continue;
      const figures = r.read(sentence);
      if (!figures.length) continue;
      const check = factVerification(fact, stalenessDays, now);
      const values = check.verified ? factValues(fact) : [];
      const label = fact.label;
      if (!check.verified) found.add(`States ${figures[0]!.text} for ${label}, but that firm fact is not verified (${check.reason?.toLowerCase()})`);
      else if (values.length && !figures.some((f) => values.some((v) => Math.abs(f.value - v) <= Math.abs(v) * 0.01))) {
        found.add(`States ${figures[0]!.text} for ${label}; the approved value is ${fact.value}${fact.unit ? ` ${fact.unit}` : ""}${fact.asOfDate ? ` as of ${formatDate(fact.asOfDate)}` : ""}`);
      }
    }
  }
  return [...found];
}
