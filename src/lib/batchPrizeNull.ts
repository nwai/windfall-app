/**
 * Does a batch of candidate lines beat chance against one draw?
 *
 * A batch of generated candidates nearly always yields some Division 5 and
 * Division 6 lines, because those are the divisions chance hands out: one line
 * in 97 wins one. The count on its own therefore says nothing. It only means
 * something beside the count a batch of that size would be expected to produce,
 * and beside the spread around that expectation.
 *
 * TWO FIGURES, FROM TWO DIFFERENT PLACES, AND THE DIFFERENCE MATTERS.
 *
 * 1. The EXPECTED count is closed-form, from the hypergeometric distribution.
 *    It is not simulated, and it does not depend on the batch at all. Given the
 *    eight numbers a draw produces, every one of the 28 ways of splitting them
 *    into six mains and two supplementaries is equally likely, so every
 *    six-number line carries the identical prize distribution. The expectation
 *    for N lines is therefore N x p, whatever those N lines are. No generator
 *    can move it. See docs/SUPP_PAIR_PREREGISTRATION_2026-12-26.md.
 *
 * 2. The SPREAD is simulated, by holding the batch fixed and randomising the
 *    draw. This is deliberate, and it is not the same as a per-line binomial.
 *    Lines in a generated batch share numbers heavily, so they win and lose
 *    together; treating them as independent understates the spread badly. A
 *    batch concentrated on a few numbers has good nights and bad nights that
 *    are both more extreme, around an average that has not moved. Randomising
 *    the draw against the fixed batch reproduces that correlation exactly,
 *    because it is the batch's own structure doing the work.
 *
 * The simulated mean is reported next to the exact expectation precisely so the
 * two can be compared. They should agree closely. If they do not, the sampling
 * is faulty, and `meanAgreesWithExactExpectation` says so rather than letting a
 * wrong spread be read as a finding.
 *
 * WHAT THIS CANNOT TELL YOU. A probability computed here is only a probability
 * if the draw was chosen before the result was seen. Scoring a batch against a
 * draw that has already been looked at answers "was this draw kind to this
 * batch", not "does this engine beat chance" - examine twenty draws and keep the
 * best and a one-in-a-hundred result appears about one time in seven. That is
 * the look-everywhere problem, and no amount of arithmetic here repairs it.
 * BATCH_PRIZE_NULL_SELECTION_CAVEAT states this in the words every caller must
 * show, so the warning cannot drift away from the number it qualifies.
 */

import type { Draw } from "../types";
import {
  computeWeekdayWindfallPrizeDivision,
  splitWeekdayWindfallRow,
  type WeekdayWindfallPrizeDivision,
} from "./prizeDivisions";
import {
  UNDRAWN_AFTER_A_DRAW,
  WINDFALL_DRAWN,
  WINDFALL_MAINS,
  WINDFALL_POOL,
  WINDFALL_SUPPLEMENTARIES,
  describePlayedEntryFailure,
} from "./windfallDrawRule";
import { seededRandom } from "./settingsTransparency";

/** Divisions a six-number entry can win, best first. */
export const BATCH_PRIZE_DIVISIONS = ["Div1", "Div2", "Div3", "Div4", "Div5", "Div6"] as const;

export type BatchPrizeDivision = (typeof BATCH_PRIZE_DIVISIONS)[number];

export type BatchPrizeDivisionCounts = Record<BatchPrizeDivision, number>;

/** The three things worth counting, and what each is for. */
export const BATCH_PRIZE_MEASURES = ["anyPrize", "div4OrBetter", "div5OrDiv6"] as const;

export type BatchPrizeMeasure = (typeof BATCH_PRIZE_MEASURES)[number];

export const BATCH_PRIZE_MEASURE_LABELS: Record<BatchPrizeMeasure, string> = {
  anyPrize: "Any prize",
  div4OrBetter: "Division 4 or better",
  div5OrDiv6: "Division 5 and 6 only",
};

/**
 * Shown with every result, without exception. The number means nothing without
 * it, so the wording lives here rather than in a panel where it could be
 * trimmed to fit.
 */
export const BATCH_PRIZE_NULL_SELECTION_CAVEAT =
  "This probability holds only if the draw was chosen before the result was seen. "
  + "Scored against a draw already looked at, it answers whether that draw was kind to "
  + "this batch, not whether the engine beats chance. Checking several draws and keeping "
  + "the best turns a one-in-a-hundred result into a common one.";

export const BATCH_PRIZE_NULL_DEFAULT_REPS = 20_000;
export const BATCH_PRIZE_NULL_MIN_REPS = 1_000;
export const BATCH_PRIZE_NULL_MAX_REPS = 200_000;
export const BATCH_PRIZE_NULL_DEFAULT_SEED = 0x57464e44;

/**
 * How close the simulated mean must sit to the exact expectation before the
 * spread is trustworthy. Generous enough not to trip on ordinary sampling
 * noise at the minimum rep count, tight enough to catch a broken sampler.
 */
export const BATCH_PRIZE_NULL_MEAN_TOLERANCE = 0.2;

export interface BatchPrizeNullSummary {
  measure: BatchPrizeMeasure;
  /** What the batch actually scored against the chosen draw. */
  observed: number;
  /** Closed-form, batch-independent. Lines x per-line probability. */
  exactExpectation: number;
  /** Simulated mean. Should match exactExpectation; shown so it can be checked. */
  mean: number;
  standardDeviation: number;
  median: number;
  percentile90: number;
  percentile99: number;
  repsAtOrAboveObserved: number;
  /** Fraction of fair draws for which this batch scores at least `observed`. */
  probabilityAtOrAbove: number;
}

export interface BatchPrizeNullResult {
  /** Lines actually scored, after intake rejected any unusable rows. */
  lines: number;
  reps: number;
  seed: number;
  drawDate: string;
  divisionCounts: BatchPrizeDivisionCounts;
  exactExpectedCounts: BatchPrizeDivisionCounts;
  summaries: Record<BatchPrizeMeasure, BatchPrizeNullSummary>;
  /** False means the sampling is suspect and the spread must not be relied on. */
  meanAgreesWithExactExpectation: boolean;
  /** Largest gap between a simulated mean and its exact expectation. */
  largestMeanGap: number;
}

export interface BatchPrizeRejectedLine {
  lineNumber: number;
  reason: string;
}

export interface BatchPrizeLineIntake {
  /** The six numbers each accepted row plays. */
  played: number[][];
  rejected: BatchPrizeRejectedLine[];
  totalRows: number;
}

const emptyCounts = (): BatchPrizeDivisionCounts => ({
  Div1: 0, Div2: 0, Div3: 0, Div4: 0, Div5: 0, Div6: 0,
});

/**
 * Which division a (main hits, supp hits) pair wins, asked of the real prize
 * function rather than restated here. Restating it would be a second copy of
 * the division rules, free to drift from the first; this cannot drift, because
 * there is only one.
 */
const DIVISION_FOR_HITS: WeekdayWindfallPrizeDivision[][] = (() => {
  const mains = [1, 2, 3, 4, 5, 6];
  const supps = [7, 8];
  const spare = [9, 10, 11, 12, 13, 14];
  const mainSet = new Set(mains);
  const suppSet = new Set(supps);
  const table: WeekdayWindfallPrizeDivision[][] = [];
  for (let mainHits = 0; mainHits <= WINDFALL_MAINS; mainHits += 1) {
    table[mainHits] = [];
    for (let suppHits = 0; suppHits <= WINDFALL_SUPPLEMENTARIES; suppHits += 1) {
      const rest = WINDFALL_MAINS - mainHits - suppHits;
      if (rest < 0) {
        table[mainHits][suppHits] = "—";
        continue;
      }
      const entry = [
        ...mains.slice(0, mainHits),
        ...supps.slice(0, suppHits),
        ...spare.slice(0, rest),
      ];
      table[mainHits][suppHits] = computeWeekdayWindfallPrizeDivision(entry, mainSet, suppSet);
    }
  }
  return table;
})();

const MEASURE_INCLUDES: Record<BatchPrizeMeasure, (division: WeekdayWindfallPrizeDivision) => boolean> = {
  anyPrize: (division) => division !== "—",
  div4OrBetter: (division) => division === "Div1" || division === "Div2"
    || division === "Div3" || division === "Div4",
  div5OrDiv6: (division) => division === "Div5" || division === "Div6",
};

/** Flat lookup for the simulation loop: index = mainHits * 3 + suppHits. */
const buildMeasureFlags = (measure: BatchPrizeMeasure): Uint8Array => {
  const flags = new Uint8Array((WINDFALL_MAINS + 1) * (WINDFALL_SUPPLEMENTARIES + 1));
  for (let mainHits = 0; mainHits <= WINDFALL_MAINS; mainHits += 1) {
    for (let suppHits = 0; suppHits <= WINDFALL_SUPPLEMENTARIES; suppHits += 1) {
      const division = DIVISION_FOR_HITS[mainHits][suppHits];
      const index = mainHits * (WINDFALL_SUPPLEMENTARIES + 1) + suppHits;
      flags[index] = MEASURE_INCLUDES[measure](division) ? 1 : 0;
    }
  }
  return flags;
};

const MEASURE_FLAGS: Record<BatchPrizeMeasure, Uint8Array> = {
  anyPrize: buildMeasureFlags("anyPrize"),
  div4OrBetter: buildMeasureFlags("div4OrBetter"),
  div5OrDiv6: buildMeasureFlags("div5OrDiv6"),
};

/** Exact for the sizes used here; every intermediate stays a whole number. */
export const combination = (n: number, k: number): number => {
  if (!Number.isInteger(n) || !Number.isInteger(k) || k < 0 || k > n || n < 0) return 0;
  const steps = Math.min(k, n - k);
  let result = 1;
  for (let step = 0; step < steps; step += 1) {
    result = (result * (n - step)) / (step + 1);
  }
  return Math.round(result);
};

/**
 * Chance that one six-number entry lands each division. Independent of how the
 * entry was chosen, which is the whole point.
 */
export const exactDivisionProbabilities = (): BatchPrizeDivisionCounts => {
  const totalEntries = combination(WINDFALL_POOL, WINDFALL_MAINS);
  const probabilities = emptyCounts();
  for (let mainHits = 0; mainHits <= WINDFALL_MAINS; mainHits += 1) {
    for (let suppHits = 0; suppHits <= WINDFALL_SUPPLEMENTARIES; suppHits += 1) {
      const rest = WINDFALL_MAINS - mainHits - suppHits;
      if (rest < 0) continue;
      const division = DIVISION_FOR_HITS[mainHits][suppHits];
      if (division === "—") continue;
      const ways = combination(WINDFALL_MAINS, mainHits)
        * combination(WINDFALL_SUPPLEMENTARIES, suppHits)
        * combination(UNDRAWN_AFTER_A_DRAW, rest);
      probabilities[division] += ways / totalEntries;
    }
  }
  return probabilities;
};

export const exactMeasureProbability = (measure: BatchPrizeMeasure): number => {
  const probabilities = exactDivisionProbabilities();
  return BATCH_PRIZE_DIVISIONS
    .filter((division) => MEASURE_INCLUDES[measure](division))
    .reduce((total, division) => total + probabilities[division], 0);
};

/**
 * Accepts rows of six or eight numbers and keeps the six that are played. A row
 * of eight is a candidate whose last two are its own supplementary slots; those
 * are not part of the entry and are never matched. Anything else is rejected
 * with its reason, so a result always states what it was computed from.
 *
 * A row of some other length is rejected outright rather than trimmed to its
 * first six. Trimming would quietly accept a seven- or ten-number row and score
 * a line the batch never contained, which is the kind of silent wrongness this
 * panel exists to expose.
 */
export function intakeBatchLines(
  rows: readonly (readonly number[])[],
): BatchPrizeLineIntake {
  const played: number[][] = [];
  const rejected: BatchPrizeRejectedLine[] = [];
  rows.forEach((row, index) => {
    const lineNumber = index + 1;
    if (row.length !== WINDFALL_MAINS && row.length !== WINDFALL_DRAWN) {
      rejected.push({
        lineNumber,
        reason: `${row.length} numbers, and a row must hold either `
          + `${WINDFALL_MAINS} played numbers or ${WINDFALL_DRAWN} candidate numbers`,
      });
      return;
    }
    const { played: entry } = splitWeekdayWindfallRow(row);
    const failure = describePlayedEntryFailure(entry);
    if (failure) {
      rejected.push({ lineNumber, reason: failure });
      return;
    }
    played.push(entry);
  });
  return { played, rejected, totalRows: rows.length };
}

/** Bit 0..31 of `low` carry 1..32; bit 0..12 of `high` carry 33..45. */
const LOW_WORD_LIMIT = 32;

const maskOf = (numbers: readonly number[]): { low: number; high: number } => {
  let low = 0;
  let high = 0;
  for (const value of numbers) {
    if (value <= LOW_WORD_LIMIT) low |= 1 << (value - 1);
    else high |= 1 << (value - LOW_WORD_LIMIT - 1);
  }
  return { low, high };
};

const popcount32 = (value: number): number => {
  let bits = value >>> 0;
  bits -= (bits >>> 1) & 0x55555555;
  bits = (bits & 0x33333333) + ((bits >>> 2) & 0x33333333);
  bits = (bits + (bits >>> 4)) & 0x0f0f0f0f;
  return Math.imul(bits, 0x01010101) >>> 24;
};

/** Counts each division the batch wins against one draw. */
export function scoreBatchAgainstDraw(
  played: readonly (readonly number[])[],
  drawMain: readonly number[],
  drawSupp: readonly number[],
): BatchPrizeDivisionCounts {
  const counts = emptyCounts();
  const mainSet = new Set(drawMain);
  const suppSet = new Set(drawSupp);
  for (const entry of played) {
    const division = computeWeekdayWindfallPrizeDivision(entry, mainSet, suppSet);
    if (division !== "—") counts[division] += 1;
  }
  return counts;
}

const summarize = (
  measure: BatchPrizeMeasure,
  observed: number,
  samples: Int32Array,
  exactExpectation: number,
): BatchPrizeNullSummary => {
  const reps = samples.length;
  let total = 0;
  let atOrAbove = 0;
  for (let index = 0; index < reps; index += 1) {
    total += samples[index];
    if (samples[index] >= observed) atOrAbove += 1;
  }
  const mean = total / reps;
  let squaredError = 0;
  for (let index = 0; index < reps; index += 1) {
    const deviation = samples[index] - mean;
    squaredError += deviation * deviation;
  }
  const sorted = Int32Array.from(samples).sort();
  const at = (fraction: number): number => sorted[Math.min(reps - 1, Math.floor(reps * fraction))];
  return {
    measure,
    observed,
    exactExpectation,
    mean,
    standardDeviation: Math.sqrt(squaredError / reps),
    median: at(0.5),
    percentile90: at(0.9),
    percentile99: at(0.99),
    repsAtOrAboveObserved: atOrAbove,
    probabilityAtOrAbove: atOrAbove / reps,
  };
};

export interface BatchPrizeNullOptions {
  reps?: number;
  seed?: number;
}

export const clampBatchPrizeNullReps = (reps: number): number => {
  if (!Number.isFinite(reps)) return BATCH_PRIZE_NULL_DEFAULT_REPS;
  return Math.max(BATCH_PRIZE_NULL_MIN_REPS, Math.min(BATCH_PRIZE_NULL_MAX_REPS, Math.round(reps)));
};

/**
 * Scores the batch against the given draw, then against `reps` fair draws to
 * place that score in its own distribution. Returns null when there is nothing
 * to score, rather than a result built on no lines.
 */
export function computeBatchPrizeNull(
  played: readonly (readonly number[])[],
  draw: Draw,
  options: BatchPrizeNullOptions = {},
): BatchPrizeNullResult | null {
  const lines = played.length;
  if (lines === 0) return null;
  if (draw.main.length !== WINDFALL_MAINS || draw.supp.length !== WINDFALL_SUPPLEMENTARIES) return null;

  const reps = clampBatchPrizeNullReps(options.reps ?? BATCH_PRIZE_NULL_DEFAULT_REPS);
  const seed = options.seed ?? BATCH_PRIZE_NULL_DEFAULT_SEED;

  const divisionCounts = scoreBatchAgainstDraw(played, draw.main, draw.supp);
  const probabilities = exactDivisionProbabilities();
  const exactExpectedCounts = emptyCounts();
  for (const division of BATCH_PRIZE_DIVISIONS) {
    exactExpectedCounts[division] = probabilities[division] * lines;
  }

  const observedFor = (measure: BatchPrizeMeasure): number => BATCH_PRIZE_DIVISIONS
    .filter((division) => MEASURE_INCLUDES[measure](division))
    .reduce((total, division) => total + divisionCounts[division], 0);

  // Precompute the batch once; the inner loop then touches only integers.
  const lowMasks = new Int32Array(lines);
  const highMasks = new Int32Array(lines);
  played.forEach((entry, index) => {
    const { low, high } = maskOf(entry);
    lowMasks[index] = low;
    highMasks[index] = high;
  });

  const samples: Record<BatchPrizeMeasure, Int32Array> = {
    anyPrize: new Int32Array(reps),
    div4OrBetter: new Int32Array(reps),
    div5OrDiv6: new Int32Array(reps),
  };
  const anyFlags = MEASURE_FLAGS.anyPrize;
  const bestFlags = MEASURE_FLAGS.div4OrBetter;
  const lowerFlags = MEASURE_FLAGS.div5OrDiv6;

  const random = seededRandom(seed);
  const pool = Array.from({ length: WINDFALL_POOL }, (_unused, index) => index + 1);
  const drawn = new Array<number>(WINDFALL_MAINS + WINDFALL_SUPPLEMENTARIES);

  for (let rep = 0; rep < reps; rep += 1) {
    // Partial Fisher-Yates: the first eight entries become this draw.
    for (let slot = 0; slot < drawn.length; slot += 1) {
      const pick = slot + Math.floor(random() * (WINDFALL_POOL - slot));
      const value = pool[pick];
      pool[pick] = pool[slot];
      pool[slot] = value;
      drawn[slot] = value;
    }
    const mains = maskOf(drawn.slice(0, WINDFALL_MAINS));
    const supps = maskOf(drawn.slice(WINDFALL_MAINS));

    let anyCount = 0;
    let bestCount = 0;
    let lowerCount = 0;
    for (let line = 0; line < lines; line += 1) {
      const low = lowMasks[line];
      const high = highMasks[line];
      const mainHits = popcount32(low & mains.low) + popcount32(high & mains.high);
      const suppHits = popcount32(low & supps.low) + popcount32(high & supps.high);
      const index = mainHits * (WINDFALL_SUPPLEMENTARIES + 1) + suppHits;
      anyCount += anyFlags[index];
      bestCount += bestFlags[index];
      lowerCount += lowerFlags[index];
    }
    samples.anyPrize[rep] = anyCount;
    samples.div4OrBetter[rep] = bestCount;
    samples.div5OrDiv6[rep] = lowerCount;
  }

  const summaries = {} as Record<BatchPrizeMeasure, BatchPrizeNullSummary>;
  let largestMeanGap = 0;
  for (const measure of BATCH_PRIZE_MEASURES) {
    const exactExpectation = exactMeasureProbability(measure) * lines;
    const summary = summarize(measure, observedFor(measure), samples[measure], exactExpectation);
    summaries[measure] = summary;
    largestMeanGap = Math.max(largestMeanGap, Math.abs(summary.mean - exactExpectation));
  }

  return {
    lines,
    reps,
    seed,
    drawDate: draw.date,
    divisionCounts,
    exactExpectedCounts,
    summaries,
    meanAgreesWithExactExpectation: largestMeanGap <= BATCH_PRIZE_NULL_MEAN_TOLERANCE,
    largestMeanGap,
  };
}

/**
 * Plain reading of a result. Deliberately refuses to call anything significant:
 * it reports where the observation sits and leaves the caveat to do its work.
 */
export function describeBatchPrizeNull(result: BatchPrizeNullResult): string {
  const anyPrize = result.summaries.anyPrize;
  const rounded = (value: number): string => value.toFixed(2);
  const sits = anyPrize.observed > anyPrize.mean ? "above" : anyPrize.observed < anyPrize.mean ? "below" : "at";
  return `${result.lines} lines scored against the ${result.drawDate} draw won `
    + `${anyPrize.observed} prizes, ${sits} the ${rounded(anyPrize.exactExpectation)} expected. `
    + `Across ${result.reps.toLocaleString()} fair draws this same batch scores at least `
    + `${anyPrize.observed} on ${(anyPrize.probabilityAtOrAbove * 100).toFixed(2)}% of them, `
    + `with a median of ${anyPrize.median}.`;
}
