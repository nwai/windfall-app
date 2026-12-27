import { describe, expect, it } from "vitest";

import { generateRwR45Candidates } from "./rwr45Candidates";
import type { MonthlyBucketSets, MonthlyFrequencyConstraints } from "./monthlyDrawSummary";
import { buildOddEvenRatioQuotas, candidateOddEvenRatio } from "./oddEvenRatios";
import { analyzeRwR45OddEven } from "./rwr45OddEven";

const seededRandom = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
};

const bucketSets = (entries: Partial<Record<keyof MonthlyBucketSets, number[]>>): MonthlyBucketSets => ({
  undrawn: new Set(entries.undrawn ?? []),
  times1: new Set(entries.times1 ?? []),
  times2: new Set(entries.times2 ?? []),
  times3: new Set(entries.times3 ?? []),
  times4: new Set(entries.times4 ?? []),
  times5: new Set(entries.times5 ?? []),
  times6: new Set(entries.times6 ?? []),
  times7: new Set(entries.times7 ?? []),
  times8: new Set(entries.times8 ?? []),
});

const constraints = (partial: Partial<MonthlyFrequencyConstraints>): MonthlyFrequencyConstraints => ({
  undrawn: 0,
  times1: 0,
  times2: 0,
  times3: 0,
  times4: 0,
  times5: 0,
  times6: 0,
  times7: 0,
  times8: 0,
  ...partial,
});

const countFromSet = (numbers: number[], set: Set<number>): number => (
  numbers.filter((number) => set.has(number)).length
);

describe("generateRwR45Candidates", () => {
  it("leaves the original seeded construction unchanged when no ratios are selected", () => {
    for (const options of [{}, { forcedNumbers: [7, 12], excludedNumbers: [1, 45] }, {
      monthlyAcceptanceNeeds: { buckets: bucketSets({ undrawn: [1, 2, 3], times1: [4, 5, 6] }), constraints: constraints({ undrawn: 1 }) },
    }]) {
      expect(generateRwR45Candidates(seededRandom(20261027), { ...options, oddEvenRatios: [] }))
        .toEqual(generateRwR45Candidates(seededRandom(20261027), options));
    }
  });

  it("allocates seven rows using the same selected WFMQYH shares as standard generation", () => {
    const oddEvenRatioOptions = [{ ratio: "4:4", count: 6 }, { ratio: "5:3", count: 4 }, { ratio: "3:5", count: 10 }];
    const result = generateRwR45Candidates(seededRandom(17), { oddEvenRatios: ["4:4", "5:3"], oddEvenRatioOptions });
    expect(result.oddEvenQuotas).toEqual({ "4:4": 4, "5:3": 3 });
    expect(result.candidates.map(candidateOddEvenRatio).filter((ratio) => ratio === "4:4")).toHaveLength(4);
    expect(result.candidates.map(candidateOddEvenRatio).filter((ratio) => ratio === "5:3")).toHaveLength(3);
    expect(new Set(result.candidates.flatMap((row) => row.main)).size).toBe(42);
    const mains = new Set(result.candidates.flatMap((row) => row.main));
    expect(result.candidates.every((row) => row.supp.every((n) => !mains.has(n)))).toBe(true);
    expect(result.traceLines.join(" ")).toContain("4:4=4 · 5:3=3");
  });

  it("keeps selected extreme ratios mandatory and discloses relaxed global coverage", () => {
    for (const ratio of ["0:8", "1:7", "2:6", "6:2", "7:1", "8:0"]) {
      const result = generateRwR45Candidates(seededRandom(25), { oddEvenRatios: [ratio] });
      expect(result.candidates).toHaveLength(7);
      expect(result.candidates.every((row) => candidateOddEvenRatio(row) === ratio)).toBe(true);
      expect(result.traceLines.join(" ")).toContain("row-safe fallback/adjustment");
      expect(result.traceLines.join(" ")).not.toContain("42 globally unique mains");
    }
  });

  it("jointly honors parity, forced roles, exclusions and monthly minimums", () => {
    const buckets = bucketSets({ undrawn: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], times1: [11, 12, 13, 14, 15, 16], times3: [18] });
    for (let seed = 0; seed < 40; seed++) {
      const result = generateRwR45Candidates(seededRandom(seed), {
        oddEvenRatios: ["3:5", "4:4"], forcedNumbers: [2, 7], excludedNumbers: [1, 12], debug: true,
        monthlyAcceptanceNeeds: { buckets, constraints: constraints({ undrawn: 3, times1: 2, times3: 1 }) },
      });
      expect(result.candidates).toHaveLength(7);
      for (const row of result.candidates) {
        const numbers = [...row.main, ...row.supp];
        expect(new Set(numbers).size).toBe(8);
        expect(row.main).toHaveLength(6); expect(row.supp).toHaveLength(2);
        expect(row.main).toEqual([...row.main].sort((a, b) => a - b));
        expect(row.supp).toEqual([...row.supp].sort((a, b) => a - b));
        expect(row.main).toEqual(expect.arrayContaining([2, 7]));
        expect(numbers).not.toContain(1); expect(numbers).not.toContain(12);
        expect(countFromSet(numbers, buckets.undrawn)).toBeGreaterThanOrEqual(3);
        expect(countFromSet(numbers, buckets.times1)).toBeGreaterThanOrEqual(2);
        expect(numbers).toContain(18);
      }
      expect(result.candidates.filter((row) => candidateOddEvenRatio(row) === "3:5")).toHaveLength(4);
    }
    const forced = [1, 2, 3, 4, 5, 6, 7, 8];
    const fixed = generateRwR45Candidates(seededRandom(8), { forcedNumbers: forced, oddEvenRatios: ["4:4"] });
    expect(fixed.candidates).toHaveLength(7);
    fixed.candidates.forEach((row) => { expect(row.main).toEqual(forced.slice(0, 6)); expect(row.supp).toEqual([7, 8]); });
  });

  it("blocks infeasible ratios rather than silently using unconstrained rows", () => {
    for (const options of [
      { oddEvenRatios: ["4:3"] },
      { oddEvenRatios: ["0:8"], forcedNumbers: [7] },
      { oddEvenRatios: ["8:0"], excludedNumbers: Array.from({ length: 16 }, (_, i) => 2 * i + 1) },
      { oddEvenRatios: ["2:6"], monthlyAcceptanceNeeds: { buckets: bucketSets({ undrawn: [1, 3, 5, 7, 9] }), constraints: constraints({ undrawn: 3 }) } },
    ]) {
      const result = generateRwR45Candidates(seededRandom(1), options);
      expect(result.candidates).toEqual([]);
      expect(result.error).toBeTruthy();
      expect(result.traceLines.join(" ")).toContain(result.error);
    }
  });

  it("rounds to exactly seven rows, including zero allocations, reproducibly across seeds", () => {
    const ratios = Array.from({ length: 9 }, (_, odd) => `${odd}:${8 - odd}`);
    const oddEvenRatioOptions = ratios.map((ratio, i) => ({ ratio, count: i + 1 }));
    for (let seed = 0; seed < 60; seed++) {
      const result = generateRwR45Candidates(seededRandom(seed), { oddEvenRatios: ratios, oddEvenRatioOptions });
      expect(result.oddEvenQuotas).toEqual(buildOddEvenRatioQuotas(7, ratios, oddEvenRatioOptions));
      expect(result.candidates).toHaveLength(7);
      for (const row of result.candidates) expect(new Set([...row.main, ...row.supp]).size).toBe(8);
      for (const [ratio, count] of Object.entries(result.oddEvenQuotas!)) expect(result.candidates.filter((row) => candidateOddEvenRatio(row) === ratio)).toHaveLength(count);
      expect(result).toEqual(generateRwR45Candidates(seededRandom(seed), { oddEvenRatios: ratios, oddEvenRatioOptions }));
    }
  });

  it("matches exhaustive small-pool feasibility without random search", () => {
    const eligible = Array.from({ length: 10 }, (_, i) => i + 1);
    const buckets = bucketSets({ undrawn: [1, 3, 5, 7, 9], times1: [2, 4, 6, 8, 10] });
    const allEight = eligible.flatMap((a, i) => eligible.slice(i + 1).map((b) => eligible.filter((n) => n !== a && n !== b)));
    for (let odd = 0; odd <= 8; odd++) for (let minimum = 0; minimum <= 6; minimum++) {
      const expected = allEight.some((numbers) => numbers.includes(1) && numbers.includes(2)
        && numbers.filter((n) => n % 2).length === odd && countFromSet(numbers, buckets.undrawn) >= minimum);
      const result = analyzeRwR45OddEven({ eligibleNumbers: eligible, forcedNumbers: [1, 2], ratios: [`${odd}:${8 - odd}`], monthly: { buckets, constraints: constraints({ undrawn: minimum }) } });
      expect(!result.error).toBe(expected);
    }
  });

  it("creates exactly seven full candidates with globally unique mains", () => {
    const result = generateRwR45Candidates(seededRandom(20260710));

    expect(result.candidates).toHaveLength(7);
    for (const candidate of result.candidates) {
      expect(candidate.main).toHaveLength(6);
      expect(candidate.supp).toHaveLength(2);
      expect([...candidate.main, ...candidate.supp].every((n) => n >= 1 && n <= 45)).toBe(true);
      expect(new Set([...candidate.main, ...candidate.supp]).size).toBe(8);
      expect(candidate.main).toEqual([...candidate.main].sort((a, b) => a - b));
      expect(candidate.supp).toEqual([...candidate.supp].sort((a, b) => a - b));
    }

    const allMains = result.candidates.flatMap((candidate) => candidate.main);
    expect(allMains).toHaveLength(42);
    expect(new Set(allMains).size).toBe(42);
  });

  it("draws each row's supplementaries from the 39 its own mains leave, not from a global leftover pool", () => {
    // Changed 2026-12-27. The three numbers left over after main partitioning used to
    // be the ONLY supplementary pool, which locked the other 42 out of the role.
    const result = generateRwR45Candidates(seededRandom(12345));
    const mainSet = new Set(result.candidates.flatMap((candidate) => candidate.main));
    const leftoverAfterMains = Array.from({ length: 45 }, (_, index) => index + 1)
      .filter((number) => !mainSet.has(number));
    const suppsUsed = Array.from(new Set(result.candidates.flatMap((candidate) => candidate.supp)));

    // every row's supplementaries come from the numbers that row's own mains leave
    for (const candidate of result.candidates) {
      expect(candidate.supp).toHaveLength(2);
      for (const number of candidate.supp) {
        expect(candidate.main).not.toContain(number);
        expect(number).toBeGreaterThanOrEqual(1);
        expect(number).toBeLessThanOrEqual(45);
      }
    }

    // and the role split is gone: supplementaries are no longer confined to the leftovers
    expect(suppsUsed.length).toBeGreaterThan(leftoverAfterMains.length);
    expect(suppsUsed.some((number) => !leftoverAfterMains.includes(number))).toBe(true);

    // the returned pool is now a report of what was used, not a field drawn from
    expect(result.supplementaryPool).toEqual(suppsUsed.slice().sort((a, b) => a - b));
  });

  it("still puts all 45 numbers in the set of seven", () => {
    // Full coverage is what this mode exists for, so numbers no row's mains reach take
    // the first supplementary slot available - one each, not one per row.
    for (const seed of [12345, 7, 99, 2026]) {
      const result = generateRwR45Candidates(seededRandom(seed));
      const everyNumber = new Set(result.candidates.flatMap((candidate) => [...candidate.main, ...candidate.supp]));
      expect(everyNumber.size, `seed ${seed}`).toBe(45);
    }
  });

  it("records an honest trace explaining the random coverage mode", () => {
    const result = generateRwR45Candidates(seededRandom(7));

    expect(result.traceLines.join("\n")).toContain("PNUaRW45");
    expect(result.traceLines.join("\n")).toContain("Count ignored");
    expect(result.traceLines.join("\n")).toContain("42 globally unique mains");
    expect(result.traceLines.join("\n")).toContain("drawn from the 39 numbers its own mains leave");
    expect(result.traceLines.join("\n")).toContain("no number is locked out of either role");
    expect(result.traceLines.join("\n")).not.toContain("3-number supplementary pool");
  });

  it("honors forced inclusions and exclusions while keeping non-forced main coverage unique", () => {
    const forcedNumbers = [4, 7, 22];
    const excludedNumbers = [1, 2, 3, 44, 45];
    const result = generateRwR45Candidates(seededRandom(20260711), {
      forcedNumbers,
      excludedNumbers,
    });
    const forcedSet = new Set(forcedNumbers);
    const excludedSet = new Set(excludedNumbers);

    expect(result.candidates).toHaveLength(7);
    for (const candidate of result.candidates) {
      const nums = [...candidate.main, ...candidate.supp];
      expect(candidate.main).toHaveLength(6);
      expect(candidate.supp).toHaveLength(2);
      expect(new Set(nums).size).toBe(8);
      expect(forcedNumbers.every((number) => nums.includes(number))).toBe(true);
      expect(nums.some((number) => excludedSet.has(number))).toBe(false);
    }

    const nonForcedMains = result.candidates
      .flatMap((candidate) => candidate.main)
      .filter((number) => !forcedSet.has(number));
    expect(nonForcedMains).toHaveLength(21);
    expect(new Set(nonForcedMains).size).toBe(21);
    expect(result.traceLines.join("\n")).toContain("forced-aware");
    expect(result.traceLines.join("\n")).toContain("exclusions=5");
    expect(result.traceLines.join("\n")).toContain("forced=3");
  });

  it("falls back to row-safe random fill when exclusions make a global 42-main partition impossible", () => {
    const result = generateRwR45Candidates(seededRandom(123), {
      excludedNumbers: [1, 2, 3, 4, 5, 6, 7],
    });
    const excludedSet = new Set([1, 2, 3, 4, 5, 6, 7]);

    expect(result.candidates).toHaveLength(7);
    for (const candidate of result.candidates) {
      const nums = [...candidate.main, ...candidate.supp];
      expect(candidate.main).toHaveLength(6);
      expect(candidate.supp).toHaveLength(2);
      expect(new Set(nums).size).toBe(8);
      expect(nums.some((number) => excludedSet.has(number))).toBe(false);
    }
    expect(result.traceLines.join("\n")).toContain("row-safe fallback");
  });

  it("honors monthly Acceptance Needs minimum counts when supplied", () => {
    const buckets = bucketSets({
      undrawn: [1, 2, 3, 4, 5, 6],
      times1: [7, 8, 9, 10, 11, 12],
      times2: Array.from({ length: 33 }, (_, index) => index + 13),
    });
    const result = generateRwR45Candidates(seededRandom(20260725), {
      monthlyAcceptanceNeeds: {
        constraints: constraints({ undrawn: 2, times1: 1 }),
        buckets,
      },
    });

    expect(result.candidates).toHaveLength(7);
    for (const candidate of result.candidates) {
      const numbers = [...candidate.main, ...candidate.supp];
      expect(numbers).toHaveLength(8);
      expect(new Set(numbers).size).toBe(8);
      expect(countFromSet(numbers, buckets.undrawn)).toBeGreaterThanOrEqual(2);
      expect(countFromSet(numbers, buckets.times1)).toBeGreaterThanOrEqual(1);
    }
    expect(result.traceLines.join("\n")).toContain("monthly Acceptance Needs honored");
    expect(result.traceLines.join("\n")).toContain("0x≥2 · 1x≥1");
  });

  it("explains when a monthly bucket quota structurally repeats the only eligible number", () => {
    const buckets = bucketSets({
      times3: [18],
      times1: Array.from({ length: 44 }, (_, index) => index + 1).filter((number) => number !== 18),
    });
    const result = generateRwR45Candidates(seededRandom(20260812), {
      debug: true,
      monthlyAcceptanceNeeds: {
        constraints: constraints({ times3: 1 }),
        buckets,
      },
    });

    expect(result.candidates).toHaveLength(7);
    for (const candidate of result.candidates) {
      expect([...candidate.main, ...candidate.supp]).toContain(18);
    }

    const trace = result.traceLines.join("\n");
    expect(trace).toContain("3x≥1 has exactly 1 eligible number [18], so every row must include [18]");
    expect(trace).toContain("18 x7");
    expect(trace).toContain("quota pressure, not number strength");
    expect(trace).toContain("PNUaRW45 row 1:");
  });

  it("blocks impossible monthly Acceptance Needs instead of returning false rows", () => {
    const buckets = bucketSets({
      undrawn: [1, 2, 3, 4, 5],
      times1: [6, 7, 8, 9, 10],
      times2: Array.from({ length: 35 }, (_, index) => index + 11),
    });
    const result = generateRwR45Candidates(seededRandom(20260726), {
      monthlyAcceptanceNeeds: {
        constraints: constraints({ undrawn: 5, times1: 4 }),
        buckets,
      },
    });

    expect(result.candidates).toEqual([]);
    expect(result.traceLines.join("\n")).toContain("monthly Acceptance Needs blocked");
    expect(result.traceLines.join("\n")).toContain("requested 9 bucket-required numbers per row");
  });
});
