import { describe, expect, it } from "vitest";
import {
  buildOddEvenRatioFeasibility,
  chooseCount,
  describeOddEvenRatioFeasibility,
} from "../src/lib/oddEvenRatioFeasibility";
import { buildOddEvenRatioQuotas } from "../src/lib/oddEvenRatios";

// The real 2026-12-09 run: exclude-unselected left these eleven, and the generator ground
// through four million attempts before stopping at 2030 of a requested 4000 pool.
const RUN = {
  pool: [2, 3, 13, 19, 27, 28, 29, 30, 31, 32, 42],
  ratios: ["4:4", "5:3", "6:2", "3:5", "7:1"],
  ratioOptions: [
    { ratio: "4:4", count: 4, percent: 30.8 },
    { ratio: "5:3", count: 4, percent: 30.8 },
    { ratio: "6:2", count: 3, percent: 23.1 },
    { ratio: "3:5", count: 1, percent: 7.7 },
    { ratio: "7:1", count: 1, percent: 7.7 },
  ],
};
const build = (over: Parameters<typeof buildOddEvenRatioFeasibility>[2] = {}) =>
  buildOddEvenRatioFeasibility(RUN.pool, RUN.ratios,
    { candidateSize: 8, supplementarySlots: 2, ...over });

describe("chooseCount", () => {
  it("counts combinations exactly, including the degenerate ends", () => {
    expect(chooseCount(6, 3)).toBe(20);
    expect(chooseCount(11, 8)).toBe(165);
    expect(chooseCount(8, 2)).toBe(28);
    expect(chooseCount(45, 8)).toBe(215553195);
    expect(chooseCount(5, 0)).toBe(1);
    expect(chooseCount(5, 5)).toBe(1);
  });

  it("returns zero rather than a fraction when the ask exceeds what is there", () => {
    expect(chooseCount(6, 7)).toBe(0);
    expect(chooseCount(3, -1)).toBe(0);
    expect(chooseCount(2.5, 1)).toBe(0);
  });
});

describe("odd/even ratio feasibility, measured against the real run", () => {
  it("splits the pool the way the run did", () => {
    const f = build();
    expect(f.poolSize).toBe(11);
    expect(f.poolOdd).toBe(6);    // 3, 13, 19, 27, 29, 31
    expect(f.poolEven).toBe(5);   // 2, 28, 30, 32, 42
  });

  it("counts each reachable ratio exactly", () => {
    const sets = Object.fromEntries(build().rows.map(row => [row.ratio, row.sets]));
    expect(sets).toEqual({ "3:5": 20, "4:4": 75, "5:3": 60, "6:2": 10, "7:1": 0 });
    // and those are every eight-number set the pool can form
    expect(20 + 75 + 60 + 10).toBe(chooseCount(11, 8));
  });

  it("names 7:1 as unreachable rather than short, and says what it would take", () => {
    const f = build();
    expect(f.unreachableRatios).toEqual(["7:1"]);
    const blocked = f.rows.find(row => row.ratio === "7:1")!;
    expect(blocked.reachable).toBe(false);
    expect(blocked.needs).toEqual({ odd: 1, even: 0 });
    expect(blocked.sets).toBe(0);
  });

  it("reproduces the shortfalls the real run actually reported", () => {
    // The run's own message: short by 4:4:322, 5:3:469, 6:2:796, 3:5:76, 7:1:307.
    // Two of those are pure arithmetic and should be predicted here from the pool alone;
    // the rest came from the neighbour profile quotas, which this check does not model.
    const allocation = buildOddEvenRatioQuotas(4000, RUN.ratios, RUN.ratioOptions);
    expect(allocation).toEqual({ "4:4": 1231, "5:3": 1231, "6:2": 923, "3:5": 308, "7:1": 307 });

    const rows = Object.fromEntries(build({ allocation, requestedPool: 4000 }).rows.map(r => [r.ratio, r]));

    // 7:1 cannot supply one row, so its whole 307-row share stays empty - exactly the
    // 307 the run reported, because the entire shortfall there was arithmetic.
    expect(rows["7:1"].sets).toBe(0);
    expect(rows["7:1"].allocated).toBe(307);
    expect(rows["7:1"].unfillable).toBe(307);

    // 6:2 is reachable but holds 10 sets = 280 rows against a 923 share: 643 unfillable.
    // The run reported 796 short; the extra 153 came from other quotas, so this check
    // must claim the 643 and not the 796.
    expect(rows["6:2"].sets).toBe(10);
    expect(rows["6:2"].unfillable).toBe(643);
    expect(rows["6:2"].unfillable).toBeLessThan(796);

    // The two widest ratios can cover their shares outright, so the odd/even arithmetic
    // explains none of their reported shortfall. It must not pretend to.
    expect(rows["4:4"].unfillable).toBe(0);
    expect(rows["5:3"].unfillable).toBe(0);
    expect(rows["3:5"].unfillable).toBe(0);
  });

  it("reports the ceiling as an upper bound and never as a promise", () => {
    const f = build({ requestedPool: 4000 });
    expect(f.reachableSets).toBe(165);
    expect(f.rowCeiling).toBe(4620);          // 165 sets x 28 supplementary pairs
    // 4000 sits under the odd/even ceiling, yet the real run still stopped at 2030 because
    // the neighbour profile quotas cut it further. The ceiling must not claim otherwise.
    expect(f.poolShortfall).toBe(0);
    expect(describeOddEvenRatioFeasibility(f))
      .toContain("other active quotas can only lower this, never raise it");
  });

  it("does flag a pool request that the ratios alone cannot cover", () => {
    const f = buildOddEvenRatioFeasibility([1, 2, 3, 4, 5, 6, 7, 8, 9], RUN.ratios,
      { candidateSize: 8, supplementarySlots: 2, requestedPool: 4000 });
    expect(f.rowCeiling).toBeLessThan(4000);
    expect(f.poolShortfall).toBe(4000 - f.rowCeiling);
    expect(describeOddEvenRatioFeasibility(f)).toContain("cannot be built");
  });
});

describe("odd/even ratio feasibility edges", () => {
  it("counts the played six when that is the scope, without mixing the bases", () => {
    const f = buildOddEvenRatioFeasibility(RUN.pool, ["3:3", "4:2", "5:1"], { candidateSize: 6 });
    expect(f.candidateSize).toBe(6);
    expect(Object.fromEntries(f.rows.map(r => [r.ratio, r.sets])))
      .toEqual({ "3:3": 200, "4:2": 150, "5:1": 30 });   // C(6,3)C(5,3), C(6,4)C(5,2), C(6,5)C(5,1)
    expect(f.mismatchedRatios).toEqual([]);
  });

  it("sets aside a ratio whose total does not match the candidate size", () => {
    const f = buildOddEvenRatioFeasibility(RUN.pool, ["4:4", "3:3"], { candidateSize: 8 });
    expect(f.mismatchedRatios).toEqual(["3:3"]);
    expect(f.rows.map(row => row.ratio)).toEqual(["4:4"]);
  });

  it("holds up on empty, malformed and duplicated input", () => {
    expect(buildOddEvenRatioFeasibility([], []).rows).toEqual([]);
    expect(describeOddEvenRatioFeasibility(buildOddEvenRatioFeasibility(null, null))).toBe("");
    expect(buildOddEvenRatioFeasibility(RUN.pool, ["rubbish", "4:4"], { candidateSize: 8 })
      .rows.map(row => row.ratio)).toEqual(["4:4"]);
    expect(buildOddEvenRatioFeasibility([2, 2, 3, 3], ["1:1"], { candidateSize: 2 }).poolSize).toBe(2);
  });

  it("treats negative pool values by parity, not by sign", () => {
    const f = buildOddEvenRatioFeasibility([-3, -2, 1], ["1:1"], { candidateSize: 2 });
    expect(f.poolOdd).toBe(2);
    expect(f.poolEven).toBe(1);
  });
});
