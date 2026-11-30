import { describe, expect, it } from "vitest";
import { computeOddEvenRatioOptions, oddEvenNumbersForScope, oddEvenRatioForNumbers } from "./oddEvenRatios";

const draw = (main: number[], supp: number[]) => ({ main, supp });

describe("oddEvenNumbersForScope", () => {
  it("returns the six played numbers for the mains scope", () => {
    expect(oddEvenNumbersForScope(draw([1, 2, 3, 4, 5, 6], [7, 8]), "mains")).toEqual([1, 2, 3, 4, 5, 6]);
  });
  it("returns all eight drawn numbers for the all8 scope", () => {
    expect(oddEvenNumbersForScope(draw([1, 2, 3, 4, 5, 6], [7, 8]), "all8")).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
  it("tolerates a row with no supplementary slots", () => {
    expect(oddEvenNumbersForScope({ main: [1, 2, 3] }, "all8")).toEqual([1, 2, 3]);
  });
});

describe("computeOddEvenRatioOptions", () => {
  // Draw 1: mains 3 odd / 3 even, supps both odd -> 5:3 over eight, 3:3 over mains.
  // Draw 2: mains 4 odd / 2 even, supps one of each -> 5:3 over eight, 4:2 over mains.
  const history = [
    draw([1, 3, 5, 2, 4, 6], [7, 9]),
    draw([1, 3, 5, 7, 2, 4], [9, 8]),
  ];

  it("measures the same window differently at each scope", () => {
    expect(computeOddEvenRatioOptions(history, "all8")).toEqual([
      { ratio: "5:3", count: 2, percent: 100 },
    ]);
    expect(computeOddEvenRatioOptions(history, "mains")).toEqual([
      { ratio: "3:3", count: 1, percent: 50 },
      { ratio: "4:2", count: 1, percent: 50 },
    ]);
  });

  it("produces ratios that sum to the scope's number count", () => {
    for (const option of computeOddEvenRatioOptions(history, "mains")) {
      const [odd, even] = option.ratio.split(":").map(Number);
      expect(odd + even).toBe(6);
    }
    for (const option of computeOddEvenRatioOptions(history, "all8")) {
      const [odd, even] = option.ratio.split(":").map(Number);
      expect(odd + even).toBe(8);
    }
  });

  it("orders by count then ratio, and percents sum to 100", () => {
    const options = computeOddEvenRatioOptions([...history, draw([1, 3, 5, 2, 4, 6], [8, 10])], "mains");
    expect(options[0]).toEqual({ ratio: "3:3", count: 2, percent: (2 / 3) * 100 });
    expect(options.reduce((sum, option) => sum + option.percent, 0)).toBeCloseTo(100, 10);
  });

  it("returns nothing for an empty window rather than dividing by zero", () => {
    expect(computeOddEvenRatioOptions([], "mains")).toEqual([]);
  });

  it("matches oddEvenRatioForNumbers for a single draw", () => {
    expect(computeOddEvenRatioOptions([history[0]], "mains")[0].ratio)
      .toBe(oddEvenRatioForNumbers(history[0].main));
  });
});
