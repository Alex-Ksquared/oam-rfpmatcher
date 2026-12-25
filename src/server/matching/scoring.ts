import { bandFor } from "@/lib/score";
import { normalizeText } from "@/lib/text";
import type { CalibrationPoint, MatchBand } from "@/lib/types";

export type RawInputs = { intentOverlap: number; coverage: number; strategyFit: number; retrievalSimilarity: number };
const clamp = (n: number) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0));

export const rawScore = (f: RawInputs): number =>
  0.45 * clamp(f.intentOverlap) + 0.3 * clamp(f.coverage) + 0.15 * clamp(f.strategyFit) + 0.1 * clamp(f.retrievalSimilarity);

/** Piecewise-linear interpolation between calibration points. Points are sorted by raw and never decrease. */
export function calibrate(raw: number, points: CalibrationPoint[]): number {
  if (!points.length) return clamp(raw);
  if (raw <= points[0]!.raw) return clamp(points[0]!.raw > 0 ? (points[0]!.calibrated * raw) / points[0]!.raw : points[0]!.calibrated);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!;
    if (raw <= b.raw) return clamp(b.raw === a.raw ? b.calibrated : a.calibrated + ((b.calibrated - a.calibrated) * (raw - a.raw)) / (b.raw - a.raw));
  }
  return clamp(points.at(-1)!.calibrated);
}

export const isExact = (a: string, b: string): boolean => normalizeText(a) === normalizeText(b);
export const STRATEGY_CAP = 95;

/** The displayed percentage. The same inputs always give the same score. */
export function finalScore(input: { raw: number; exact: boolean; strategyDiffers: boolean; strategySpecific: boolean }, points: CalibrationPoint[]): { scorePct: number; band: MatchBand } {
  // Only a word-for-word question may show 100.
  let score = input.exact ? 100 : Math.min(99, Math.round(100 * calibrate(input.raw, points)));
  if (input.strategyDiffers && input.strategySpecific) score = Math.min(score, STRATEGY_CAP);
  return { scorePct: score, band: bandFor(score) };
}

/** Neighbours this close are one plateau; merging them keeps the fitted curve sloped instead of flat. */
const TIE = 0.005;

/** Isotonic regression by pooling adjacent violators, thinned to block centers for smooth interpolation. */
export function fitIsotonic(samples: { raw: number; actual: number }[]): CalibrationPoint[] {
  type Pool = { sum: number; rawSum: number; n: number };
  const pools: Pool[] = [];
  for (const s of [...samples].sort((a, b) => a.raw - b.raw || a.actual - b.actual)) {
    pools.push({ sum: s.actual, rawSum: s.raw, n: 1 });
    while (pools.length > 1 && pools.at(-2)!.sum / pools.at(-2)!.n >= pools.at(-1)!.sum / pools.at(-1)!.n - TIE) {
      const last = pools.pop()!, prev = pools.at(-1)!;
      prev.sum += last.sum; prev.rawSum += last.rawSum; prev.n += last.n;
    }
  }
  const round = (n: number) => Math.round(n * 1e4) / 1e4;
  return pools.map((p) => ({ raw: round(p.rawSum / p.n), calibrated: round(p.sum / p.n) }));
}

export type CalibrationReport = { ece: number; buckets: { range: string; count: number; meanPredicted: number; meanActual: number }[] };
const EDGES: [string, number, number][] = [["0–20%", 0, 0.2], ["20–40%", 0.2, 0.4], ["40–60%", 0.4, 0.6], ["60–80%", 0.6, 0.8], ["80–100%", 0.8, 1.0001]];

/** Expected calibration error from k-fold cross-validation, so no pair is scored by a curve that was fitted on it. */
export function crossValidate(samples: { raw: number; actual: number }[], folds = 5): CalibrationReport {
  const ordered = [...samples].sort((a, b) => a.actual - b.actual || a.raw - b.raw);
  const predicted = ordered.map((s, i) => ({ actual: s.actual, predicted: calibrate(s.raw, fitIsotonic(ordered.filter((_, j) => j % folds !== i % folds))) }));
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const buckets = EDGES.map(([range, lo, hi]) => {
    const inside = predicted.filter((p) => p.predicted >= lo && p.predicted < hi);
    return { range, count: inside.length, meanPredicted: mean(inside.map((p) => p.predicted)), meanActual: mean(inside.map((p) => p.actual)) };
  });
  const ece = buckets.reduce((sum, b) => sum + (b.count / Math.max(1, predicted.length)) * Math.abs(b.meanPredicted - b.meanActual), 0);
  return { ece, buckets };
}
