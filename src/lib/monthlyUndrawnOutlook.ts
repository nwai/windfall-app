/**
 * How many numbers are likely to still be undrawn when the month ends.
 *
 * This is exact arithmetic from the state already on screen, not a simulation and not a
 * fit to history: a number that is undrawn now stays undrawn only by missing every
 * remaining draw, and each draw takes 8 of 45, so it misses one with probability 37/45.
 * Over `drawsRemaining` draws that is (37/45)^drawsRemaining, and the finishing count is
 * binomial over the numbers currently undrawn.
 *
 * It forecasts a COUNT and names no numbers. Which numbers stay out is not predicted here,
 * and every number keeps the same 6/45 chance of being drawn as a main in any draw.
 *
 * `calibration` reports how this projection has actually performed on completed months,
 * so the reader can see its measured error rather than take it on trust.
 */

export const MISS_ONE_DRAW = 37 / 45;

export interface MonthlyUndrawnOutlook {
  readonly undrawnNow: number;
  readonly drawsRemaining: number;
  /** Chance one currently-undrawn number is still undrawn at month end. */
  readonly survivalChance: number;
  readonly expected: number;
  /** Probability of finishing with exactly k undrawn, indexed by k. */
  readonly distribution: readonly number[];
  /** Narrowest run of counts covering at least `coverage` of the probability. */
  readonly likelyRange: { readonly low: number; readonly high: number; readonly coverage: number };
}

const binomial = (n: number, k: number): number => {
  if (k < 0 || k > n) return 0;
  let result = 1;
  for (let i = 0; i < k; i += 1) result = (result * (n - i)) / (i + 1);
  return result;
};

export const buildMonthlyUndrawnOutlook = (input: {
  readonly undrawnNow: number;
  readonly drawsRemaining: number;
  /** Fraction of probability the quoted range should cover. Default 0.80. */
  readonly coverage?: number;
}): MonthlyUndrawnOutlook | null => {
  const { undrawnNow, drawsRemaining } = input;
  const coverage = input.coverage ?? 0.8;
  if (!Number.isInteger(undrawnNow) || undrawnNow < 0 || undrawnNow > 45) return null;
  if (!Number.isInteger(drawsRemaining) || drawsRemaining < 0) return null;

  const survivalChance = MISS_ONE_DRAW ** drawsRemaining;
  const distribution = Array.from({ length: undrawnNow + 1 }, (_unused, k) => (
    binomial(undrawnNow, k) * (survivalChance ** k) * ((1 - survivalChance) ** (undrawnNow - k))
  ));

  // The narrowest contiguous run of counts that covers `coverage`.
  let low = 0;
  let high = undrawnNow;
  let bestWidth = Number.POSITIVE_INFINITY;
  let bestMass = 0;
  for (let start = 0; start <= undrawnNow; start += 1) {
    let mass = 0;
    for (let end = start; end <= undrawnNow; end += 1) {
      mass += distribution[end];
      if (mass >= coverage) {
        if (end - start < bestWidth) {
          bestWidth = end - start;
          low = start;
          high = end;
          bestMass = mass;
        }
        break;
      }
    }
  }

  return {
    undrawnNow,
    drawsRemaining,
    survivalChance,
    expected: undrawnNow * survivalChance,
    distribution,
    likelyRange: { low, high, coverage: bestMass },
  };
};

export interface OutlookCalibration {
  readonly months: number;
  /** Mean of (actual finish - projected finish). Negative means the projection runs high. */
  readonly meanError: number;
  readonly meanAbsoluteError: number;
  /** Mean absolute error of simply quoting the historical average instead. */
  readonly flatAverageAbsoluteError: number;
  readonly historicalLow: number;
  readonly historicalHigh: number;
  readonly historicalMean: number;
}

/**
 * Measure the projection against completed months. Each entry is one month's undrawn count
 * at the ordinal the projection would have been made, and its actual count at month end.
 */
export const calibrateMonthlyUndrawnOutlook = (
  months: readonly { readonly undrawnAtOrdinal: number; readonly drawsRemaining: number; readonly finishedWith: number }[],
): OutlookCalibration | null => {
  if (months.length === 0) return null;
  const errors = months.map((month) => {
    const projected = month.undrawnAtOrdinal * (MISS_ONE_DRAW ** month.drawsRemaining);
    return month.finishedWith - projected;
  });
  const finishes = months.map((month) => month.finishedWith);
  const historicalMean = finishes.reduce((sum, value) => sum + value, 0) / finishes.length;
  const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  return {
    months: months.length,
    meanError: mean(errors),
    meanAbsoluteError: mean(errors.map(Math.abs)),
    flatAverageAbsoluteError: mean(finishes.map((value) => Math.abs(value - historicalMean))),
    historicalLow: Math.min(...finishes),
    historicalHigh: Math.max(...finishes),
    historicalMean,
  };
};
