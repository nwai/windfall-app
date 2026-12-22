import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  GROUP_KEYS, GROUP_MEMBERS, GROUP_LABELS, GROUP_SIZE,
  groupKeyForNumber, defaultMainGroupBiases, buildGroupBiasOverlap,
} from "./numberGroupBias";

describe("equal number groups", () => {
  it("covers 1-45 exactly once, nine numbers each", () => {
    const all = GROUP_KEYS.flatMap((k) => [...GROUP_MEMBERS[k]]);
    expect(all.length).toBe(45);
    expect(new Set(all).size).toBe(45);
    expect(all.slice().sort((a, b) => a - b)).toEqual(Array.from({ length: 45 }, (_, i) => i + 1));
    for (const k of GROUP_KEYS) expect(GROUP_MEMBERS[k].length).toBe(GROUP_SIZE);
  });

  it("every group has the same fair share, unlike decades", () => {
    // the whole point: 9/45 for all five, where decades run 9, 10, 10, 10, 6
    for (const k of GROUP_KEYS) expect(GROUP_MEMBERS[k].length / 45).toBeCloseTo(0.2, 10);
  });

  it("labels say exactly which numbers are in the group", () => {
    for (const k of GROUP_KEYS) {
      const members = GROUP_MEMBERS[k];
      expect(GROUP_LABELS[k]).toBe(`${members[0]}-${members[members.length - 1]}`);
    }
  });

  it("maps each number to the group that contains it", () => {
    for (const k of GROUP_KEYS) {
      for (const n of GROUP_MEMBERS[k]) expect(groupKeyForNumber(n)).toBe(k);
    }
  });

  it("rejects anything outside 1-45, and non-integers", () => {
    for (const bad of [0, -1, 46, 100, 1.5, NaN, Infinity]) {
      expect(groupKeyForNumber(bad)).toBeNull();
    }
  });

  it("starts neutral", () => {
    for (const k of GROUP_KEYS) expect(defaultMainGroupBiases[k]).toBe(0);
  });
});

describe("overlap with decade bias", () => {
  it("is inactive unless both controls are set", () => {
    expect(buildGroupBiasOverlap({}, {}).active).toBe(false);
    expect(buildGroupBiasOverlap({ decade1x: 3 }, {}).active).toBe(false);
    expect(buildGroupBiasOverlap({}, { group2: 3 }).active).toBe(false);
    expect(buildGroupBiasOverlap({ decade1x: 3 }, { group2: 3 }).active).toBe(true);
  });

  it("finds the numbers the two controls disagree about", () => {
    // decade1x is 10-19 and group2 is 10-18, so 19 is boosted by one and cut by the other
    const o = buildGroupBiasOverlap({ decade1x: 2 }, { group3: -2 });
    expect(o.opposed).toEqual([19]);
    expect(o.compounded).toEqual([]);
    expect(o.summary).toContain("pull against each other on 1 number (19)");
  });

  it("finds numbers where both push the same way", () => {
    const o = buildGroupBiasOverlap({ decade2x: 2 }, { group3: 2 });
    // decade2x is 20-29, group3 is 19-27, so 20-27 get both boosts
    expect(o.compounded).toEqual([20, 21, 22, 23, 24, 25, 26, 27]);
    expect(o.opposed).toEqual([]);
  });

  it("separates opposing from compounding in the same setting", () => {
    const o = buildGroupBiasOverlap({ decade2x: 2, decade3x: -2 }, { group4: 2 });
    // group4 is 28-36: 28,29 are decade2x (+ and +, compound); 30-36 are decade3x (- and +, opposed)
    expect(o.compounded).toEqual([28, 29]);
    expect(o.opposed).toEqual([30, 31, 32, 33, 34, 35, 36]);
    expect(o.summary).toContain("pull against each other");
    expect(o.summary).toContain("compound on 2 numbers");
  });

  it("treats a zero setting as not set, so it never reports a phantom clash", () => {
    const o = buildGroupBiasOverlap({ decade2x: 0 }, { group3: 4 });
    expect(o.active).toBe(false);
    expect(o.opposed).toEqual([]);
    expect(o.compounded).toEqual([]);
  });

  it("ignores values that are not finite numbers", () => {
    const o = buildGroupBiasOverlap({ decade2x: NaN }, { group3: 4 });
    expect(o.active).toBe(false);
  });

  it("says plainly that neither control shows the clash by itself", () => {
    const o = buildGroupBiasOverlap({ decade1x: 1 }, { group2: 1 });
    expect(o.summary).toContain("neither control shows this on its own");
  });

  it("makes no predictive claim anywhere in the module", () => {
    // guards the honesty requirement at the source
    const src = readFileSync(join(__dirname, "numberGroupBias.ts"), "utf8");
    expect(src).toContain("cannot change how often a chosen number is drawn");
    expect(src).toContain("8/45");
    expect(src).not.toMatch(/\b(predicts|more likely to be drawn|improves your odds)\b/i);
  });
});
