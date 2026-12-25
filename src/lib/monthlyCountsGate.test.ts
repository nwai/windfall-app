import { describe, expect, it } from "vitest";
import type { MonthlyBucketSets, MonthlyFrequencyConstraints } from "./monthlyDrawSummary";
import {
  MONTHLY_FREQUENCY_KEYS,
  describeMonthlyCountsGate,
  maxMonthlyFrequencyConstraints,
  resolveMonthlyCountsGate,
  zeroMonthlyFrequencyConstraints,
} from "./monthlyCountsGate";

const counts = (partial: Partial<MonthlyFrequencyConstraints>): MonthlyFrequencyConstraints => ({
  ...zeroMonthlyFrequencyConstraints(),
  ...partial,
});

const buckets = (): MonthlyBucketSets => ({
  undrawn: new Set([1, 2, 3]),
  times1: new Set([4, 5, 6]),
  times2: new Set([7, 8]),
  times3: new Set([9]),
  times4: new Set([10]),
  times5: new Set([11]),
  times6: new Set([12]),
  times7: new Set([13]),
  times8: new Set([14]),
});

const gateOf = (overrides: Partial<Parameters<typeof resolveMonthlyCountsGate>[0]> = {}) => resolveMonthlyCountsGate({
  construction: null,
  acceptanceNeeds: null,
  monthlyOrigin: null,
  buckets: buckets(),
  fillScope: "entry",
  ...overrides,
});

describe("the merged minimums", () => {
  it("takes the element-wise maximum across the three sources", () => {
    const gate = gateOf({
      construction: counts({ undrawn: 1, times1: 5 }),
      acceptanceNeeds: counts({ undrawn: 3, times2: 2 }),
      monthlyOrigin: counts({ times1: 2, times3: 4 }),
    });
    expect(gate.counts.undrawn).toBe(3);
    expect(gate.counts.times1).toBe(5);
    expect(gate.counts.times2).toBe(2);
    expect(gate.counts.times3).toBe(4);
  });

  it("totals the merged minimums, not the sum of the sources", () => {
    const gate = gateOf({
      construction: counts({ undrawn: 3 }),
      acceptanceNeeds: counts({ undrawn: 3 }),
    });
    expect(gate.total).toBe(3);
  });

  it("never lets a negative count reduce a minimum another source asked for", () => {
    const gate = gateOf({
      construction: counts({ undrawn: 2 }),
      acceptanceNeeds: { ...zeroMonthlyFrequencyConstraints(), undrawn: -5 },
    });
    expect(gate.counts.undrawn).toBe(2);
  });

  it("treats a missing source as asking for nothing", () => {
    expect(maxMonthlyFrequencyConstraints(null, undefined)).toEqual(zeroMonthlyFrequencyConstraints());
  });

  it("covers every frequency key", () => {
    const every = Object.fromEntries(MONTHLY_FREQUENCY_KEYS.map((key) => [key, 1])) as MonthlyFrequencyConstraints;
    expect(gateOf({ construction: every }).total).toBe(MONTHLY_FREQUENCY_KEYS.length);
  });
});

describe("which sources are named", () => {
  it("names only the sources that asked for at least one number", () => {
    const gate = gateOf({
      construction: counts({ undrawn: 2 }),
      acceptanceNeeds: zeroMonthlyFrequencyConstraints(),
      monthlyOrigin: counts({ times1: 1 }),
    });
    expect(gate.contributing).toEqual(["construction", "monthlyOrigin"]);
  });

  it("does not name a switched-on source whose counts are all zero", () => {
    const gate = gateOf({ construction: counts({ undrawn: 1 }), acceptanceNeeds: zeroMonthlyFrequencyConstraints() });
    expect(gate.contributing).not.toContain("acceptanceNeeds");
  });

  it("names Monthly Origin, which the old receipt line never mentioned", () => {
    expect(gateOf({ monthlyOrigin: counts({ times2: 3 }) }).contributing).toEqual(["monthlyOrigin"]);
  });
});

describe("whether the gate is open", () => {
  it("opens when something was asked for and the month has buckets", () => {
    const gate = gateOf({ construction: counts({ undrawn: 2 }) });
    expect(gate.open).toBe(true);
    expect(gate.shutBecause).toBeNull();
    if (gate.open) expect(gate.buckets.undrawn.has(1)).toBe(true);
  });

  it("shuts when nothing was asked for", () => {
    const gate = gateOf({ construction: zeroMonthlyFrequencyConstraints() });
    expect(gate.open).toBe(false);
    expect(gate.shutBecause).toBe("nothing-asked");
  });

  it("shuts when minimums were asked for but the month has no buckets", () => {
    // Reachable: Monthly Origin on with an incomplete month prefix leaves
    // currentBuckets null. The generator gets nothing; the receipt used to
    // print the counts as though it had.
    const gate = gateOf({ construction: counts({ undrawn: 3 }), buckets: null });
    expect(gate.open).toBe(false);
    expect(gate.shutBecause).toBe("no-buckets");
    expect(gate.counts.undrawn).toBe(3);
  });

  it("reports nothing-asked ahead of no-buckets when both hold", () => {
    expect(gateOf({ buckets: null }).shutBecause).toBe("nothing-asked");
  });
});

describe("what the receipt is told", () => {
  it("states the minimums in force, the scope and the sources when open", () => {
    const line = describeMonthlyCountsGate(gateOf({
      construction: counts({ undrawn: 3 }),
      acceptanceNeeds: counts({ times1: 5 }),
    }));
    expect(line).toContain("0x>=3");
    expect(line).toContain("1x>=5");
    expect(line).toContain("the six played");
    expect(line).toContain("Construction + MiAN");
  });

  it("says the drawn eight when Monthly Origin fills all eight slots", () => {
    const line = describeMonthlyCountsGate(gateOf({ monthlyOrigin: counts({ undrawn: 1 }), fillScope: "draw" }));
    expect(line).toContain("the drawn eight");
    expect(line).not.toContain("the six played");
  });

  it("says plainly that nothing was applied when the buckets are missing", () => {
    const line = describeMonthlyCountsGate(gateOf({ construction: counts({ undrawn: 3 }), buckets: null }));
    expect(line).toContain("NOT APPLIED");
    expect(line).toContain("no minimum reached the generator");
    // the figure that was asked for is still shown, so the gap is visible
    expect(line).toContain("0x>=3");
  });

  it("reports Off, with no counts, when nothing was asked for", () => {
    const line = describeMonthlyCountsGate(gateOf());
    expect(line).toBe("Off: no minimums asked for");
    expect(line).not.toContain(">=");
  });

  it("never reports an applied minimum the generator was not given", () => {
    for (const bucketSets of [buckets(), null]) {
      const gate = gateOf({ construction: counts({ undrawn: 3 }), buckets: bucketSets });
      const line = describeMonthlyCountsGate(gate);
      expect(line.includes("NOT APPLIED")).toBe(!gate.open);
    }
  });
});
