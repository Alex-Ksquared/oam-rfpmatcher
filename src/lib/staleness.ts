import type { Freshness } from "./types";
import { ageInDays, formatDate } from "./verify";

/** Patterns for content that goes out of date. Each label completes "Contains …". */
const DETECTORS: [label: string, pattern: RegExp][] = [
  ["AUM or asset figures", /\b(?:AUM|assets? under management|assets? under advisement|total assets|strategy assets|firm assets)\b/i],
  ["currency amounts", /(?:[$€£]\s?\d[\d,.]*\s*(?:k|mm?|bn?|million|billion|thousand)?\b)|\b\d[\d,.]*\s*(?:million|billion)\b/i],
  ["headcount or team size", /\b(?:\d+|\w+)\s+(?:full-time\s+)?(?:employees|investment professionals|analysts|portfolio managers|staff members|team members)\b|\bheadcount\b/i],
  ["performance or returns", /\b(?:annualized|net of fees|gross of fees|outperform\w*|tracking error|information ratio|excess return|trailing (?:one|three|five|ten|\d+)[- ]year)\b|\b(?:returned|return of)\s+-?\d/i],
  ["an as-of date", /\bas of\s+(?:\w+\s+\d{1,2},?\s+\d{4}|\d{1,2}\/\d{1,2}\/\d{2,4}|\w+\s+\d{4}|the (?:most recent|latest))|\b(?:quarter|year|period)[- ]end(?:ed|ing)?\b/i],
  ["Form ADV dates", /\bForm ADV\b[^.]{0,80}\b(?:dated|filed|updated|amend\w*)\b/i],
  ["ownership percentages", /\b\d{1,3}(?:\.\d+)?%[^.]{0,60}\b(?:own\w*|equity|shareholder\w*)\b|\b(?:own\w*|equity stake)\b[^.]{0,60}\b\d{1,3}(?:\.\d+)?%/i],
  ["client counts", /\b\d+\s+(?:institutional\s+)?(?:clients|client accounts|accounts|relationships|mandates)\b/i],
  ["fee schedules", /\b(?:management fee|fee schedule|basis points|bps)\b/i],
  ["personnel tied to roles", /\b(?:Portfolio Manager|Chief \w+ Officer|CEO|CIO|CCO|President|Director of Research)\b[^.]{0,40}\b(?:is|,)\s+[A-Z][a-z]+ [A-Z][a-z]+|\b[A-Z][a-z]+ [A-Z][a-z]+,?\s+(?:is |serves as |our )?(?:the |our )?(?:Portfolio Manager|Chief \w+ Officer|President)\b/],
];

export function detectTimeSensitive(content: string): string[] {
  return DETECTORS.filter(([, pattern]) => pattern.test(content)).map(([label]) => label);
}

/** Answers with nothing time-sensitive stay Fresh at any age. */
export function freshnessOf(asOfDate: string | null, reasons: string[], thresholdDays: number, now = new Date()): Freshness {
  if (!reasons.length) return "Fresh";
  if (!asOfDate) return "Stale";
  const age = ageInDays(asOfDate, now);
  return age > thresholdDays ? "Stale" : age > thresholdDays / 2 ? "Aging" : "Fresh";
}

export function freshnessReason(asOfDate: string | null, reasons: string[], freshness: Freshness): string {
  if (!reasons.length) return "No time-sensitive content found";
  const list = reasons.length > 1 ? `${reasons.slice(0, -1).join(", ")} and ${reasons.at(-1)}` : reasons[0]!;
  return `Contains ${list}${asOfDate ? ` as of ${formatDate(asOfDate)}` : " with no as-of date"}${freshness === "Fresh" ? ", inside the threshold" : ""}`;
}
