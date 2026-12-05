import type { BlankSpaceAnalysis, BlankSpaceAudit } from "./dgaBlankSpace";

/**
 * The day the month-end hypothesis was written down: that a blank pocket still alive at the last
 * draw of a month is terminated at the first draw of the next one.
 *
 * Trials before this date are the ones the idea was read off. They cannot also test it, however
 * many there are, so they are counted and displayed apart and never pooled with what follows.
 * Only draws after it are evidence.
 */
export const MONTH_END_POCKET_HYPOTHESIS_DATE = "2026-12-02";

/** One month-end, with every pocket alive there decided by the single next draw. */
export interface MonthEndPocketTrial {
  cutoff: string;
  nextDraw: string;
  pockets: number;
  allTerminated: boolean;
  /** before: read the idea off this. after: tests it. */
  era: "before" | "after";
}

export interface MonthEndPocketTally {
  trials: number;
  allTerminated: number;
  rate: number | null;
}

export interface MonthEndPocketCounter {
  trials: MonthEndPocketTrial[];
  before: MonthEndPocketTally;
  after: MonthEndPocketTally;
  /** Every cutoff that is not a month-end, as the comparison the month-end rate must beat. */
  baseline: MonthEndPocketTally;
  /** Exact one-sided binomial tail for the post-registration trials against the baseline rate. */
  afterTail: number | null;
  /** The app's two-standard-error mark, as a one-sided tail. */
  threshold: number;
  settled: boolean;
  pendingCutoff: string | null;
}

const ONE_SIDED_TWO_SIGMA = 0.0228;

const tally = (outcomes: boolean[]): MonthEndPocketTally => ({
  trials: outcomes.length,
  allTerminated: outcomes.filter(Boolean).length,
  rate: outcomes.length ? outcomes.filter(Boolean).length / outcomes.length : null,
});

const binomialTail = (atLeast: number, n: number, p: number): number => {
  if (!n || p <= 0 || p >= 1) return 1;
  let total = 0, term = Math.pow(1 - p, n);
  for (let k = 0; k <= n; k++) {
    if (k >= atLeast) total += term;
    term = term * ((n - k) / (k + 1)) * (p / (1 - p));
  }
  return Math.min(1, total);
};

/**
 * Counts the hypothesis as it accumulates, keeping the trials that produced it out of the test.
 *
 * A month-end with no live pocket is not a trial: there was nothing to terminate. The newest
 * month-end has no following draw yet, so it is reported as pending rather than counted. One
 * month-end is one trial even when several pockets were alive, because the same single draw
 * decides them all and counting each pocket would inflate the sample.
 */
export function buildMonthEndPocketCounter(
  analysis: Pick<BlankSpaceAnalysis, "audits"> | null | undefined,
  hypothesisDate: string = MONTH_END_POCKET_HYPOTHESIS_DATE,
): MonthEndPocketCounter {
  const empty: MonthEndPocketCounter = {
    trials: [], before: tally([]), after: tally([]), baseline: tally([]),
    afterTail: null, threshold: ONE_SIDED_TWO_SIGMA, settled: false, pendingCutoff: null,
  };
  if (!analysis?.audits?.length) return empty;

  const usable = analysis.audits.filter((row: BlankSpaceAudit) =>
    row.horizon === 1 && row.complete && !row.invalidProjection && row.projection.length > 0);
  const byCutoff = new Map<string, { nextDraw: string; pockets: number; allTerminated: boolean }>();
  for (const row of usable) {
    const previous = byCutoff.get(row.pocket.cutoff);
    byCutoff.set(row.pocket.cutoff, {
      nextDraw: row.projection[0].date,
      pockets: (previous?.pockets ?? 0) + 1,
      allTerminated: (previous?.allTerminated ?? true) && row.hits > 0,
    });
  }

  const monthEnd: MonthEndPocketTrial[] = [];
  const withinMonth: boolean[] = [];
  for (const [cutoff, value] of [...byCutoff.entries()].sort(([left], [right]) => left.localeCompare(right))) {
    if (value.nextDraw.slice(0, 7) === cutoff.slice(0, 7)) { withinMonth.push(value.allTerminated); continue; }
    monthEnd.push({ cutoff, nextDraw: value.nextDraw, pockets: value.pockets,
      allTerminated: value.allTerminated, era: value.nextDraw >= hypothesisDate ? "after" : "before" });
  }

  const before = tally(monthEnd.filter(trial => trial.era === "before").map(trial => trial.allTerminated));
  const after = tally(monthEnd.filter(trial => trial.era === "after").map(trial => trial.allTerminated));
  const baseline = tally(withinMonth);
  const afterTail = after.trials && baseline.rate !== null
    ? binomialTail(after.allTerminated, after.trials, baseline.rate) : null;

  return { trials: monthEnd, before, after, baseline, afterTail, threshold: ONE_SIDED_TWO_SIGMA,
    settled: afterTail !== null && afterTail < ONE_SIDED_TWO_SIGMA, pendingCutoff: null };
}

/** One line for the panel and the trace, stating what the count can and cannot yet support. */
export function describeMonthEndPocketCounter(counter: MonthEndPocketCounter): string {
  const baseline = counter.baseline.rate === null ? "unavailable"
    : `${(counter.baseline.rate * 100).toFixed(1)}%`;
  if (!counter.after.trials) {
    return `No month-end has fallen since the hypothesis was written down, so it has no evidence yet. The ${counter.before.trials} earlier month-ends produced the idea and cannot test it. Comparison rate for an ordinary draw: ${baseline}.`;
  }
  const tail = counter.afterTail === null ? "unavailable" : `${(counter.afterTail * 100).toFixed(1)}%`;
  return `${counter.after.allTerminated} of ${counter.after.trials} month-ends since the hypothesis was written down had every live pocket terminated, against ${baseline} for an ordinary draw. Chance of a run at least this one-sided: ${tail}, and this counter calls nothing settled above ${(counter.threshold * 100).toFixed(1)}%. ${counter.settled ? "That bar is now cleared on post-registration trials alone." : "Not cleared yet."}`;
}
