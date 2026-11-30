import { describe, expect, it } from "vitest";
import {
  buildMonthlyEntryCapRule,
  entryMeetsMonthlyCaps,
  monthlyCapsSatisfiable,
  monthlyCapViolations,
} from "./monthlyEntryCaps";
import { MONTHLY_BUCKET_KEYS, type MonthlyBucketSets, type MonthlyFrequencyConstraints } from "./monthlyDrawSummary";

const buckets = (entries: Partial<Record<keyof MonthlyBucketSets, number[]>>): MonthlyBucketSets => {
  const sets = {} as MonthlyBucketSets;
  for (const key of MONTHLY_BUCKET_KEYS) sets[key] = new Set(entries[key] ?? []);
  return sets;
};
const counts = (entries: Partial<MonthlyFrequencyConstraints>): MonthlyFrequencyConstraints => ({
  undrawn: 0, times1: 0, times2: 0, times3: 0, times4: 0, times5: 0, times6: 0, times7: 0, times8: 0, ...entries,
});
// 31 undrawn, 12 once-drawn, 2 twice-drawn: the shape of a real mid-month state.
const sets = buckets({
  undrawn: Array.from({ length: 31 }, (_, i) => i + 1),
  times1: Array.from({ length: 12 }, (_, i) => i + 32),
  times2: [44, 45],
});

describe("buildMonthlyEntryCapRule", () => {
  it("is inactive when nothing is clicked", () => {
    const rule = buildMonthlyEntryCapRule(counts({}));
    expect(rule.inactive).toBe(true);
    expect(rule.clickedTotal).toBe(0);
    expect(entryMeetsMonthlyCaps([1, 2, 3, 4, 5, 6], sets, rule)).toBe(true);
  });

  it("goes strict once the clicked total reaches the entry size", () => {
    expect(buildMonthlyEntryCapRule(counts({ undrawn: 5 })).clickedBucketsOnly).toBe(false);
    expect(buildMonthlyEntryCapRule(counts({ undrawn: 6 })).clickedBucketsOnly).toBe(true);
    expect(buildMonthlyEntryCapRule(counts({ undrawn: 5, times1: 2, times2: 1 })).clickedBucketsOnly).toBe(true);
  });

  it("ignores rubbish values rather than trusting them", () => {
    const rule = buildMonthlyEntryCapRule({ ...counts({}), undrawn: -3, times1: 2.7, times2: NaN } as MonthlyFrequencyConstraints);
    expect(rule.caps.undrawn).toBe(0);
    expect(rule.caps.times1).toBe(2);
    expect(rule.caps.times2).toBe(0);
  });
});

describe("entryMeetsMonthlyCaps with a full 8-number selection", () => {
  // The case that used to dead-end: 5 undrawn + 2 once-drawn + 1 twice-drawn.
  const rule = buildMonthlyEntryCapRule(counts({ undrawn: 5, times1: 2, times2: 1 }));

  it("accepts a line that is a valid subset of the described draw", () => {
    expect(entryMeetsMonthlyCaps([1, 2, 3, 4, 5, 32], sets, rule)).toBe(true);   // 5 undrawn + 1 once
    expect(entryMeetsMonthlyCaps([1, 2, 3, 4, 32, 33], sets, rule)).toBe(true);  // 4 undrawn + 2 once
    expect(entryMeetsMonthlyCaps([1, 2, 3, 32, 33, 44], sets, rule)).toBe(true); // 3 + 2 + 1
  });

  it("rejects a line that exceeds a bucket's cap", () => {
    expect(entryMeetsMonthlyCaps([1, 2, 3, 4, 5, 6], sets, rule)).toBe(false); // 6 undrawn > cap 5
    expect(monthlyCapViolations([1, 2, 3, 4, 5, 6], sets, rule)).toEqual(["undrawn"]);
    expect(entryMeetsMonthlyCaps([1, 2, 3, 32, 33, 34], sets, rule)).toBe(false); // 3 once-drawn > cap 2
  });

  it("is satisfiable, which the old minimum reading was not", () => {
    expect(monthlyCapsSatisfiable(sets, rule)).toBe(true);
    expect(rule.clickedTotal).toBe(8);
  });
});

describe("unclicked buckets", () => {
  it("are closed once the clicked total reaches six", () => {
    const rule = buildMonthlyEntryCapRule(counts({ undrawn: 6 }));
    expect(entryMeetsMonthlyCaps([1, 2, 3, 4, 5, 6], sets, rule)).toBe(true);
    expect(entryMeetsMonthlyCaps([1, 2, 3, 4, 5, 32], sets, rule)).toBe(false);
    expect(monthlyCapViolations([1, 2, 3, 4, 5, 32], sets, rule)).toEqual(["times1"]);
  });

  it("stay free below six, so a small selection remains usable", () => {
    const rule = buildMonthlyEntryCapRule(counts({ undrawn: 2 }));
    expect(rule.clickedBucketsOnly).toBe(false);
    expect(entryMeetsMonthlyCaps([1, 2, 32, 33, 34, 44], sets, rule)).toBe(true);
    // the clicked bucket is still capped
    expect(entryMeetsMonthlyCaps([1, 2, 3, 32, 33, 44], sets, rule)).toBe(false);
  });
});

describe("monthlyCapsSatisfiable", () => {
  it("reports an impossible rule instead of letting generation grind", () => {
    const thin = buckets({ undrawn: [1, 2], times1: [32] });
    // Strict rule naming only buckets that together hold fewer than six usable numbers.
    const rule = buildMonthlyEntryCapRule(counts({ undrawn: 5, times1: 2 }));
    expect(monthlyCapsSatisfiable(thin, rule)).toBe(false);
  });

  it("counts exclusions against the headroom", () => {
    const rule = buildMonthlyEntryCapRule(counts({ undrawn: 6 }));
    expect(monthlyCapsSatisfiable(sets, rule)).toBe(true);
    const excluded = new Set(Array.from({ length: 27 }, (_, i) => i + 1));
    expect(monthlyCapsSatisfiable(sets, rule, 6, excluded)).toBe(false);
  });
});
