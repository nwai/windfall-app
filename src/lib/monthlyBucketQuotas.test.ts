import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildMonthlyBucketQuotaRule,
  drawMeetsMonthlyQuotas,
  monthlyQuotaShortfalls,
  monthlyQuotasSatisfiable,
  monthlyQuotaViolations,
  WEEKDAY_WINDFALL_DRAW_NUMBERS,
} from "./monthlyBucketQuotas";
import { MONTHLY_BUCKET_KEYS, type MonthlyBucketSets, type MonthlyFrequencyConstraints } from "./monthlyDrawSummary";

const buckets = (entries: Partial<Record<keyof MonthlyBucketSets, number[]>>): MonthlyBucketSets => {
  const s = {} as MonthlyBucketSets;
  for (const key of MONTHLY_BUCKET_KEYS) s[key] = new Set(entries[key] ?? []);
  return s;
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

describe("building the rule", () => {
  it("counts a draw as eight numbers, not an entry of six", () => {
    expect(WEEKDAY_WINDFALL_DRAW_NUMBERS).toBe(8);
  });

  it("is inactive when nothing is clicked", () => {
    const rule = buildMonthlyBucketQuotaRule(counts({}));
    expect(rule.inactive).toBe(true);
    expect(rule.allowedBuckets).toBeNull();
    expect(drawMeetsMonthlyQuotas([1, 2, 3, 4, 5, 6, 7, 8], sets, rule)).toBe(true);
  });

  it("goes strict once the clicked total reaches the draw size", () => {
    const loose = buildMonthlyBucketQuotaRule(counts({ undrawn: 3, times1: 4 }));
    expect(loose.clickedBucketsOnly).toBe(false);
    const strict = buildMonthlyBucketQuotaRule(counts({ undrawn: 3, times1: 5 }));
    expect(strict.clickedTotal).toBe(8);
    expect(strict.clickedBucketsOnly).toBe(true);
    expect(strict.allowedBuckets).toEqual(["undrawn", "times1"]);
  });

  it("ignores rubbish values rather than trusting them", () => {
    const rule = buildMonthlyBucketQuotaRule({ ...counts({}), undrawn: -4, times1: 2.7, times2: NaN } as MonthlyFrequencyConstraints);
    expect(rule.required.undrawn).toBe(0);
    expect(rule.required.times1).toBe(2);
    expect(rule.required.times2).toBe(0);
  });
});

describe("minimums over the eight numbers", () => {
  // The selection Kono reported: 3 undrawn and 5 once-drawn. Impossible over six played
  // numbers, which is why this was read as caps; satisfiable over the drawn eight.
  const rule = buildMonthlyBucketQuotaRule(counts({ undrawn: 3, times1: 5 }));

  it("accepts eight numbers that meet both minimums exactly", () => {
    expect(drawMeetsMonthlyQuotas([1, 2, 3, 32, 33, 34, 35, 36], sets, rule)).toBe(true);
  });

  it("rejects a candidate that falls short, which the caps reading accepted", () => {
    // 3 undrawn + 3 once-drawn is what the six-slot fill actually produced
    expect(drawMeetsMonthlyQuotas([1, 2, 3, 32, 33, 34], sets, rule)).toBe(false);
    expect(monthlyQuotaShortfalls([1, 2, 3, 32, 33, 34], sets, rule)).toEqual({ times1: 2 });
  });

  it("accepts more than the minimum when the bucket is not closed", () => {
    const open = buildMonthlyBucketQuotaRule(counts({ undrawn: 2 }));
    expect(open.clickedBucketsOnly).toBe(false);
    expect(drawMeetsMonthlyQuotas([1, 2, 3, 4, 32, 33, 44, 45], sets, open)).toBe(true);
  });

  it("closes unclicked buckets once the selection describes a whole draw", () => {
    expect(drawMeetsMonthlyQuotas([1, 2, 3, 32, 33, 34, 35, 44], sets, rule)).toBe(false);
    expect(monthlyQuotaViolations([1, 2, 3, 32, 33, 34, 35, 44], sets, rule)).toEqual(["times1", "times2"]);
  });

  it("leaves unclicked buckets open below the draw size", () => {
    const small = buildMonthlyBucketQuotaRule(counts({ undrawn: 2 }));
    expect(drawMeetsMonthlyQuotas([1, 2, 32, 33, 34, 44, 45, 35], sets, small)).toBe(true);
  });

  it("reports a bucket that is closed but used as a negative shortfall", () => {
    expect(monthlyQuotaShortfalls([1, 2, 3, 32, 33, 34, 35, 44], sets, rule)).toEqual({ times1: 1, times2: -1 });
  });
});

describe("satisfiability", () => {
  it("accepts a selection that fits a draw", () => {
    const rule = buildMonthlyBucketQuotaRule(counts({ undrawn: 3, times1: 5 }));
    expect(monthlyQuotasSatisfiable(sets, rule)).toBe(true);
    expect(rule.clickedTotal).toBe(8);
  });

  it("rejects a selection asking for more than a draw holds", () => {
    const rule = buildMonthlyBucketQuotaRule(counts({ undrawn: 5, times1: 5 }));
    expect(rule.clickedTotal).toBe(10);
    expect(monthlyQuotasSatisfiable(sets, rule)).toBe(false);
  });

  it("rejects a selection asking for more from a bucket than it holds", () => {
    const rule = buildMonthlyBucketQuotaRule(counts({ times2: 3 }));
    expect(monthlyQuotasSatisfiable(sets, rule)).toBe(false);   // only 44 and 45 are twice-drawn
  });

  it("counts exclusions against the headroom", () => {
    const rule = buildMonthlyBucketQuotaRule(counts({ times2: 2 }));
    expect(monthlyQuotasSatisfiable(sets, rule)).toBe(true);
    expect(monthlyQuotasSatisfiable(sets, rule, new Set([45]))).toBe(false);
  });
});

describe("the module's own claims", () => {
  const src = readFileSync(join(__dirname, "monthlyBucketQuotas.ts"), "utf8");
  // the doc comment wraps, so compare against a single-spaced form of it
  const flat = src.replace(/\n\s*\*/g, " ").replace(/\s+/g, " ");

  it("records the reversal it makes and why the earlier reading existed", () => {
    expect(flat).toContain("2026-11-27");
    expect(flat).toContain("eight minimums over six numbers is arithmetically impossible");
    expect(flat).toContain("eight minimums over eight numbers is satisfiable");
  });

  it("makes no predictive claim", () => {
    expect(flat).toContain("Draws are independent");
    expect(flat).toContain("improves the chance of winning");
  });
});
