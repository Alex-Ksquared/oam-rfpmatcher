import { blocksToText } from "./blocks";
import type { Block } from "./types";

export const PLACEHOLDER = "[EXAMPLE / VERIFY]";
/** Matches both draft markers and seeded placeholder text. Neither may reach a client. */
export const VERIFY_PATTERN = /\[VERIFY(?::\s*[^\]]*)?\]|\[EXAMPLE \/ VERIFY\]/gi;

export const verifyMarker = (what: string): string => `[VERIFY: ${what.replace(/[[\]]/g, "").trim()}]`;
export const hasPlaceholder = (s: string): boolean => /\[EXAMPLE\s*\/\s*VERIFY\]/i.test(s);
export function findVerifyMarkers(content: string | Block[]): string[] {
  return (typeof content === "string" ? content : blocksToText(content)).match(VERIFY_PATTERN) ?? [];
}

export type FactLike = { value: string; asOfDate: string | null; isPlaceholder: boolean; approvedAt: Date | string | null };
/** A fact is usable only when a person approved a real value and any as-of date is inside the threshold. */
export function factVerification(fact: FactLike, stalenessDays: number, now = new Date()): { verified: boolean; reason: string | null } {
  if (fact.isPlaceholder || hasPlaceholder(fact.value) || !fact.value.trim()) return { verified: false, reason: "Placeholder value" };
  if (!fact.approvedAt) return { verified: false, reason: "Not approved" };
  if (fact.asOfDate && ageInDays(fact.asOfDate, now) > stalenessDays) return { verified: false, reason: `As of ${formatDate(fact.asOfDate)}, past the ${stalenessDays}-day threshold` };
  return { verified: true, reason: null };
}

export function ageInDays(isoDate: string, now = new Date()): number {
  return Math.floor((now.getTime() - new Date(`${isoDate.slice(0, 10)}T00:00:00Z`).getTime()) / 86_400_000);
}
export function formatDate(iso: string | Date | null | undefined, style: "short" | "long" = "short"): string {
  if (!iso) return "—";
  const d = typeof iso === "string" ? new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso) : iso;
  return d.toLocaleDateString("en-US", { timeZone: "UTC", year: "numeric", month: style === "long" ? "long" : "short", day: "numeric" });
}
