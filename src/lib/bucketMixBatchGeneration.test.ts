import { describe, expect, it } from "vitest";
import {
  bucketCountsForNumbers,
  candidateMainsKey,
  dedupeCandidatesByMains,
  formatBucketMixBatchSummary,
  meetsMonthlyBucketCounts,
  selectStageMatchedMixes,
  zeroCountBucketKeys,
  type BucketMixBatchOutcome,
} from "./bucketMixBatchGeneration";
import { MONTHLY_BUCKET_KEYS, type MonthlyBucketSets, type MonthlyFrequencyConstraints } from "./monthlyDrawSummary";

const buckets = (entries: Partial<Record<keyof MonthlyBucketSets, number[]>>): MonthlyBucketSets => {
  const sets = {} as MonthlyBucketSets;
  for (const key of MONTHLY_BUCKET_KEYS) sets[key] = new Set(entries[key] ?? []);
  return sets;
};
const counts = (entries: Partial<MonthlyFrequencyConstraints>): MonthlyFrequencyConstraints => ({
  undrawn: 0, times1: 0, times2: 0, times3: 0, times4: 0, times5: 0, times6: 0, times7: 0, times8: 0, ...entries,
});

describe("bucketCountsForNumbers", () => {
  it("counts each number against the bucket it sits in", () => {
    const sets = buckets({ undrawn: [1, 2, 3, 4, 5], times1: [10, 11], times2: [20] });
    expect(bucketCountsForNumbers([1, 2, 3, 10, 20, 44], sets)).toEqual(counts({ undrawn: 3, times1: 1, times2: 1 }));
  });
  it("returns all zeros for numbers in no bucket", () => {
    expect(bucketCountsForNumbers([40, 41], buckets({ undrawn: [1] }))).toEqual(counts({}));
  });
});

describe("meetsMonthlyBucketCounts", () => {
  const sets = buckets({ undrawn: [1, 2, 3, 4, 5, 6, 7], times1: [10, 11, 12], times2: [20, 21] });
  it("accepts a candidate that meets every minimum", () => {
    expect(meetsMonthlyBucketCounts([1, 2, 3, 4, 5, 10, 11, 20], sets, counts({ undrawn: 5, times1: 2, times2: 1 }))).toBe(true);
  });
  it("treats the minimums as 'at least', so extra numbers in a bucket still pass", () => {
    expect(meetsMonthlyBucketCounts([1, 2, 3, 4, 5, 6, 10, 20], sets, counts({ undrawn: 5, times1: 1 }))).toBe(true);
  });
  it("rejects a candidate short in any one bucket", () => {
    expect(meetsMonthlyBucketCounts([1, 2, 3, 4, 10, 11, 20, 21], sets, counts({ undrawn: 5, times1: 2 }))).toBe(false);
  });
});

describe("zeroCountBucketKeys", () => {
  it("names only the buckets the mix asks nothing from", () => {
    expect(zeroCountBucketKeys(counts({ undrawn: 6, times1: 2 }))).toEqual(
      MONTHLY_BUCKET_KEYS.filter((key) => key !== "undrawn" && key !== "times1"),
    );
  });
});

describe("dedupeCandidatesByMains", () => {
  const candidate = (main: number[], supp: number[] = [44, 45]) => ({ main, supp });
  it("ignores main order when comparing", () => {
    expect(candidateMainsKey([6, 1, 3])).toBe(candidateMainsKey([1, 3, 6]));
  });
  it("keeps unique main sets up to the limit and counts what it dropped", () => {
    const result = dedupeCandidatesByMains([
      candidate([1, 2, 3, 4, 5, 6]),
      candidate([6, 5, 4, 3, 2, 1]),
      candidate([1, 2, 3, 4, 5, 7]),
      candidate([1, 2, 3, 4, 5, 8]),
    ], 4);
    expect(result.kept).toHaveLength(3);
    expect(result.duplicatesDropped).toBe(1);
  });
  it("stops at the limit without scanning further", () => {
    const result = dedupeCandidatesByMains([
      candidate([1, 2, 3, 4, 5, 6]),
      candidate([1, 2, 3, 4, 5, 7]),
      candidate([1, 2, 3, 4, 5, 8]),
    ], 2);
    expect(result.kept).toHaveLength(2);
    expect(result.duplicatesDropped).toBe(0);
  });
  it("treats differing supps with identical mains as duplicates", () => {
    const result = dedupeCandidatesByMains([
      candidate([1, 2, 3, 4, 5, 6], [10, 11]),
      candidate([1, 2, 3, 4, 5, 6], [12, 13]),
    ], 4);
    expect(result.kept).toHaveLength(1);
    expect(result.duplicatesDropped).toBe(1);
  });
  it("returns nothing for a zero or negative limit", () => {
    expect(dedupeCandidatesByMains([candidate([1, 2, 3, 4, 5, 6])], 0).kept).toEqual([]);
  });
});

describe("selectStageMatchedMixes", () => {
  it("keeps only rows with at least one matching Stage-Match path, in order", () => {
    const rows = [
      { id: "a", stageMatchSupportCount: 0 },
      { id: "b", stageMatchSupportCount: 2 },
      { id: "c", stageMatchSupportCount: 1 },
    ];
    expect(selectStageMatchedMixes(rows).map((row) => row.id)).toEqual(["b", "c"]);
  });
  it("returns an empty list when nothing matches, so the batch has nothing to run", () => {
    expect(selectStageMatchedMixes([{ stageMatchSupportCount: 0 }])).toEqual([]);
  });
});

describe("formatBucketMixBatchSummary", () => {
  const outcome = (over: Partial<BucketMixBatchOutcome>): BucketMixBatchOutcome => ({
    label: "0x:6 1x:2", requested: 4, kept: 4, duplicatesDropped: 0, stageMatchSupportCount: 1, ...over,
  });
  it("says nothing was generated when there are no mixes", () => {
    expect(formatBucketMixBatchSummary([], "2026-11")).toContain("No Stage-path matching mixes");
  });
  it("reports totals and confirms when every mix reached its target", () => {
    const text = formatBucketMixBatchSummary([outcome({}), outcome({ label: "0x:5 1x:3" })], "2026-11");
    expect(text).toContain("8/8 candidate rows across 2 Stage-path mixes");
    expect(text).toContain("Every mix reached its target");
  });
  it("names each mix that fell short rather than hiding the shortfall", () => {
    const text = formatBucketMixBatchSummary([outcome({}), outcome({ label: "0x:5 1x:3", kept: 1 })], "2026-11");
    expect(text).toContain("5/8");
    expect(text).toContain("Short of target: 0x:5 1x:3 (1/4)");
    expect(text).not.toContain("Every mix reached");
  });
  it("reports duplicates dropped within mixes", () => {
    expect(formatBucketMixBatchSummary([outcome({ duplicatesDropped: 3 })], "2026-11")).toContain("Dropped 3 duplicate main sets");
  });
});
