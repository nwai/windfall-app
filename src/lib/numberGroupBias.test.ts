import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  GROUP_MODES, GROUP_SIZE_BY_MODE, GROUP_MODE_LABELS, fairSharePercent,
  groupKeys, groupMembers, groupLabel, groupKeyForNumber,
  defaultBiases, anyBiasSet, biasSummary, buildGroupBiasOverlap,
  groupWindowHits,
  groupWindowSharePercent, fairGroupSharePercent, typicalSharePercentSwing,
} from "./numberGroupBias";

describe("equal groups at both granularities", () => {
  it("offers exactly the two modes, named for the group size", () => {
    expect([...GROUP_MODES]).toEqual(["nines", "fives"]);
    expect(GROUP_SIZE_BY_MODE.nines).toBe(9);
    expect(GROUP_SIZE_BY_MODE.fives).toBe(5);
    expect(GROUP_MODE_LABELS.nines).toBe("Five groups of nine");
    expect(GROUP_MODE_LABELS.fives).toBe("Nine groups of five");
  });

  it("covers 1-45 exactly once in each mode", () => {
    for (const mode of GROUP_MODES) {
      const all = groupKeys(mode).flatMap((k) => [...groupMembers(mode, k)]);
      expect(all.slice().sort((a, b) => a - b)).toEqual(Array.from({ length: 45 }, (_, i) => i + 1));
      expect(new Set(all).size).toBe(45);
    }
  });

  it("gives every group of a mode the same size, and the counts multiply to 45", () => {
    for (const mode of GROUP_MODES) {
      const keys = groupKeys(mode);
      for (const k of keys) expect(groupMembers(mode, k).length).toBe(GROUP_SIZE_BY_MODE[mode]);
      expect(keys.length * GROUP_SIZE_BY_MODE[mode]).toBe(45);
    }
    expect(groupKeys("nines").length).toBe(5);
    expect(groupKeys("fives").length).toBe(9);
  });

  it("reports each mode's fair share of an eight-number draw", () => {
    expect(fairSharePercent("nines")).toBeCloseTo(20, 10);
    expect(fairSharePercent("fives")).toBeCloseTo(100 / 9, 10);
  });

  it("keeps the nines keys unchanged, so presets saved before the second mode still restore", () => {
    expect([...groupKeys("nines")]).toEqual(["group1", "group2", "group3", "group4", "group5"]);
  });

  it("uses distinct keys per mode, so one mode's values cannot be read as the other's", () => {
    const overlap = groupKeys("nines").filter((k) => groupKeys("fives").includes(k));
    expect(overlap).toEqual([]);
  });

  it("labels a group by the numbers it actually contains", () => {
    expect(groupLabel("nines", "group1")).toBe("1-9");
    expect(groupLabel("nines", "group5")).toBe("37-45");
    expect(groupLabel("fives", "fifth1")).toBe("1-5");
    expect(groupLabel("fives", "fifth9")).toBe("41-45");
  });

  it("maps each number to the group that contains it, in each mode", () => {
    for (const mode of GROUP_MODES) {
      for (const k of groupKeys(mode)) {
        for (const n of groupMembers(mode, k)) expect(groupKeyForNumber(mode, n)).toBe(k);
      }
    }
  });

  it("rejects anything outside 1-45 and non-integers, in each mode", () => {
    for (const mode of GROUP_MODES) {
      for (const bad of [0, -1, 46, 100, 1.5, NaN, Infinity]) {
        expect(groupKeyForNumber(mode, bad)).toBeNull();
      }
    }
  });

  it("returns an unknown key as empty rather than guessing", () => {
    expect(groupMembers("nines", "fifth1")).toEqual([]);
    expect(groupLabel("fives", "group1")).toBe("");
  });

  it("starts neutral in both modes", () => {
    for (const mode of GROUP_MODES) {
      const d = defaultBiases(mode);
      expect(Object.keys(d).length).toBe(groupKeys(mode).length);
      for (const k of groupKeys(mode)) expect(d[k]).toBe(0);
      expect(anyBiasSet(mode, d)).toBe(false);
    }
  });

  it("only counts a bias belonging to the active mode", () => {
    // a nines value must not make the fives mode look set
    expect(anyBiasSet("fives", { group1: 5 })).toBe(false);
    expect(anyBiasSet("nines", { group1: 5 })).toBe(true);
  });

  it("summarises the set groups by their number ranges", () => {
    expect(biasSummary("nines", { group1: 3, group4: -2 })).toBe("1-9 +3, 28-36 -2");
    expect(biasSummary("fives", { fifth2: 1 })).toBe("6-10 +1");
    expect(biasSummary("nines", {})).toBe("");
  });

  it("ignores values that are not finite numbers", () => {
    expect(anyBiasSet("nines", { group1: NaN })).toBe(false);
    expect(biasSummary("nines", { group1: Infinity })).toBe("");
  });
});

describe("overlap with decade bias", () => {
  it("is inactive unless both controls are set", () => {
    expect(buildGroupBiasOverlap({}, "nines", {}).active).toBe(false);
    expect(buildGroupBiasOverlap({ decade1x: 3 }, "nines", {}).active).toBe(false);
    expect(buildGroupBiasOverlap({}, "nines", { group2: 3 }).active).toBe(false);
    expect(buildGroupBiasOverlap({ decade1x: 3 }, "nines", { group2: 3 }).active).toBe(true);
  });

  it("finds the numbers the two controls disagree about, in nines", () => {
    // decade1x is 10-19 and group2 is 10-18, so 19 is boosted by one and cut by the other
    const o = buildGroupBiasOverlap({ decade1x: 2 }, "nines", { group3: -2 });
    expect(o.opposed).toEqual([19]);
    expect(o.summary).toContain("pull against each other on 1 number (19)");
  });

  it("finds them in fives too, where the boundaries fall differently", () => {
    // decade0x is 1-9 and fifth2 is 6-10, so 10 is in decade1x: only 6-9 clash
    const o = buildGroupBiasOverlap({ decade0x: 2 }, "fives", { fifth2: -2 });
    expect(o.opposed).toEqual([6, 7, 8, 9]);
    expect(o.compounded).toEqual([]);
  });

  it("finds numbers where both push the same way", () => {
    const o = buildGroupBiasOverlap({ decade2x: 2 }, "nines", { group3: 2 });
    expect(o.compounded).toEqual([20, 21, 22, 23, 24, 25, 26, 27]);
    expect(o.opposed).toEqual([]);
  });

  it("separates opposing from compounding in the same setting", () => {
    const o = buildGroupBiasOverlap({ decade2x: 2, decade3x: -2 }, "nines", { group4: 2 });
    expect(o.compounded).toEqual([28, 29]);
    expect(o.opposed).toEqual([30, 31, 32, 33, 34, 35, 36]);
    expect(o.summary).toContain("compound on 2 numbers");
  });

  it("treats a zero setting as not set, so it never reports a phantom clash", () => {
    const o = buildGroupBiasOverlap({ decade2x: 0 }, "nines", { group3: 4 });
    expect(o.active).toBe(false);
    expect(o.opposed).toEqual([]);
  });

  it("ignores a value belonging to the other mode", () => {
    // fifth3 means nothing while nines is active, so there is no overlap to report
    const o = buildGroupBiasOverlap({ decade2x: 3 }, "nines", { fifth3: -4 });
    expect(o.active).toBe(false);
    expect(o.opposed).toEqual([]);
  });

  it("says plainly that neither control shows the clash by itself", () => {
    expect(buildGroupBiasOverlap({ decade1x: 1 }, "nines", { group2: 1 }).summary)
      .toContain("neither control shows this on its own");
  });
});

describe("the module's own claims", () => {
  const src = readFileSync(join(__dirname, "numberGroupBias.ts"), "utf8");

  it("makes no predictive claim", () => {
    expect(src).toContain("cannot change how often a chosen number is drawn");
    expect(src).toContain("8/45");
    expect(src).not.toMatch(/\b(predicts|more likely to be drawn|improves your odds)\b/i);
  });

  it("records both tested results, not just the convenient one", () => {
    expect(src).toContain("p = 0.068");
    expect(src).toContain("p = 0.80");
  });

  it("explains why the modes are alternatives rather than a pair", () => {
    expect(src).toMatch(/never both at once/i);
    expect(src).toContain("43x");
  });
});

describe("window hit totals per group", () => {
  const counts = (pairs: [number, number][]) => new Map<number, number>(pairs);

  it("totals the counts of the numbers in each group", () => {
    const t = groupWindowHits("nines", counts([[1, 3], [9, 2], [10, 5], [45, 1]]));
    expect(t.group1).toBe(5);   // 1 and 9
    expect(t.group2).toBe(5);   // 10
    expect(t.group5).toBe(1);   // 45
    expect(t.group3).toBe(0);
  });

  it("totals against the active mode's boundaries", () => {
    // 10 is in group2 under nines (10-18) but fifth2 under fives (6-10)
    expect(groupWindowHits("nines", counts([[10, 4]])).group2).toBe(4);
    expect(groupWindowHits("fives", counts([[10, 4]])).fifth2).toBe(4);
    expect(groupWindowHits("fives", counts([[10, 4]])).fifth3).toBe(0);
  });

  it("returns a zero for every group when the window is empty", () => {
    for (const mode of GROUP_MODES) {
      const t = groupWindowHits(mode, counts([]));
      expect(Object.keys(t).length).toBe(groupKeys(mode).length);
      expect(Object.values(t).every((v) => v === 0)).toBe(true);
    }
  });

  it("survives a missing map rather than throwing", () => {
    expect(Object.values(groupWindowHits("fives", undefined)).every((v) => v === 0)).toBe(true);
  });

  it("ignores numbers outside 1-45 and non-counts", () => {
    const t = groupWindowHits("nines", counts([[0, 9], [46, 9], [100, 9], [5, 2]]));
    expect(t.group1).toBe(2);
    expect(Object.values(t).reduce((a, b) => a + b, 0)).toBe(2);
    expect(groupWindowHits("nines", counts([[5, NaN], [6, -3]])).group1).toBe(0);
  });

  it("makes the totals sum to the window total, so nothing is double counted", () => {
    const c = counts(Array.from({ length: 45 }, (_, i) => [i + 1, i + 1] as [number, number]));
    const want = (45 * 46) / 2;
    for (const mode of GROUP_MODES) {
      const t = groupWindowHits(mode, c);
      expect(Object.values(t).reduce((a, b) => a + b, 0)).toBe(want);
    }
  });
});

describe("group shares as percentages", () => {
  const counts = (pairs: [number, number][]) => new Map<number, number>(pairs);

  it("gives a group's share of the window's appearances", () => {
    // 72 appearances, 10 of them in 11-15: 13.888...%
    const c = counts([[11, 4], [12, 3], [13, 3], [1, 30], [20, 32]]);
    expect(groupWindowSharePercent("fives", "fifth3", c)).toBeCloseTo(1000 / 72, 10);
  });

  it("is zero for an empty window rather than NaN", () => {
    expect(groupWindowSharePercent("fives", "fifth3", counts([]))).toBe(0);
    expect(groupWindowSharePercent("nines", "group1", undefined)).toBe(0);
  });

  it("has all the groups' shares sum to 100", () => {
    const c = counts(Array.from({ length: 45 }, (_, i) => [i + 1, (i % 4) + 1] as [number, number]));
    for (const mode of GROUP_MODES) {
      const total = groupKeys(mode).reduce((sum, k) => sum + groupWindowSharePercent(mode, k, c), 0);
      expect(total).toBeCloseTo(100, 8);
    }
  });

  it("gives the fair share from the number of groups", () => {
    expect(fairGroupSharePercent("nines")).toBeCloseTo(20, 10);
    expect(fairGroupSharePercent("fives")).toBeCloseTo(100 / 9, 10);
  });

  it("reports a typical swing that shrinks as the window grows", () => {
    const small = typicalSharePercentSwing("fives", 9);
    const large = typicalSharePercentSwing("fives", 400);
    expect(small).toBeGreaterThan(large);
    // a nine-draw window: one appearance is 1.39 points, and the swing exceeds it
    expect(small).toBeGreaterThan(100 / 72);
    expect(small).toBeCloseTo(3.396, 2);
  });

  it("scales as one over the square root of the window", () => {
    const a = typicalSharePercentSwing("nines", 25);
    const b = typicalSharePercentSwing("nines", 100);
    expect(a / b).toBeCloseTo(2, 6);
  });

  it("is zero for a window with no draws", () => {
    for (const mode of GROUP_MODES) {
      expect(typicalSharePercentSwing(mode, 0)).toBe(0);
      expect(typicalSharePercentSwing(mode, -1)).toBe(0);
      expect(typicalSharePercentSwing(mode, NaN)).toBe(0);
    }
  });
});
