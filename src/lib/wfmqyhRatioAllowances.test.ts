import { describe, expect, it } from "vitest";
import { buildWfmqyhRatioAllowances, describeWfmqyhRatioAllowances } from "./wfmqyhRatioAllowances";
import type { Draw } from "../types";

const draw = (main: number[]): Draw => ({ date: "2026-06-01", main, supp: [] });
// Six draws: four at 3:3, two at 4:2. Deliberately uneven so the shares are checkable by hand.
const window6: Draw[] = [
  draw([1, 3, 5, 2, 4, 6]), draw([7, 9, 11, 8, 10, 12]),
  draw([13, 15, 17, 14, 16, 18]), draw([19, 21, 23, 20, 22, 24]),
  draw([25, 27, 29, 31, 26, 28]), draw([33, 35, 37, 39, 30, 32]),
];
const wholeField = Array.from({ length: 45 }, (_unused, index) => index + 1);

describe("WFMQYH ratio allowances", () => {
  it("allows exactly as many rows as the window drew at each ratio", () => {
    const result = buildWfmqyhRatioAllowances(window6, wholeField);
    expect(result.windowDraws).toBe(6);
    const byRatio = Object.fromEntries(result.rows.map((row) => [row.ratio, row]));
    expect(Object.keys(byRatio).sort()).toEqual(["3:3", "4:2"]);
    // Four real draws at 3:3 and two at 4:2, so four rows and two rows. No arithmetic between.
    expect(byRatio["3:3"].observed).toBe(4);
    expect(byRatio["3:3"].allowance).toBe(4);
    expect(byRatio["4:2"].observed).toBe(2);
    expect(byRatio["4:2"].allowance).toBe(2);
    expect(result.usableTotal).toBe(6);
    expect(result.unbuildable).toBe(0);
  });

  it("does not change with any requested total, because none is used", () => {
    const first = buildWfmqyhRatioAllowances(window6, wholeField);
    const longerWindow = buildWfmqyhRatioAllowances([...window6, draw([1, 3, 5, 2, 4, 6])], wholeField);
    // Adding a real 3:3 draw raises that ratio's allowance by exactly one.
    const before = first.rows.find((row) => row.ratio === "3:3")!.allowance;
    const after = longerWindow.rows.find((row) => row.ratio === "3:3")!.allowance;
    expect(after).toBe(before + 1);
  });

  it("invents no allowance for a ratio the window never produced", () => {
    const result = buildWfmqyhRatioAllowances(window6, wholeField);
    expect(result.rows.some((row) => row.ratio === "6:0")).toBe(false);
    expect(result.rows.some((row) => row.ratio === "5:1")).toBe(false);
  });

  it("reports the pool limit separately from the window's share", () => {
    // Only two odd numbers available, so 3:3 (needs three) cannot be built at all.
    const starved = buildWfmqyhRatioAllowances(window6, [1, 3, 2, 4, 6, 8, 10, 12]);
    const byRatio = Object.fromEntries(starved.rows.map((row) => [row.ratio, row]));
    expect(byRatio["3:3"].allowance).toBe(4);        // the window drew it four times
    expect(byRatio["3:3"].buildable).toBe(0);        // the numbers cannot supply one
    expect(byRatio["3:3"].usable).toBe(0);           // so none can be asked for
    expect(byRatio["3:3"].limitedByPool).toBe(true);
    expect(starved.unbuildable).toBeGreaterThan(0);
    expect(describeWfmqyhRatioAllowances(starved)).toContain("pasted numbers cannot build");
  });

  it("counts buildable rows exactly when the pool is tight but workable", () => {
    // Three odd (1, 3, 5) and three even (2, 4, 6): exactly one 3:3 row exists.
    const result = buildWfmqyhRatioAllowances(window6, [1, 3, 5, 2, 4, 6]);
    const byRatio = Object.fromEntries(result.rows.map((row) => [row.ratio, row]));
    expect(byRatio["3:3"].buildable).toBe(1);
    expect(byRatio["3:3"].usable).toBe(1);
    expect(byRatio["4:2"].buildable).toBe(0);        // only three odd numbers, four needed
  });

  it("never lets a usable figure exceed either limit", () => {
    for (const pool of [wholeField, [1, 3, 5, 7, 2, 4, 6, 8], [1, 2, 3, 4, 5, 6], [2, 4, 6, 8]]) {
      const result = buildWfmqyhRatioAllowances(window6, pool);
      for (const row of result.rows) {
        expect(row.usable).toBeLessThanOrEqual(row.allowance);
        expect(row.usable).toBeLessThanOrEqual(row.buildable);
      }
      // and the total askable never exceeds the number of draws in the window
      expect(result.usableTotal).toBeLessThanOrEqual(result.windowDraws);
    }
  });

  it("holds up on empty and malformed input", () => {
    expect(buildWfmqyhRatioAllowances([], wholeField).rows).toEqual([]);
    expect(buildWfmqyhRatioAllowances(null, wholeField).rows).toEqual([]);
    expect(describeWfmqyhRatioAllowances(null)).toBe("");
    // rows of the wrong length are not window draws for this purpose
    expect(buildWfmqyhRatioAllowances([draw([1, 2, 3])], wholeField).windowDraws).toBe(0);
  });
});
