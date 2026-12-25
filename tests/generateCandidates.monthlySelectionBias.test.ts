import { describe, expect, it } from "vitest";

import { generateCandidates } from "../src/generateCandidates";
import type { Knobs } from "../src/types";

const knobs: Knobs = {
  enableSDE1: false,
  enableHC3: false,
  enableOGA: false,
  enableGPWF: false,
  enableEntropy: false,
  enableHamming: false,
  enableJaccard: false,
  F: 0,
  M: 0,
  Q: 0,
  Y: 0,
  Historical_Weight: 0,
  gpwf_window_size: 0,
  gpwf_bias_factor: 0,
  gpwf_floor: 0,
  gpwf_scale_multiplier: 0,
  lambda: 0,
  octagonal_top: 9,
  exact_set_override: false,
  hamming_relax: false,
  gpwf_targeted_mode: false,
};

function withFixedRandom<T>(value: number, run: () => T): T {
  const originalRandom = Math.random;
  Math.random = () => value;
  try {
    return run();
  } finally {
    Math.random = originalRandom;
  }
}

function createMonthlyBucketOptions(times1Count: number, selectedTimes1: number[], biasEnabled: boolean) {
  return {
    constraints: {
      undrawn: 0,
      times1: times1Count,
      times2: 0,
      times3: 0,
      times4: 0,
      times5: 0,
      times6: 0,
      times7: 0,
      times8: 0,
    },
    buckets: {
      undrawn: new Set<number>(),
      times1: new Set<number>([1, 2, 3, 4]),
      times2: new Set<number>(),
      times3: new Set<number>(),
      times4: new Set<number>(),
      times5: new Set<number>(),
      times6: new Set<number>(),
      times7: new Set<number>(),
      times8: new Set<number>(),
    },
    allowShortfall: true,
    selectedNumbersByBucket: {
      undrawn: [],
      times1: [...selectedTimes1],
      times2: [],
      times3: [],
      times4: [],
      times5: [],
      times6: [],
      times7: [],
      times8: [],
    },
    selectedNumberBiasEnabled: biasEnabled,
  };
}

function runMonthlyConstructiveCandidate(forcedNumbers: number[], times1Count: number, selectedTimes1: number[], biasEnabled: boolean) {
  const trace: string[] = [];
  const args: any[] = [
    1,
    [],
    knobs,
    (msg: string) => trace.push(msg),
    [],
    [],
    false,
    0,
    [],
    forcedNumbers,
    [],
    undefined,
    0,
    0,
    1,
    0,
    [],
    0,
    0,
    0,
    0,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    createMonthlyBucketOptions(times1Count, selectedTimes1, biasEnabled),
    20,
  ];

  const result = (generateCandidates as (...innerArgs: any[]) => ReturnType<typeof generateCandidates>)(...args);
  return { result, trace };
}

/**
 * A varying pseudo-random source.
 *
 * The two coverage cases below used a fixed 0. With a constant source the remaining fill is
 * identical every time, so once the Acceptance Needs check stopped rejecting candidates the rows
 * became duplicates and the deduplicator ate them: the old expectation of 28 distinct rows was
 * being produced by the rejection filter, not by the planner. A varying source tests the planner.
 */
const withVaryingRandom = <T>(seed: number, run: () => T): T => {
  const original = Math.random;
  let state = seed >>> 0;
  Math.random = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  try { return run(); } finally { Math.random = original; }
};

describe("generateCandidates monthly constructive selection bias", () => {
  // The bucket fill works across all eight numbers of a draw and may use the supplementary
  // slots; see lib/monthlyBucketQuotas.ts. These cases force fewer numbers so the fill has room.
  it("favours clicked bucket numbers when the bias toggle is enabled", () => {
    const withoutBias = withFixedRandom(0.75, () => runMonthlyConstructiveCandidate([11, 12, 13, 14, 15], 1, [3], false));
    const withBias = withFixedRandom(0.75, () => runMonthlyConstructiveCandidate([11, 12, 13, 14, 15], 1, [3], true));

    expect(withoutBias.result.candidates).toHaveLength(1);
    expect(withBias.result.candidates).toHaveLength(1);
    const bucketPick = (candidate: { main: number[] }) => candidate.main.filter((n) => [1, 2, 3, 4].includes(n));
    // The clicked number is 3; without the bias the fill takes some other bucket member.
    expect(bucketPick(withBias.result.candidates[0])).toEqual([3]);
    expect(bucketPick(withoutBias.result.candidates[0])).not.toEqual([3]);
    expect(bucketPick(withoutBias.result.candidates[0])).toHaveLength(1);
    expect(withoutBias.trace.some((msg) => msg.includes("selected-number bias enabled"))).toBe(false);
    expect(withBias.trace.some((msg) => msg.includes("selected-number bias enabled"))).toBe(true);
  });

  it("keeps randomness by still allowing unclicked bucket numbers to fill remaining bucket slots", () => {
    const run = withFixedRandom(0.75, () => runMonthlyConstructiveCandidate([11, 12, 13, 14], 2, [3], true));

    expect(run.result.candidates).toHaveLength(1);
    const picks = run.result.candidates[0].main.filter((n) => [1, 2, 3, 4].includes(n));
    expect(picks).toContain(3);
    expect(picks.some((number) => [1, 2, 4].includes(number))).toBe(true);
    expect(new Set(picks).size).toBe(2);
  });

  it("cycles full bucket coverage combinations when the planner is enabled", () => {
    const trace: string[] = [];
    const monthlyOptions = createMonthlyBucketOptions(2, [], false);
    monthlyOptions.buckets.times1 = new Set<number>([1, 2, 3, 4, 5, 6, 7, 8]);
    const result = withVaryingRandom(20261226, () => (generateCandidates as (...innerArgs: any[]) => ReturnType<typeof generateCandidates>)(
      28,
      [],
      knobs,
      (msg: string) => trace.push(msg),
      [],
      [],
      false,
      0,
      [],
      [21, 22],
      [],
      undefined,
      0,
      0,
      1,
      0,
      [],
      0,
      0,
      0,
      0,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      {
        ...monthlyOptions,
        bucketCoveragePlanner: { enabled: true },
      },
      1,
    ));

    expect(result.candidates).toHaveLength(28);
    // The planner cycles every pair from the 1x bucket. A pair can now sit anywhere in the
    // eight, so the signature is taken over mains and supplementaries together.
    const pairSignatures = new Set(result.candidates.map((candidate) => (
      [...candidate.main, ...candidate.supp]
        .filter((n) => [1, 2, 3, 4, 5, 6, 7, 8].includes(n))
        .sort((a, b) => a - b)
        .join(",")
    )));
    expect(pairSignatures.size).toBeGreaterThanOrEqual(20);
    expect(trace.join("\n")).toContain("Bucket Coverage Planner Full coverage");
    expect(trace.join("\n")).toContain("accepted coverage signature");
  });

  it("keeps undrawn requirements random when they are ignored by the coverage planner", () => {
    const trace: string[] = [];
    const monthlyOptions = createMonthlyBucketOptions(2, [], false);
    monthlyOptions.constraints.undrawn = 4;
    monthlyOptions.buckets.undrawn = new Set<number>([9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
    monthlyOptions.buckets.times1 = new Set<number>([1, 2, 3, 4, 5, 6, 7, 8]);
    const result = withVaryingRandom(20261226, () => (generateCandidates as (...innerArgs: any[]) => ReturnType<typeof generateCandidates>)(
      28,
      [],
      knobs,
      (msg: string) => trace.push(msg),
      [],
      [],
      false,
      0,
      [],
      [9, 10],
      [],
      undefined,
      0,
      0,
      1,
      0,
      [],
      0,
      0,
      0,
      0,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      {
        ...monthlyOptions,
        bucketCoveragePlanner: { enabled: true, ignoredBucketKeys: ["undrawn"] },
      },
      1,
    ));

    expect(result.candidates).toHaveLength(28);
    // The planner cycles every pair from the 1x bucket. A pair can now sit anywhere in the
    // eight, so the signature is taken over mains and supplementaries together.
    const pairSignatures = new Set(result.candidates.map((candidate) => (
      [...candidate.main, ...candidate.supp]
        .filter((n) => [1, 2, 3, 4, 5, 6, 7, 8].includes(n))
        .sort((a, b) => a - b)
        .join(",")
    )));
    expect(pairSignatures.size).toBeGreaterThanOrEqual(20);
    // The forced pair sits inside the 0x bucket now, so the planner reports it as forced.
    expect(trace.join("\n")).toContain("0x req 4, forced 2, random fill");
    expect(trace.join("\n")).toContain("Bucket Coverage Planner Full coverage");
  });
});
