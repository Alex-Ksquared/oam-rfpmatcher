export const RRF_K = 60;

/** Reciprocal Rank Fusion over any number of ranked id lists. Ranks start at 1. */
export function rrf(lists: string[][], k = RRF_K): Map<string, number> {
  const scores = new Map<string, number>();
  for (const list of lists) list.forEach((id, i) => scores.set(id, (scores.get(id) ?? 0) + 1 / (k + i + 1)));
  return scores;
}

export type BoostInput = { sameStrategy: boolean; firmWide: boolean; sameCategory: boolean };
/** Soft preference only. Nothing is ever filtered out by strategy or category. */
export const boost = (score: number, b: BoostInput): number => score * (1 + (b.sameStrategy ? 0.12 : b.firmWide ? 0.06 : 0) + (b.sameCategory ? 0.1 : 0));
