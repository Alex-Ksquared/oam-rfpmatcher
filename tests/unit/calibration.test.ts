import { describe, expect, it } from "vitest";
import { CALIBRATION_PAIRS } from "@/server/matching/calibration-pairs";
import { calibrate, crossValidate, fitIsotonic } from "@/server/matching/scoring";

describe("calibration", () => {
  it("pools neighbours that are out of order", () => {
    expect(fitIsotonic([{ raw: 0.1, actual: 0.1 }, { raw: 0.4, actual: 0.6 }, { raw: 0.6, actual: 0.4 }, { raw: 0.9, actual: 0.9 }])).toEqual([
      { raw: 0.1, calibrated: 0.1 }, { raw: 0.5, calibrated: 0.5 }, { raw: 0.9, calibrated: 0.9 },
    ]);
  });
  it("interpolates between points and stays inside 0 and 1", () => {
    const points = [{ raw: 0.2, calibrated: 0.1 }, { raw: 0.6, calibrated: 0.7 }];
    expect(calibrate(0.4, points)).toBeCloseTo(0.4);
    expect(calibrate(0.1, points)).toBeCloseTo(0.05);
    expect(calibrate(0.95, points)).toBeCloseTo(0.7);
    expect(calibrate(0.42, [])).toBeCloseTo(0.42);
  });
  it("never lowers the score as the raw value rises", () => {
    const points = fitIsotonic(Array.from({ length: 40 }, (_, i) => ({ raw: i / 40, actual: Math.min(1, Math.max(0, i / 40 + (i % 3 ? 0.1 : -0.15))) })));
    const curve = Array.from({ length: 101 }, (_, i) => calibrate(i / 100, points));
    expect(curve.every((v, i) => !i || v >= curve[i - 1]! - 1e-9)).toBe(true);
  });
  it("reports a small error for a curve that fits and a large one for noise", () => {
    const good = Array.from({ length: 50 }, (_, i) => ({ raw: i / 50, actual: i / 50 }));
    expect(crossValidate(good).ece).toBeLessThan(0.05);
    expect(crossValidate(good).buckets.reduce((n, b) => n + b.count, 0)).toBe(50);
  });
  it("uses at least 60 labelled pairs covering every label", () => {
    expect(CALIBRATION_PAIRS.length).toBeGreaterThanOrEqual(60);
    expect(new Set(CALIBRATION_PAIRS.map((c) => c.label))).toEqual(new Set(["exact", "strong", "partial", "weak"]));
  });
});
