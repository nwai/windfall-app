/**
 * How often has a chosen set of numbers been drawn together, and what would chance
 * alone have produced?
 *
 * Built 26 December 2026 after a question about four sets of numbers spotted in the
 * DGA constellation grid. The counts alone were misleading in both directions: two
 * of the four had never appeared together, which sounds like a finding until you
 * know that a fifth of all possible triples have never appeared together; and a
 * pair at eleven appearances sounds frequent until you know chance expects 11.51.
 *
 * So no count leaves this module without the figure that makes it readable. Every
 * baseline here is exact arithmetic from the draw format - nothing is simulated.
 *
 * The look-everywhere figure matters most. Choosing a set because it caught your eye
 * in a grid is choosing where to look, and across 14,190 possible triples some will
 * always look remarkable. `expectedSetsAtLeastThisMany` says how many sets of the
 * same size a fair machine would push this high, so a count can be judged against
 * the number of chances it had rather than against intuition.
 */
import type { Draw } from "../types";

export const CO_OCCURRENCE_POOL = 45;
export const CO_OCCURRENCE_MIN_SET = 2;
export const CO_OCCURRENCE_MAX_SET = 8;
/** Mon, Wed and Fri: used only to put a waiting time in words. */
export const DRAWS_PER_YEAR = 156;
export const MAINS_PER_DRAW = 6;
export const NUMBERS_PER_DRAW = 8;

/** "eight" counts mains and supplementaries together; "mains" counts the six only. */
export type CoOccurrenceScope = "eight" | "mains";

export type CoOccurrenceVerdict = "impossible" | "never" | "ordinary" | "high" | "unusual";

export interface CoOccurrenceScopeResult {
  scope: CoOccurrenceScope;
  /** Draws in which every number of the set appears. */
  together: number;
  dates: string[];
  /** Exact: draws x the chance of one draw containing the whole set. */
  expected: number;
  chancePerDraw: number;
  /** Exact binomial: the chance a fair machine reaches this count or higher. */
  atLeastThisMany: number;
  /** Exact binomial: the chance a fair machine never draws the set together at all. */
  chanceOfNever: number;
  /** Draws a fair machine would need, on average, for one appearance. Infinity if impossible. */
  drawsForOneAppearance: number;
  /** How many sets of this size a fair machine would push this high, across all of them. */
  expectedSetsAtLeastThisMany: number;
  verdict: CoOccurrenceVerdict;
  headline: string;
}

export interface CoOccurrenceDistribution {
  /** Every set of this size that could be chosen, C(45, size). */
  comparableSets: number;
  /** How many of them have never been drawn together. */
  neverTogether: number;
  /** The busiest count any set of this size reaches, with one example. */
  busiestCount: number;
  busiestExample: number[];
  /** The middle count among sets that appeared at least once. */
  medianWhenSeen: number;
  /** How many sets of this size reach the chosen set's count or higher. */
  setsAtLeastThisMany: number;
}

export interface CoOccurrencePairResult {
  pair: [number, number];
  together: number;
  expected: number;
}

export interface CoOccurrenceReport {
  numbers: number[];
  drawsConsidered: number;
  eight: CoOccurrenceScopeResult;
  mains: CoOccurrenceScopeResult;
  /** Observed across all sets of this size, for the all-eight scope. */
  distribution: CoOccurrenceDistribution;
  /** For a set of three or more, each of its pairs, so a whole can be told from its parts. */
  pairs: CoOccurrencePairResult[];
  problem?: string;
}

const drawnPerScope = (scope: CoOccurrenceScope): number => (
  scope === "mains" ? MAINS_PER_DRAW : NUMBERS_PER_DRAW
);

/** Exact chance one draw contains every number of a set of this size. */
export const chanceSetAppearsInOneDraw = (size: number, scope: CoOccurrenceScope): number => {
  const drawn = drawnPerScope(scope);
  if (size <= 0 || size > drawn) return 0;
  let chance = 1;
  for (let taken = 0; taken < size; taken += 1) {
    chance *= (drawn - taken) / (CO_OCCURRENCE_POOL - taken);
  }
  return chance;
};

/** C(n, k) as an exact integer for the sizes this module allows. */
export const countCombinations = (n: number, k: number): number => {
  if (k < 0 || k > n) return 0;
  let total = 1;
  for (let step = 0; step < k; step += 1) {
    total = (total * (n - step)) / (step + 1);
  }
  return Math.round(total);
};

/**
 * Exact binomial upper tail: the chance of `atLeast` or more successes in `draws`
 * trials. Summed up from the probability of zero, which keeps every term in range
 * for the draw counts and set sizes here.
 */
export const chanceOfAtLeast = (draws: number, chance: number, atLeast: number): number => {
  if (atLeast <= 0) return 1;
  if (chance <= 0) return 0;
  if (chance >= 1) return 1;
  if (atLeast > draws) return 0;
  let term = (1 - chance) ** draws;
  let below = 0;
  for (let successes = 0; successes < atLeast; successes += 1) {
    below += term;
    term *= ((draws - successes) / (successes + 1)) * (chance / (1 - chance));
  }
  return Math.min(1, Math.max(0, 1 - below));
};

const plainCount = (count: number): string => (
  count === 0 ? "never" : count === 1 ? "once" : count === 2 ? "twice" : `${count} times`
);

const verdictFor = (together: number, atLeastThisMany: number, chancePerDraw: number): CoOccurrenceVerdict => {
  // A set larger than the scope's own draw cannot appear in it at all. That is a
  // different statement from "never happened" and must not be read as a result.
  if (chancePerDraw <= 0) return "impossible";
  if (together === 0) return "never";
  if (atLeastThisMany > 0.1) return "ordinary";
  if (atLeastThisMany > 0.01) return "high";
  return "unusual";
};

const scopeNoun = (scope: CoOccurrenceScope): string => (
  scope === "mains" ? "among the six main numbers" : "among the eight drawn numbers"
);

/** A waiting time in plain words, so a vanishing expectation means something. */
const waitingTime = (drawsForOneAppearance: number): string => {
  if (!Number.isFinite(drawsForOneAppearance)) return "never";
  const years = drawsForOneAppearance / DRAWS_PER_YEAR;
  if (years < 1) return `about ${Math.round(drawsForOneAppearance).toLocaleString()} draws`;
  if (years < 1000) return `about ${Math.round(drawsForOneAppearance).toLocaleString()} draws, or ${Math.round(years).toLocaleString()} years of them`;
  return `about ${Math.round(years).toLocaleString()} years of draws`;
};

const buildHeadline = (
  result: Omit<CoOccurrenceScopeResult, "headline">,
  size: number,
): string => {
  const where = scopeNoun(result.scope);
  const expected = result.expected.toFixed(2);
  switch (result.verdict) {
    case "impossible":
      return `A draw holds only six main numbers, so a set of ${size} can never appear ${where}. `
        + `There is nothing here to count, and the zero is arithmetic rather than a result. The all-eight figure is the one to read.`;
    case "never":
      // Below about half an expected appearance, the share of untouched sets stops
      // being the useful frame and the waiting time starts being it.
      if (result.expected < 0.5) {
        return `Drawn together ${where} never, which is all but certain for a set of ${size}: chance alone expects `
          + `${result.expected.toFixed(4)} appearances across this history, and would need ${waitingTime(result.drawsForOneAppearance)} `
          + `for a single one. A count here cannot tell you anything, however the numbers were chosen.`;
      }
      return `Drawn together ${where} never. Chance alone would have managed it ${result.expected.toFixed(2)} times, `
        + `and leaves ${(100 * result.chanceOfNever).toFixed(0)}% of all sets of ${size} untouched, so never is an ordinary outcome here, not an absence worth reading.`;
    case "ordinary":
      return `Drawn together ${where} ${plainCount(result.together)}. Chance alone expects ${expected}, `
        + `and reaches this count or higher ${(100 * result.atLeastThisMany).toFixed(0)}% of the time. This is what chance looks like.`;
    case "high":
      return `Drawn together ${where} ${plainCount(result.together)} against ${expected} expected. `
        + `A fair machine reaches this ${(100 * result.atLeastThisMany).toFixed(1)}% of the time, and would push about `
        + `${Math.round(result.expectedSetsAtLeastThisMany).toLocaleString()} of the sets of ${size} this high, so finding one is expected rather than notable.`;
    default:
      return `Drawn together ${where} ${plainCount(result.together)} against ${expected} expected - high for a single set, `
        + `a fair machine managing it ${(100 * result.atLeastThisMany).toFixed(2)}% of the time. But a fair machine would still push about `
        + `${Math.round(result.expectedSetsAtLeastThisMany).toLocaleString()} of the sets of ${size} this high, so this is only notable if the set was chosen before looking.`;
  }
};

const scopeResult = (
  numbers: number[],
  draws: Draw[],
  scope: CoOccurrenceScope,
): CoOccurrenceScopeResult => {
  const wanted = new Set(numbers);
  const dates: string[] = [];
  for (const draw of draws) {
    const pool = scope === "mains" ? draw.main : [...draw.main, ...draw.supp];
    let all = true;
    for (const number of wanted) {
      if (!pool.includes(number)) { all = false; break; }
    }
    if (all) dates.push(draw.date);
  }
  const chancePerDraw = chanceSetAppearsInOneDraw(numbers.length, scope);
  const together = dates.length;
  const atLeastThisMany = chanceOfAtLeast(draws.length, chancePerDraw, together);
  const verdict = verdictFor(together, atLeastThisMany, chancePerDraw);
  const base: Omit<CoOccurrenceScopeResult, "headline"> = {
    scope,
    together,
    dates,
    expected: draws.length * chancePerDraw,
    chancePerDraw,
    atLeastThisMany,
    chanceOfNever: (1 - chancePerDraw) ** draws.length,
    drawsForOneAppearance: chancePerDraw > 0 ? 1 / chancePerDraw : Number.POSITIVE_INFINITY,
    // Meaningless when a set cannot appear at all, so it is not surfaced for that case.
    expectedSetsAtLeastThisMany: verdict === "impossible"
      ? 0
      : countCombinations(CO_OCCURRENCE_POOL, numbers.length) * atLeastThisMany,
    verdict,
  };
  return { ...base, headline: buildHeadline(base, numbers.length) };
};

/**
 * Tally every set of this size that has ever been drawn together. Only sets wholly
 * inside some draw can have a non-zero count, and each draw contributes C(8, size)
 * of them, so this stays cheap however many sets of that size exist.
 */
const buildDistribution = (
  numbers: number[],
  draws: Draw[],
  together: number,
): CoOccurrenceDistribution => {
  const size = numbers.length;
  const tally = new Map<string, number>();
  const combination: number[] = [];
  const walk = (eight: number[], start: number) => {
    if (combination.length === size) {
      const key = combination.join(",");
      tally.set(key, (tally.get(key) ?? 0) + 1);
      return;
    }
    for (let index = start; index < eight.length; index += 1) {
      combination.push(eight[index]);
      walk(eight, index + 1);
      combination.pop();
    }
  };
  for (const draw of draws) {
    walk([...draw.main, ...draw.supp].sort((left, right) => left - right), 0);
  }

  const counts = [...tally.values()].sort((left, right) => left - right);
  const comparableSets = countCombinations(CO_OCCURRENCE_POOL, size);
  let busiestCount = 0;
  let busiestExample: number[] = [];
  for (const [key, count] of tally) {
    if (count > busiestCount) { busiestCount = count; busiestExample = key.split(",").map(Number); }
  }
  return {
    comparableSets,
    neverTogether: comparableSets - tally.size,
    busiestCount,
    busiestExample,
    medianWhenSeen: counts.length ? counts[Math.floor(counts.length / 2)] : 0,
    setsAtLeastThisMany: together === 0
      ? comparableSets
      : counts.filter((count) => count >= together).length,
  };
};

export const buildCoOccurrenceReport = (numbers: number[], history: Draw[]): CoOccurrenceReport => {
  const unique = [...new Set(numbers)].sort((left, right) => left - right);
  const draws = history.filter((draw) => !draw.isSimulated);
  const empty = (problem: string): CoOccurrenceReport => ({
    numbers: unique,
    drawsConsidered: draws.length,
    eight: scopeResult([1, 2], [], "eight"),
    mains: scopeResult([1, 2], [], "mains"),
    distribution: { comparableSets: 0, neverTogether: 0, busiestCount: 0, busiestExample: [], medianWhenSeen: 0, setsAtLeastThisMany: 0 },
    pairs: [],
    problem,
  });

  if (unique.some((number) => !Number.isInteger(number) || number < 1 || number > CO_OCCURRENCE_POOL)) {
    return empty(`Every number must be a whole number from 1 to ${CO_OCCURRENCE_POOL}.`);
  }
  if (unique.length < CO_OCCURRENCE_MIN_SET) {
    return empty(`Choose at least ${CO_OCCURRENCE_MIN_SET} numbers.`);
  }
  if (unique.length > CO_OCCURRENCE_MAX_SET) {
    return empty(`Choose at most ${CO_OCCURRENCE_MAX_SET} numbers. A draw holds eight numbers, so a larger set could never appear together at all.`);
  }
  if (draws.length === 0) {
    return empty("No real draws are loaded, so there is nothing to count.");
  }

  const eight = scopeResult(unique, draws, "eight");
  const pairs: CoOccurrencePairResult[] = [];
  if (unique.length > 2) {
    for (let left = 0; left < unique.length; left += 1) {
      for (let right = left + 1; right < unique.length; right += 1) {
        const pairScope = scopeResult([unique[left], unique[right]], draws, "eight");
        pairs.push({ pair: [unique[left], unique[right]], together: pairScope.together, expected: pairScope.expected });
      }
    }
  }
  return {
    numbers: unique,
    drawsConsidered: draws.length,
    eight,
    mains: scopeResult(unique, draws, "mains"),
    distribution: buildDistribution(unique, draws, eight.together),
    pairs,
  };
};
