/**
 * Pure helpers for the Bucket Mix Combinatorics batch run ("Generate N per Stage-path mix").
 *
 * The batch loops the Stage-path matching rows of the Explorer and generates a small
 * set of candidates per mix. Everything here is deterministic and free of React state
 * so the selection, bucket counting and de-duplication rules can be unit tested.
 */
import {
  MONTHLY_BUCKET_KEYS,
  type MonthlyBucketKey,
  type MonthlyBucketSets,
  type MonthlyFrequencyConstraints,
} from "./monthlyDrawSummary";

/** One Stage-path matching mix queued for generation. */
export interface BucketMixBatchMix {
  /** Minimum numbers required from each monthly bucket; sums to the draw size. */
  counts: MonthlyFrequencyConstraints;
  /** Human-readable mix label, e.g. "0x:5 1x:2 2x:1". */
  label: string;
  /** How many Stage-Match playbook paths resolved to this exact mix. */
  stageMatchSupportCount: number;
  /** Those paths, e.g. ["2026-03 U28 #1"]. */
  stageMatchLabels: string[];
}

export interface BucketMixBatchRequest {
  mixes: BucketMixBatchMix[];
  buckets: MonthlyBucketSets;
  monthLabel: string;
  /** Candidates wanted per mix. */
  perMixTarget: number;
}

/** What a single mix actually produced. */
export interface BucketMixBatchOutcome {
  label: string;
  requested: number;
  kept: number;
  /** Candidates discarded because another candidate for THIS mix had the same six mains. */
  duplicatesDropped: number;
  stageMatchSupportCount: number;
}

export const emptyBucketCounts = (): MonthlyFrequencyConstraints => ({
  undrawn: 0, times1: 0, times2: 0, times3: 0, times4: 0,
  times5: 0, times6: 0, times7: 0, times8: 0,
});

/** How many of `numbers` sit in each monthly bucket. A number counted in two buckets counts in both. */
export const bucketCountsForNumbers = (
  numbers: readonly number[],
  buckets: MonthlyBucketSets,
): MonthlyFrequencyConstraints => {
  const counts = emptyBucketCounts();
  for (const n of numbers) {
    for (const key of MONTHLY_BUCKET_KEYS) {
      if (buckets[key]?.has(n)) counts[key] += 1;
    }
  }
  return counts;
};

/** True when `numbers` holds at least the required count in every bucket. */
export const meetsMonthlyBucketCounts = (
  numbers: readonly number[],
  buckets: MonthlyBucketSets,
  required: MonthlyFrequencyConstraints,
): boolean => {
  const counts = bucketCountsForNumbers(numbers, buckets);
  return MONTHLY_BUCKET_KEYS.every((key) => counts[key] >= (required[key] ?? 0));
};

/** Buckets the mix asks nothing from; used for the same zero-count hard exclusion the manual flow applies. */
export const zeroCountBucketKeys = (counts: MonthlyFrequencyConstraints): MonthlyBucketKey[] => (
  MONTHLY_BUCKET_KEYS.filter((key) => (counts[key] ?? 0) === 0)
);

/** Order-independent identity of a candidate's six main numbers. */
export const candidateMainsKey = (main: readonly number[]): string => (
  [...main].sort((a, b) => a - b).join("-")
);

/**
 * Keeps up to `limit` candidates whose six mains are unique WITHIN this call.
 * Uniqueness is deliberately per-mix: the same mains may legitimately reappear
 * under a different bucket mix.
 */
export const dedupeCandidatesByMains = <T extends { main: number[] }>(
  candidates: readonly T[],
  limit: number,
): { kept: T[]; duplicatesDropped: number } => {
  const seen = new Set<string>();
  const kept: T[] = [];
  let duplicatesDropped = 0;
  for (const candidate of candidates) {
    if (kept.length >= Math.max(0, limit)) break;
    const key = candidateMainsKey(candidate.main);
    if (seen.has(key)) {
      duplicatesDropped += 1;
      continue;
    }
    seen.add(key);
    kept.push(candidate);
  }
  return { kept, duplicatesDropped };
};

/** Mixes the batch will run: only rows with at least one matching Stage-Match path. */
export const selectStageMatchedMixes = <T extends { stageMatchSupportCount: number }>(
  rows: readonly T[],
): T[] => rows.filter((row) => row.stageMatchSupportCount > 0);

/** One-line report of what the batch produced, naming every mix that fell short. */
export const formatBucketMixBatchSummary = (
  outcomes: readonly BucketMixBatchOutcome[],
  monthLabel: string,
): string => {
  if (outcomes.length === 0) {
    return "No Stage-path matching mixes are available in the current month state, so nothing was generated.";
  }
  const totalKept = outcomes.reduce((sum, row) => sum + row.kept, 0);
  const totalRequested = outcomes.reduce((sum, row) => sum + row.requested, 0);
  const short = outcomes.filter((row) => row.kept < row.requested);
  const duplicates = outcomes.reduce((sum, row) => sum + row.duplicatesDropped, 0);
  return [
    `${monthLabel || "Active month"}: generated ${totalKept}/${totalRequested} candidate rows across ${outcomes.length} Stage-path mix${outcomes.length === 1 ? "" : "es"}.`,
    duplicates ? `Dropped ${duplicates} duplicate main set${duplicates === 1 ? "" : "s"} within mixes.` : "",
    short.length
      ? `Short of target: ${short.map((row) => `${row.label} (${row.kept}/${row.requested})`).join("; ")}. Filters left too few candidates for these mixes.`
      : "Every mix reached its target.",
    totalKept ? "Rows were appended to Portfolio Compression and the Paste-Weighted Candidate Generator." : "",
  ].filter(Boolean).join(" ");
};
