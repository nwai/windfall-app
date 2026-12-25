/**
 * The one place that decides whether monthly bucket minimums actually reach the
 * generator, and the one place allowed to word what the receipt says about it.
 *
 * Why this module exists. The decision used to be an expression repeated at three
 * call sites - `bucketCoveragePlannerCountTotal > 0 && bucketCoveragePlannerBuckets`
 * - while the generation receipt answered a different question entirely: it printed
 * the Construction counts whenever the Constructive switch was on and a payload
 * existed. Those two can disagree, and when they disagree the receipt is the one
 * that lies. The reachable case: Monthly Origin on with an incomplete month prefix
 * leaves `currentBuckets` null, which shuts the gate, so no minimum reaches the
 * generator at all - and the receipt went on printing the counts as though they had
 * been applied.
 *
 * Three further things the old receipt line got wrong, all fixed here:
 *  - it printed the Construction counts, but the generator enforces the element-wise
 *    MAXIMUM of Construction, Acceptance Needs and Monthly Origin, so the number
 *    actually in force could be higher than the number shown;
 *  - Monthly Origin's contribution never appeared on that line at all;
 *  - it never said whether the counts were read over the drawn eight or the six
 *    numbers an entry plays, which since 2026-12 is what the minimums mean.
 *
 * Anything that needs to know whether monthly minimums are in force asks
 * resolveMonthlyCountsGate, and anything that reports it to a human uses
 * describeMonthlyCountsGate. Nothing re-derives the condition.
 */
import type { MonthlyBucketSets, MonthlyFrequencyConstraints } from "./monthlyDrawSummary";

export const MONTHLY_FREQUENCY_KEYS: (keyof MonthlyFrequencyConstraints)[] = [
  "undrawn",
  "times1",
  "times2",
  "times3",
  "times4",
  "times5",
  "times6",
  "times7",
  "times8",
];

export const zeroMonthlyFrequencyConstraints = (): MonthlyFrequencyConstraints => ({
  undrawn: 0,
  times1: 0,
  times2: 0,
  times3: 0,
  times4: 0,
  times5: 0,
  times6: 0,
  times7: 0,
  times8: 0,
});

/** Element-wise maximum. A number is in force if any source asks for it. */
export const maxMonthlyFrequencyConstraints = (
  ...constraints: (MonthlyFrequencyConstraints | null | undefined)[]
): MonthlyFrequencyConstraints => {
  const merged = zeroMonthlyFrequencyConstraints();
  for (const constraint of constraints) {
    if (!constraint) continue;
    for (const key of MONTHLY_FREQUENCY_KEYS) {
      merged[key] = Math.max(merged[key], Math.max(0, constraint[key] ?? 0));
    }
  }
  return merged;
};

export const formatMonthlyConstraintCountsForTrace = (counts: MonthlyFrequencyConstraints): string => (
  `0x>=${counts.undrawn} 1x>=${counts.times1} 2x>=${counts.times2} 3x>=${counts.times3} 4x>=${counts.times4} 5x>=${counts.times5} 6x>=${counts.times6} 7x>=${counts.times7} 8x+>=${counts.times8}`
);

export const MONTHLY_COUNTS_SOURCE_LABELS = {
  construction: "Construction",
  acceptanceNeeds: "MiAN",
  monthlyOrigin: "Monthly Origin",
} as const;

export type MonthlyCountsSource = keyof typeof MONTHLY_COUNTS_SOURCE_LABELS;

/** "draw" counts over all eight numbers; "entry" counts over the six an entry plays. */
export type MonthlyCountsFillScope = "draw" | "entry";

export interface MonthlyCountsGateInput {
  /** Already gated by its own switch: pass null when Constructive is off. */
  construction: MonthlyFrequencyConstraints | null | undefined;
  /** Already gated by its own switch: pass null when Acceptance Needs is off. */
  acceptanceNeeds: MonthlyFrequencyConstraints | null | undefined;
  /** Already gated by its own switch: pass null when Monthly Origin is off. */
  monthlyOrigin: MonthlyFrequencyConstraints | null | undefined;
  /** The month's bucket sets. Null means the generator cannot be given minimums. */
  buckets: MonthlyBucketSets | null | undefined;
  fillScope: MonthlyCountsFillScope;
}

interface MonthlyCountsGateCommon {
  /** The minimums actually in force: the element-wise max of the three sources. */
  counts: MonthlyFrequencyConstraints;
  total: number;
  /** Which sources asked for at least one number, in reporting order. */
  contributing: MonthlyCountsSource[];
  fillScope: MonthlyCountsFillScope;
}

/**
 * A discriminated union, deliberately. An open gate carries its buckets, so the
 * type system - not a condition written out again at the call site - is what
 * guarantees the generator is never handed minimums without the buckets they are
 * counted over. Narrowing on `open` is how a call site gets at them.
 */
export type MonthlyCountsGate =
  | (MonthlyCountsGateCommon & {
    open: true;
    shutBecause: null;
    buckets: MonthlyBucketSets;
  })
  | (MonthlyCountsGateCommon & {
    open: false;
    shutBecause: "nothing-asked" | "no-buckets";
    buckets: MonthlyBucketSets | null;
  });

const asksForSomething = (counts: MonthlyFrequencyConstraints | null | undefined): boolean => (
  !!counts && MONTHLY_FREQUENCY_KEYS.some((key) => Math.max(0, counts[key] ?? 0) > 0)
);

export const resolveMonthlyCountsGate = (input: MonthlyCountsGateInput): MonthlyCountsGate => {
  const counts = maxMonthlyFrequencyConstraints(input.construction, input.acceptanceNeeds, input.monthlyOrigin);
  const total = MONTHLY_FREQUENCY_KEYS.reduce((sum, key) => sum + Math.max(0, counts[key] ?? 0), 0);

  const contributing: MonthlyCountsSource[] = [];
  if (asksForSomething(input.construction)) contributing.push("construction");
  if (asksForSomething(input.acceptanceNeeds)) contributing.push("acceptanceNeeds");
  if (asksForSomething(input.monthlyOrigin)) contributing.push("monthlyOrigin");

  const common: MonthlyCountsGateCommon = { counts, total, contributing, fillScope: input.fillScope };
  const buckets = input.buckets ?? null;
  if (total > 0 && buckets) {
    return { ...common, open: true, shutBecause: null, buckets };
  }
  return {
    ...common,
    open: false,
    // Nothing asked for comes first: it is the more informative answer when both hold.
    shutBecause: total === 0 ? "nothing-asked" : "no-buckets",
    buckets,
  };
};

/**
 * What the receipt prints under "applied". It describes what the generator was
 * handed, never what the switches were set to - the switch positions belong under
 * "requested".
 */
export const describeMonthlyCountsGate = (gate: MonthlyCountsGate): string => {
  if (!gate.open) {
    if (gate.shutBecause === "no-buckets") {
      return `NOT APPLIED: ${formatMonthlyConstraintCountsForTrace(gate.counts)} was asked for, but this month has no bucket sets, so no minimum reached the generator`;
    }
    return "Off: no minimums asked for";
  }
  const scope = gate.fillScope === "draw" ? "the drawn eight" : "the six played";
  const from = gate.contributing.map((source) => MONTHLY_COUNTS_SOURCE_LABELS[source]).join(" + ");
  return `${formatMonthlyConstraintCountsForTrace(gate.counts)} over ${scope}, from ${from}`;
};
