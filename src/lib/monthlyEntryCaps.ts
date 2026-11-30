/**
 * Acceptance Needs read as CAPS on the six numbers a standard entry plays.
 *
 * Why caps rather than minimums: a draw supplies eight numbers, so a user describing the draw
 * they expect naturally clicks up to eight. An entry plays six of them. Eight minimums over six
 * numbers is arithmetically impossible, which is why the old minimum reading dead-ended. Read as
 * caps, every click is honoured and the entry is a valid subset of the hypothesised draw.
 *
 * The rule, decided with Kono on 2026-11-27:
 * - A bucket the user clicked caps the mains that may come from it at the clicked count.
 * - Once the clicked total reaches the entry size, mains may come ONLY from clicked buckets, so
 *   the line stays inside the draw being described.
 * - Below that total the unclicked buckets stay free, so a small selection remains usable.
 * - Nothing clicked means no constraint at all.
 *
 * None of this improves the chance of winning. Draws are independent; this shapes the character
 * of the lines produced and nothing more.
 */
import {
  MONTHLY_BUCKET_KEYS,
  type MonthlyBucketKey,
  type MonthlyBucketSets,
  type MonthlyFrequencyConstraints,
} from "./monthlyDrawSummary";
import { WEEKDAY_WINDFALL_ENTRY_SIZE } from "./prizeDivisions";

export interface MonthlyEntryCapRule {
  /** Per-bucket ceiling on played numbers; 0 for a bucket the user did not click. */
  caps: MonthlyFrequencyConstraints;
  /** Total numbers clicked across every bucket. */
  clickedTotal: number;
  /** True once the clicked total reaches the entry size: mains may only come from clicked buckets. */
  clickedBucketsOnly: boolean;
  /** True when nothing was clicked, so the rule constrains nothing. */
  inactive: boolean;
  /** Buckets a played number may come from, or null when every bucket is allowed. */
  allowedBuckets: MonthlyBucketKey[] | null;
}

export const buildMonthlyEntryCapRule = (
  selected: MonthlyFrequencyConstraints | null | undefined,
  entrySize: number = WEEKDAY_WINDFALL_ENTRY_SIZE,
): MonthlyEntryCapRule => {
  const caps = {} as MonthlyFrequencyConstraints;
  let clickedTotal = 0;
  for (const key of MONTHLY_BUCKET_KEYS) {
    const raw = Number(selected?.[key] ?? 0);
    const value = Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0;
    caps[key] = value;
    clickedTotal += value;
  }
  const clickedBucketsOnly = clickedTotal >= entrySize;
  return {
    caps,
    clickedTotal,
    clickedBucketsOnly,
    inactive: clickedTotal === 0,
    allowedBuckets: clickedBucketsOnly ? MONTHLY_BUCKET_KEYS.filter((key) => caps[key] > 0) : null,
  };
};

/** How many of `numbers` sit in each bucket. A number in two buckets counts in both. */
const bucketCounts = (
  numbers: readonly number[],
  buckets: MonthlyBucketSets,
): MonthlyFrequencyConstraints => {
  const counts = {} as MonthlyFrequencyConstraints;
  for (const key of MONTHLY_BUCKET_KEYS) counts[key] = 0;
  for (const n of numbers) {
    for (const key of MONTHLY_BUCKET_KEYS) {
      if (buckets[key]?.has(n)) counts[key] += 1;
    }
  }
  return counts;
};

/** True when the played numbers sit inside the caps. */
export const entryMeetsMonthlyCaps = (
  playedNumbers: readonly number[],
  buckets: MonthlyBucketSets,
  rule: MonthlyEntryCapRule,
): boolean => {
  if (rule.inactive) return true;
  const counts = bucketCounts(playedNumbers, buckets);
  return MONTHLY_BUCKET_KEYS.every((key) => {
    if (rule.caps[key] > 0) return counts[key] <= rule.caps[key];
    // Unclicked bucket: closed once the selection describes a whole entry, free below that.
    return rule.clickedBucketsOnly ? counts[key] === 0 : true;
  });
};

/** Buckets whose cap the played numbers exceed, plus any used but not clicked when strict. */
export const monthlyCapViolations = (
  playedNumbers: readonly number[],
  buckets: MonthlyBucketSets,
  rule: MonthlyEntryCapRule,
): MonthlyBucketKey[] => {
  if (rule.inactive) return [];
  const counts = bucketCounts(playedNumbers, buckets);
  return MONTHLY_BUCKET_KEYS.filter((key) => (
    rule.caps[key] > 0
      ? counts[key] > rule.caps[key]
      : rule.clickedBucketsOnly && counts[key] > 0
  ));
};

/**
 * Can any entry of `entrySize` numbers satisfy the rule, given the bucket sizes available?
 * Used to warn the user instead of letting generation grind against an impossible rule.
 */
export const monthlyCapsSatisfiable = (
  buckets: MonthlyBucketSets,
  rule: MonthlyEntryCapRule,
  entrySize: number = WEEKDAY_WINDFALL_ENTRY_SIZE,
  excluded: ReadonlySet<number> = new Set(),
): boolean => {
  if (rule.inactive) return true;
  const usable = (key: MonthlyBucketKey) => {
    let count = 0;
    for (const n of buckets[key] ?? []) if (!excluded.has(n)) count += 1;
    return count;
  };
  let headroom = 0;
  for (const key of MONTHLY_BUCKET_KEYS) {
    if (rule.caps[key] > 0) headroom += Math.min(rule.caps[key], usable(key));
    else if (!rule.clickedBucketsOnly) headroom += usable(key);
  }
  return headroom >= entrySize;
};
