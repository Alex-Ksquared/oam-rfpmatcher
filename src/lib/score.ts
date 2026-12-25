import type { MatchBand } from "./types";

export const BANDS: Record<MatchBand, { label: string; range: string }> = {
  exact: { label: "Exact / near-identical", range: "96–100%" },
  strong: { label: "Strong match", range: "80–95%" },
  partial: { label: "Partial match", range: "60–79%" },
  weak: { label: "Weak / tangential", range: "Below 60%" },
};
export const STRONG_MATCH_FLOOR = 60;
export const bandFor = (pct: number): MatchBand => (pct >= 96 ? "exact" : pct >= 80 ? "strong" : pct >= STRONG_MATCH_FLOOR ? "partial" : "weak");
