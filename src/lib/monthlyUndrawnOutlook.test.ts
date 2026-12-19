import { describe, expect, it } from "vitest";
import {
  buildMonthlyUndrawnOutlook,
  calibrateMonthlyUndrawnOutlook,
  MISS_ONE_DRAW,
} from "./monthlyUndrawnOutlook";

describe("buildMonthlyUndrawnOutlook", () => {
  it("is a proper distribution", () => {
    const outlook = buildMonthlyUndrawnOutlook({ undrawnNow: 14, drawsRemaining: 5 })!;
    expect(outlook.distribution).toHaveLength(15);
    expect(outlook.distribution.reduce((sum, value) => sum + value, 0)).toBeCloseTo(1, 10);
    expect(outlook.distribution.every((value) => value >= 0)).toBe(true);
  });

  it("matches the arithmetic it claims: 14 undrawn with 5 draws left", () => {
    const outlook = buildMonthlyUndrawnOutlook({ undrawnNow: 14, drawsRemaining: 5 })!;
    // Each undrawn number must miss all five remaining draws: (37/45)^5.
    expect(outlook.survivalChance).toBeCloseTo(MISS_ONE_DRAW ** 5, 12);
    expect(outlook.survivalChance).toBeCloseTo(0.37579072, 7);
    expect(outlook.expected).toBeCloseTo(5.26107, 4);
    // Spot-check two terms against the binomial computed independently.
    expect(outlook.distribution[5]).toBeCloseTo(0.21585709, 7);
    expect(outlook.distribution[3]).toBeCloseTo(0.10829, 5);
  });

  it("quotes a range that really covers what it says", () => {
    const outlook = buildMonthlyUndrawnOutlook({ undrawnNow: 14, drawsRemaining: 5 })!;
    const { low, high, coverage } = outlook.likelyRange;
    const mass = outlook.distribution.slice(low, high + 1).reduce((sum, value) => sum + value, 0);
    expect(mass).toBeCloseTo(coverage, 10);
    expect(coverage).toBeGreaterThanOrEqual(0.8);
    // December's own case: the run should sit around the expected 5.
    expect(low).toBeLessThanOrEqual(5);
    expect(high).toBeGreaterThanOrEqual(5);
  });

  it("is certain when no draws remain", () => {
    const outlook = buildMonthlyUndrawnOutlook({ undrawnNow: 3, drawsRemaining: 0 })!;
    expect(outlook.survivalChance).toBe(1);
    expect(outlook.expected).toBe(3);
    expect(outlook.distribution[3]).toBeCloseTo(1, 12);
    expect(outlook.likelyRange).toEqual({ low: 3, high: 3, coverage: outlook.likelyRange.coverage });
  });

  it("is certain when nothing is undrawn", () => {
    const outlook = buildMonthlyUndrawnOutlook({ undrawnNow: 0, drawsRemaining: 5 })!;
    expect(outlook.expected).toBe(0);
    expect(outlook.distribution).toEqual([1]);
  });

  it("refuses impossible inputs rather than inventing an answer", () => {
    expect(buildMonthlyUndrawnOutlook({ undrawnNow: -1, drawsRemaining: 5 })).toBeNull();
    expect(buildMonthlyUndrawnOutlook({ undrawnNow: 46, drawsRemaining: 5 })).toBeNull();
    expect(buildMonthlyUndrawnOutlook({ undrawnNow: 5, drawsRemaining: -1 })).toBeNull();
    expect(buildMonthlyUndrawnOutlook({ undrawnNow: 5.5, drawsRemaining: 5 })).toBeNull();
  });
});

describe("calibrateMonthlyUndrawnOutlook", () => {
  it("reports the projection running high as a negative mean error", () => {
    // Each month finished with fewer undrawn than the projection expected.
    const result = calibrateMonthlyUndrawnOutlook([
      { undrawnAtOrdinal: 10, drawsRemaining: 5, finishedWith: 2 },
      { undrawnAtOrdinal: 10, drawsRemaining: 5, finishedWith: 3 },
    ])!;
    const projected = 10 * (MISS_ONE_DRAW ** 5);
    expect(result.meanError).toBeCloseTo(2.5 - projected, 10);
    expect(result.meanError).toBeLessThan(0);
    expect(result.months).toBe(2);
  });

  it("reports the historical spread it was measured against", () => {
    const result = calibrateMonthlyUndrawnOutlook([
      { undrawnAtOrdinal: 8, drawsRemaining: 5, finishedWith: 0 },
      { undrawnAtOrdinal: 11, drawsRemaining: 5, finishedWith: 6 },
      { undrawnAtOrdinal: 10, drawsRemaining: 5, finishedWith: 3 },
    ])!;
    expect(result.historicalLow).toBe(0);
    expect(result.historicalHigh).toBe(6);
    expect(result.historicalMean).toBeCloseTo(3, 10);
  });

  it("reports the flat average's error too, so the projection can be judged against it", () => {
    const months = [
      { undrawnAtOrdinal: 10, drawsRemaining: 5, finishedWith: 2 },
      { undrawnAtOrdinal: 10, drawsRemaining: 5, finishedWith: 4 },
    ];
    const result = calibrateMonthlyUndrawnOutlook(months)!;
    // Both finishes are 1 away from their mean of 3.
    expect(result.flatAverageAbsoluteError).toBeCloseTo(1, 10);
    expect(result.meanAbsoluteError).toBeGreaterThan(0);
  });

  it("has nothing to say without completed months", () => {
    expect(calibrateMonthlyUndrawnOutlook([])).toBeNull();
  });
});
