/**
 * Acceptance Needs read as MINIMUMS over the eight numbers a draw supplies.
 *
 * This replaces the caps reading recorded in lib/monthlyEntryCaps.ts, which was decided with
 * Kono on 2026-11-27. The reason given there was sound at the time: a user describing the draw
 * they expect clicks up to eight numbers, a standard entry plays six of them, and eight minimums
 * over six numbers is arithmetically impossible, so the minimum reading dead-ended. Caps were the
 * workaround.
 *
 * Kono has since asked for candidates to be built as eight numbers, with the two supplementaries
 * taken from those eight. That removes the obstacle entirely: eight minimums over eight numbers is
 * satisfiable, so the counts can mean what every label in the app has always said they mean -
 * "required at least". The caps workaround is no longer needed and would now contradict the
 * labels, the pre-flight gate and the trace.
 *
 * The rule:
 * - A clicked bucket requires at least that many of the eight numbers to come from it.
 * - Once the clicked total reaches the draw size, every one of the eight must come from a clicked
 *   bucket, so the candidate stays inside the draw being described.
 * - Below that total the unclicked buckets stay free, so a small selection remains usable.
 * - Nothing clicked means no constraint at all.
 * - A selection asking for more than eight, or for more from a bucket than the bucket holds, is
 *   reported as unsatisfiable rather than left to grind.
 *
 * None of this improves the chance of winning. Draws are independent; this shapes the character
 * of the candidates produced and nothing more.
 */
import {
  MONTHLY_BUCKET_KEYS,
  type MonthlyBucketKey,
  type MonthlyBucketSets,
  type MonthlyFrequencyConstraints,
} from "./monthlyDrawSummary";

/** Numbers in a Weekday Windfall draw: six mains plus two supplementaries. */
export const WEEKDAY_WINDFALL_DRAW_NUMBERS = 8;

export interface MonthlyBucketQuotaRule {
  /** Per-bucket minimum across the eight numbers; 0 for a bucket the user did not click. */
  required: MonthlyFrequencyConstraints;
  /** Total numbers clicked across every bucket. */
  clickedTotal: number;
  /** True once the clicked total reaches the draw size: all eight must come from clicked buckets. */
  clickedBucketsOnly: boolean;
  /** True when nothing was clicked, so the rule constrains nothing. */
  inactive: boolean;
  /** Buckets a number may come from, or null when every bucket is allowed. */
  allowedBuckets: MonthlyBucketKey[] | null;
}

export const buildMonthlyBucketQuotaRule = (
  selected: MonthlyFrequencyConstraints | null | undefined,
  drawSize: number = WEEKDAY_WINDFALL_DRAW_NUMBERS,
): MonthlyBucketQuotaRule => {
  const required = {} as MonthlyFrequencyConstraints;
  let clickedTotal = 0;
  for (const key of MONTHLY_BUCKET_KEYS) {
    const raw = Number(selected?.[key] ?? 0);
    const value = Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0;
    required[key] = value;
    clickedTotal += value;
  }
  const clickedBucketsOnly = clickedTotal >= drawSize;
  return {
    required,
    clickedTotal,
    clickedBucketsOnly,
    inactive: clickedTotal === 0,
    allowedBuckets: clickedBucketsOnly ? MONTHLY_BUCKET_KEYS.filter((key) => required[key] > 0) : null,
  };
};

const bucketCounts = (
  numbers: readonly number[],
  buckets: MonthlyBucketSets,
): MonthlyFrequencyConstraints => {
  const counts = {} as MonthlyFrequencyConstraints;
  for (const key of MONTHLY_BUCKET_KEYS) {
    counts[key] = numbers.filter((n) => buckets[key].has(n)).length;
  }
  return counts;
};

/**
 * Whether the eight numbers meet every clicked minimum.
 *
 * `numbers` is the whole candidate - mains and supplementaries together - because the counts
 * describe a draw, and a draw is eight numbers.
 */
export const drawMeetsMonthlyQuotas = (
  numbers: readonly number[],
  buckets: MonthlyBucketSets,
  rule: MonthlyBucketQuotaRule,
): boolean => {
  if (rule.inactive) return true;
  const counts = bucketCounts(numbers, buckets);
  return MONTHLY_BUCKET_KEYS.every((key) => {
    if (rule.required[key] > 0) return counts[key] >= rule.required[key];
    // Unclicked bucket: closed once the selection describes a whole draw, free below that.
    return rule.clickedBucketsOnly ? counts[key] === 0 : true;
  });
};

/** How far each bucket falls short of its minimum, so a shortfall can be reported not hidden. */
export const monthlyQuotaShortfalls = (
  numbers: readonly number[],
  buckets: MonthlyBucketSets,
  rule: MonthlyBucketQuotaRule,
): Partial<Record<MonthlyBucketKey, number>> => {
  if (rule.inactive) return {};
  const counts = bucketCounts(numbers, buckets);
  const out: Partial<Record<MonthlyBucketKey, number>> = {};
  for (const key of MONTHLY_BUCKET_KEYS) {
    if (rule.required[key] > 0 && counts[key] < rule.required[key]) {
      out[key] = rule.required[key] - counts[key];
    } else if (rule.required[key] === 0 && rule.clickedBucketsOnly && counts[key] > 0) {
      out[key] = -counts[key];
    }
  }
  return out;
};

/**
 * Whether the rule can be met at all: the clicked total must fit in a draw, and every clicked
 * bucket must hold enough numbers that are not excluded.
 */
export const monthlyQuotasSatisfiable = (
  buckets: MonthlyBucketSets,
  rule: MonthlyBucketQuotaRule,
  excluded: ReadonlySet<number> = new Set(),
  drawSize: number = WEEKDAY_WINDFALL_DRAW_NUMBERS,
): boolean => {
  if (rule.inactive) return true;
  if (rule.clickedTotal > drawSize) return false;
  return MONTHLY_BUCKET_KEYS.every((key) => {
    if (rule.required[key] <= 0) return true;
    const available = [...buckets[key]].filter((n) => !excluded.has(n)).length;
    return available >= rule.required[key];
  });
};

/** Buckets whose minimum is unmet, for a human-readable notice. */
export const monthlyQuotaViolations = (
  numbers: readonly number[],
  buckets: MonthlyBucketSets,
  rule: MonthlyBucketQuotaRule,
): MonthlyBucketKey[] => Object.keys(monthlyQuotaShortfalls(numbers, buckets, rule)) as MonthlyBucketKey[];
