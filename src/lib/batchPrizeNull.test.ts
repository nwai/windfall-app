import { describe, expect, it } from "vitest";
import {
  BATCH_PRIZE_DIVISIONS,
  BATCH_PRIZE_MEASURES,
  BATCH_PRIZE_NULL_DEFAULT_REPS,
  BATCH_PRIZE_NULL_MAX_REPS,
  BATCH_PRIZE_NULL_MEAN_TOLERANCE,
  BATCH_PRIZE_NULL_MIN_REPS,
  BATCH_PRIZE_NULL_SELECTION_CAVEAT,
  clampBatchPrizeNullReps,
  combination,
  computeBatchPrizeNull,
  describeBatchPrizeNull,
  exactDivisionProbabilities,
  exactMeasureProbability,
  intakeBatchLines,
  scoreBatchAgainstDraw,
} from "./batchPrizeNull";
import { computeWeekdayWindfallPrizeDivision } from "./prizeDivisions";
import type { Draw } from "../types";

const draw = (main: number[], supp: number[], date = "2026-12-28"): Draw => ({ main, supp, date });

/** A deliberately independent scorer: sets and plain loops, no bit masks. */
const naiveCounts = (played: number[][], drawMain: number[], drawSupp: number[]) => {
  const mainSet = new Set(drawMain);
  const suppSet = new Set(drawSupp);
  let anyPrize = 0;
  let div4OrBetter = 0;
  let div5OrDiv6 = 0;
  for (const entry of played) {
    const division = computeWeekdayWindfallPrizeDivision(entry, mainSet, suppSet);
    if (division === "—") continue;
    anyPrize += 1;
    if (division === "Div5" || division === "Div6") div5OrDiv6 += 1;
    else div4OrBetter += 1;
  }
  return { anyPrize, div4OrBetter, div5OrDiv6 };
};

const mulberry32 = (seed: number) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const sample = (random: () => number, count: number): number[] => {
  const pool = Array.from({ length: 45 }, (_unused, index) => index + 1);
  for (let slot = 0; slot < count; slot += 1) {
    const pick = slot + Math.floor(random() * (45 - slot));
    const value = pool[pick];
    pool[pick] = pool[slot];
    pool[slot] = value;
  }
  return pool.slice(0, count);
};

describe("combination", () => {
  it("gives whole numbers for the sizes this module uses", () => {
    expect(combination(45, 6)).toBe(8_145_060);
    expect(combination(45, 8)).toBe(215_553_195);
    expect(combination(37, 3)).toBe(7_770);
    expect(combination(6, 0)).toBe(1);
    expect(combination(2, 2)).toBe(1);
  });

  it("returns zero outside the valid range rather than NaN", () => {
    expect(combination(6, 7)).toBe(0);
    expect(combination(6, -1)).toBe(0);
    expect(combination(-1, 1)).toBe(0);
    expect(combination(6.5, 2)).toBe(0);
  });
});

describe("exact division probabilities", () => {
  const probabilities = exactDivisionProbabilities();

  it("matches the hypergeometric values for a six-number entry", () => {
    // C(6,m)*C(2,s)*C(37,6-m-s) / C(45,6), division by division.
    expect(probabilities.Div1).toBeCloseTo(1 / 8_145_060, 12);
    expect(probabilities.Div2).toBeCloseTo((6 * 2 * 1) / 8_145_060, 12);
    expect(probabilities.Div3).toBeCloseTo((6 * 1 * 37) / 8_145_060, 12);
    expect(probabilities.Div4).toBeCloseTo(0.00136463, 7);
    expect(probabilities.Div5).toBeCloseTo(0.00336155, 7);
    expect(probabilities.Div6).toBeCloseTo(0.00695023, 7);
  });

  it("puts any prize at about one line in 85 and Div5+Div6 at one in 97", () => {
    expect(1 / exactMeasureProbability("anyPrize")).toBeCloseTo(85.4, 1);
    expect(1 / exactMeasureProbability("div5OrDiv6")).toBeCloseTo(97.0, 1);
    expect(1 / exactMeasureProbability("div4OrBetter")).toBeCloseTo(718, 0);
  });

  it("totals the three measures consistently", () => {
    const total = BATCH_PRIZE_DIVISIONS.reduce((sum, division) => sum + probabilities[division], 0);
    expect(exactMeasureProbability("anyPrize")).toBeCloseTo(total, 12);
    expect(exactMeasureProbability("div4OrBetter") + exactMeasureProbability("div5OrDiv6"))
      .toBeCloseTo(total, 12);
  });

  it("never exceeds one, and leaves most lines with no prize", () => {
    expect(exactMeasureProbability("anyPrize")).toBeGreaterThan(0);
    expect(exactMeasureProbability("anyPrize")).toBeLessThan(0.02);
  });
});

describe("scoring a batch against one draw", () => {
  it("counts the division each line wins", () => {
    const played = [
      [5, 17, 19, 29, 31, 34], // all six mains
      [5, 17, 19, 29, 31, 35], // five mains + a supp
      [5, 17, 19, 29, 31, 2],  // five mains, no supp
      [5, 17, 19, 29, 2, 3],   // four mains
      [5, 17, 19, 35, 2, 3],   // three mains + a supp
      [5, 35, 45, 2, 3, 4],    // one main + both supps
      [2, 3, 4, 6, 7, 8],      // nothing
    ];
    const counts = scoreBatchAgainstDraw(played, [19, 34, 17, 31, 29, 5], [35, 45]);
    expect(counts).toEqual({ Div1: 1, Div2: 1, Div3: 1, Div4: 1, Div5: 1, Div6: 1 });
  });

  it("ignores a candidate row's own last two numbers", () => {
    // This row plays 1,2,3,4,6,7. Its supplementary slots 35 and 45 happen to be
    // the drawn supplementaries, but a played entry designates none, so they
    // must not be matched. Counting them would invent a Division 6.
    const intake = intakeBatchLines([[1, 2, 3, 4, 6, 7, 35, 45]]);
    expect(intake.played).toEqual([[1, 2, 3, 4, 6, 7]]);
    const counts = scoreBatchAgainstDraw(intake.played, [19, 34, 17, 31, 29, 5], [35, 45]);
    expect(counts.Div6).toBe(0);
    expect(BATCH_PRIZE_DIVISIONS.reduce((sum, key) => sum + counts[key], 0)).toBe(0);
  });

  it("handles numbers either side of the 32-bit word boundary", () => {
    // 32 sets the sign bit of the low word and 33 opens the high word; a mask or
    // popcount that mishandles either would silently miscount here.
    const played = [[31, 32, 33, 44, 45, 1]];
    const counts = scoreBatchAgainstDraw(played, [31, 32, 33, 44, 45, 1], [2, 3]);
    expect(counts.Div1).toBe(1);
    const partial = scoreBatchAgainstDraw(played, [31, 32, 33, 2, 4, 6], [45, 5]);
    expect(partial.Div5).toBe(1);
  });
});

describe("intake", () => {
  it("accepts rows of six and rows of eight", () => {
    const intake = intakeBatchLines([[1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6, 7, 8]]);
    expect(intake.played).toEqual([[1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6]]);
    expect(intake.rejected).toEqual([]);
    expect(intake.totalRows).toBe(2);
  });

  it("rejects short, long, repeated and out-of-range rows with a reason", () => {
    const intake = intakeBatchLines([
      [1, 2, 3, 4, 5],
      [1, 1, 2, 3, 4, 5],
      [0, 2, 3, 4, 5, 6],
      [1, 2, 3, 4, 5, 46],
    ]);
    expect(intake.played).toEqual([]);
    expect(intake.rejected.map((row) => row.lineNumber)).toEqual([1, 2, 3, 4]);
    expect(intake.rejected[0].reason).toContain("5 numbers");
    expect(intake.rejected[1].reason).toContain("repeated");
    expect(intake.rejected[2].reason).toContain("not a whole number from 1 to 45");
    expect(intake.rejected[3].reason).toContain("not a whole number from 1 to 45");
  });

  it("rejects a row of seven rather than trimming it to its first six", () => {
    // Trimming would score [1,2,3,4,5,6] - a line this batch does not contain.
    const intake = intakeBatchLines([[1, 2, 3, 4, 5, 6, 7], [1, 2, 3, 4, 5, 6, 7, 8, 9]]);
    expect(intake.played).toEqual([]);
    expect(intake.rejected).toHaveLength(2);
    expect(intake.rejected[0].reason).toContain("7 numbers");
    expect(intake.rejected[0].reason).toContain("either 6 played numbers or 8 candidate numbers");
    expect(intake.rejected[1].reason).toContain("9 numbers");
  });

  it("keeps good rows when others are rejected", () => {
    const intake = intakeBatchLines([[1, 2, 3, 4, 5], [1, 2, 3, 4, 5, 6]]);
    expect(intake.played).toEqual([[1, 2, 3, 4, 5, 6]]);
    expect(intake.rejected).toHaveLength(1);
  });
});

describe("rep clamping", () => {
  it("holds the rep count inside its stated bounds", () => {
    expect(clampBatchPrizeNullReps(0)).toBe(BATCH_PRIZE_NULL_MIN_REPS);
    expect(clampBatchPrizeNullReps(1e9)).toBe(BATCH_PRIZE_NULL_MAX_REPS);
    expect(clampBatchPrizeNullReps(Number.NaN)).toBe(BATCH_PRIZE_NULL_DEFAULT_REPS);
    expect(clampBatchPrizeNullReps(5_000.4)).toBe(5_000);
  });
});

describe("the null distribution", () => {
  const batch = Array.from({ length: 60 }, (_unused, index) => {
    const random = mulberry32(1000 + index);
    return sample(random, 6);
  });

  it("returns null when there is nothing to score", () => {
    expect(computeBatchPrizeNull([], draw([1, 2, 3, 4, 5, 6], [7, 8]))).toBeNull();
  });

  it("returns null for a draw that is not six mains and two supplementaries", () => {
    expect(computeBatchPrizeNull(batch, draw([1, 2, 3, 4, 5], [7, 8]))).toBeNull();
    expect(computeBatchPrizeNull(batch, draw([1, 2, 3, 4, 5, 6], [7]))).toBeNull();
  });

  it("agrees with the closed-form expectation, which is what makes the spread trustworthy", () => {
    const result = computeBatchPrizeNull(batch, draw([19, 34, 17, 31, 29, 5], [35, 45]), { reps: 20_000 });
    expect(result).not.toBeNull();
    expect(result!.meanAgreesWithExactExpectation).toBe(true);
    expect(result!.largestMeanGap).toBeLessThanOrEqual(BATCH_PRIZE_NULL_MEAN_TOLERANCE);
    for (const measure of BATCH_PRIZE_MEASURES) {
      const summary = result!.summaries[measure];
      expect(summary.mean).toBeCloseTo(summary.exactExpectation, 1);
    }
  });

  it("derives the exact expectation from the line count alone, not from the lines", () => {
    // Two completely different batches of the same size must carry the same
    // expectation: no generator can move it.
    const other = Array.from({ length: 60 }, (_unused, index) => sample(mulberry32(9000 + index), 6));
    const first = computeBatchPrizeNull(batch, draw([1, 2, 3, 4, 5, 6], [7, 8]), { reps: 1_000 })!;
    const second = computeBatchPrizeNull(other, draw([1, 2, 3, 4, 5, 6], [7, 8]), { reps: 1_000 })!;
    expect(second.summaries.anyPrize.exactExpectation)
      .toBeCloseTo(first.summaries.anyPrize.exactExpectation, 12);
    expect(second.exactExpectedCounts).toEqual(first.exactExpectedCounts);
  });

  it("scales the expectation with the number of lines", () => {
    const expectation = (lines: number) => computeBatchPrizeNull(
      batch.slice(0, lines), draw([1, 2, 3, 4, 5, 6], [7, 8]), { reps: 1_000 },
    )!.summaries.anyPrize.exactExpectation;
    expect(expectation(60)).toBeCloseTo(expectation(30) * 2, 10);
  });

  it("repeats exactly for the same seed and moves for a different one", () => {
    const options = { reps: 2_000, seed: 12345 };
    const a = computeBatchPrizeNull(batch, draw([19, 34, 17, 31, 29, 5], [35, 45]), options)!;
    const b = computeBatchPrizeNull(batch, draw([19, 34, 17, 31, 29, 5], [35, 45]), options)!;
    expect(b.summaries.anyPrize).toEqual(a.summaries.anyPrize);
    const c = computeBatchPrizeNull(
      batch, draw([19, 34, 17, 31, 29, 5], [35, 45]), { reps: 2_000, seed: 999 },
    )!;
    expect(c.summaries.anyPrize.probabilityAtOrAbove)
      .not.toBe(a.summaries.anyPrize.probabilityAtOrAbove);
  });

  it("reports the observed counts the plain scorer reports", () => {
    const result = computeBatchPrizeNull(batch, draw([19, 34, 17, 31, 29, 5], [35, 45]), { reps: 1_000 })!;
    const expected = naiveCounts(batch, [19, 34, 17, 31, 29, 5], [35, 45]);
    expect(result.summaries.anyPrize.observed).toBe(expected.anyPrize);
    expect(result.summaries.div4OrBetter.observed).toBe(expected.div4OrBetter);
    expect(result.summaries.div5OrDiv6.observed).toBe(expected.div5OrDiv6);
  });

  it("orders its percentiles and keeps the probability a probability", () => {
    const result = computeBatchPrizeNull(batch, draw([19, 34, 17, 31, 29, 5], [35, 45]), { reps: 5_000 })!;
    const summary = result.summaries.anyPrize;
    expect(summary.median).toBeLessThanOrEqual(summary.percentile90);
    expect(summary.percentile90).toBeLessThanOrEqual(summary.percentile99);
    expect(summary.probabilityAtOrAbove).toBeGreaterThanOrEqual(0);
    expect(summary.probabilityAtOrAbove).toBeLessThanOrEqual(1);
    expect(summary.repsAtOrAboveObserved / result.reps).toBeCloseTo(summary.probabilityAtOrAbove, 12);
  });

  it("puts a single winning line at its own per-line probability", () => {
    // One line, scored against the draw it matches exactly, wins Division 1. The
    // chance a fair draw gives that one line any prize at all is 1 in 85.4, so
    // that is what the fraction of fair draws reaching the observed count must
    // converge on. This ties the simulation to the closed form at a point where
    // the closed form is a single known number.
    const oneLine = [[1, 2, 3, 4, 5, 6]];
    const result = computeBatchPrizeNull(oneLine, draw([1, 2, 3, 4, 5, 6], [7, 8]), { reps: 100_000 })!;
    expect(result.divisionCounts.Div1).toBe(1);
    expect(result.summaries.anyPrize.observed).toBe(1);
    expect(result.summaries.anyPrize.probabilityAtOrAbove)
      .toBeCloseTo(exactMeasureProbability("anyPrize"), 2);
  });
});

describe("the fast path and a naive path agree", () => {
  it("matches a set-based scorer across many random batches and draws", () => {
    // The bit masks exist only for speed. This is the check that they compute
    // the same thing the straightforward implementation does.
    const random = mulberry32(4242);
    for (let trial = 0; trial < 40; trial += 1) {
      const lines = 1 + Math.floor(random() * 25);
      const batch = Array.from({ length: lines }, () => sample(random, 6));
      const drawn = sample(random, 8);
      const main = drawn.slice(0, 6);
      const supp = drawn.slice(6);
      const result = computeBatchPrizeNull(batch, draw(main, supp), { reps: 1_000 })!;
      const expected = naiveCounts(batch, main, supp);
      expect(result.summaries.anyPrize.observed).toBe(expected.anyPrize);
      expect(result.summaries.div4OrBetter.observed).toBe(expected.div4OrBetter);
      expect(result.summaries.div5OrDiv6.observed).toBe(expected.div5OrDiv6);
    }
  });

  it("counts the simulated draws the same way it counts the real one", () => {
    // Scoring the batch against a fixed draw by hand must reproduce what the
    // simulation loop would record for that same draw.
    const random = mulberry32(777);
    const batch = Array.from({ length: 40 }, () => sample(random, 6));
    for (let trial = 0; trial < 20; trial += 1) {
      const drawn = sample(random, 8);
      const counts = scoreBatchAgainstDraw(batch, drawn.slice(0, 6), drawn.slice(6));
      const expected = naiveCounts(batch, drawn.slice(0, 6), drawn.slice(6));
      const anyPrize = BATCH_PRIZE_DIVISIONS.reduce((sum, key) => sum + counts[key], 0);
      expect(anyPrize).toBe(expected.anyPrize);
      expect(counts.Div5 + counts.Div6).toBe(expected.div5OrDiv6);
    }
  });
});

describe("how a result is described", () => {
  it("states the lines, the draw, the expectation and the median", () => {
    const batch = Array.from({ length: 50 }, (_unused, index) => sample(mulberry32(index + 1), 6));
    const result = computeBatchPrizeNull(batch, draw([19, 34, 17, 31, 29, 5], [35, 45]), { reps: 2_000 })!;
    const sentence = describeBatchPrizeNull(result);
    expect(sentence).toContain("50 lines");
    expect(sentence).toContain("2026-12-28");
    expect(sentence).toContain("expected");
    expect(sentence).toContain("median");
  });

  it("keeps the selection caveat about choosing the draw after the fact", () => {
    expect(BATCH_PRIZE_NULL_SELECTION_CAVEAT).toContain("before the result was seen");
    expect(BATCH_PRIZE_NULL_SELECTION_CAVEAT).toContain("keeping");
  });
});
