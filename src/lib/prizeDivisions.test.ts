import { describe, expect, it } from "vitest";
import {
  computeWeekdayWindfallPrizeDivision,
  splitWeekdayWindfallRow,
  WEEKDAY_WINDFALL_DRAW_SIZE,
  computeWeekdayWindfallPrizeHits,
  computeWeekdayWindfallPrizeScore,
  WEEKDAY_WINDFALL_ENTRY_SIZE,
} from "./prizeDivisions";

describe("computeWeekdayWindfallPrizeDivision", () => {
  const drawMain = new Set([10, 11, 12, 13, 14, 15]);
  const drawSupp = new Set([20, 21]);

  it("matches the Weekday Windfall prize ladder, including inclusive Div6 coverage", () => {
    expect(computeWeekdayWindfallPrizeDivision([10, 11, 12, 13, 14, 15], drawMain, drawSupp)).toBe("Div1");
    expect(computeWeekdayWindfallPrizeDivision([10, 11, 12, 13, 14, 20], drawMain, drawSupp)).toBe("Div2");
    expect(computeWeekdayWindfallPrizeDivision([10, 11, 12, 13, 14, 30], drawMain, drawSupp)).toBe("Div3");
    expect(computeWeekdayWindfallPrizeDivision([10, 11, 12, 13, 30, 31], drawMain, drawSupp)).toBe("Div4");
    expect(computeWeekdayWindfallPrizeDivision([10, 11, 12, 20, 30, 31], drawMain, drawSupp)).toBe("Div5");
    expect(computeWeekdayWindfallPrizeDivision([10, 20, 21, 30, 31, 32], drawMain, drawSupp)).toBe("Div6");
    expect(computeWeekdayWindfallPrizeDivision([10, 11, 20, 21, 31, 32], drawMain, drawSupp)).toBe("Div6");
  });

  it("counts supplementary hits from the player's six numbers", () => {
    expect(computeWeekdayWindfallPrizeDivision([10, 11, 12, 13, 14, 20], drawMain, drawSupp)).toBe("Div2");
    expect(computeWeekdayWindfallPrizeHits([10, 11, 12, 13, 14, 20], drawMain, drawSupp)).toEqual({ mainHits: 5, suppHits: 1 });
  });

  it("awards Div6 for one or two main numbers plus both supplementaries", () => {
    expect(computeWeekdayWindfallPrizeDivision([10, 20, 21, 30, 31, 32], drawMain, drawSupp)).toBe("Div6");
    expect(computeWeekdayWindfallPrizeDivision([10, 11, 20, 21, 31, 32], drawMain, drawSupp)).toBe("Div6");
  });

  it("pays nothing for three mains without a supplementary", () => {
    expect(computeWeekdayWindfallPrizeDivision([10, 11, 12, 30, 31, 32], drawMain, drawSupp)).toBe("—");
  });

  it("needs a complete draw before any division is awarded", () => {
    expect(computeWeekdayWindfallPrizeDivision([10, 11, 12, 13, 14, 15], new Set([10, 11]), drawSupp)).toBe("—");
    expect(computeWeekdayWindfallPrizeDivision([10, 11, 12, 13, 14, 15], drawMain, new Set([20]))).toBe("—");
  });
});

describe("a standard entry is six numbers", () => {
  const drawMain = new Set([10, 11, 12, 13, 14, 15]);
  const drawSupp = new Set([20, 21]);

  it("ignores numbers past the sixth instead of treating them as extra matching power", () => {
    expect(WEEKDAY_WINDFALL_ENTRY_SIZE).toBe(6);
    // Previously these two cases were scored Div3 and Div5 by counting the 7th and 8th
    // numbers, which a standard ticket does not play. See the 2026-11-26 prize model audit.
    expect(computeWeekdayWindfallPrizeDivision([10, 11, 12, 13, 30, 31, 14, 40], drawMain, drawSupp)).toBe("Div4");
    expect(computeWeekdayWindfallPrizeDivision([10, 11, 12, 30, 31, 32, 20, 21], drawMain, drawSupp)).toBe("—");
  });

  it("counts a repeated number once", () => {
    expect(computeWeekdayWindfallPrizeHits([10, 10, 11, 12, 13, 14, 15], drawMain, drawSupp)).toEqual({ mainHits: 6, suppHits: 0 });
  });

  it("never reports more than six hits in total", () => {
    const { mainHits, suppHits } = computeWeekdayWindfallPrizeHits([10, 11, 12, 13, 20, 21], drawMain, drawSupp);
    expect(mainHits + suppHits).toBe(6);
    expect(mainHits).toBe(4);
    expect(suppHits).toBe(2);
  });
});

describe("computeWeekdayWindfallPrizeScore", () => {
  const drawMain = new Set([10, 11, 12, 13, 14, 15]);
  const drawSupp = new Set([20, 21]);

  it("sorts a better division above a worse one", () => {
    const div4 = computeWeekdayWindfallPrizeScore([10, 11, 12, 13, 30, 31], drawMain, drawSupp);
    const div3 = computeWeekdayWindfallPrizeScore([10, 11, 12, 13, 14, 30], drawMain, drawSupp);
    expect(div3).toBeGreaterThan(div4);
  });

  it("within one division, prefers an entry that also caught a supplementary", () => {
    const plain = computeWeekdayWindfallPrizeScore([10, 11, 12, 13, 30, 31], drawMain, drawSupp);
    const withSupp = computeWeekdayWindfallPrizeScore([10, 11, 12, 13, 20, 21], drawMain, drawSupp);
    expect(computeWeekdayWindfallPrizeDivision([10, 11, 12, 13, 20, 21], drawMain, drawSupp)).toBe("Div4");
    expect(withSupp).toBeGreaterThan(plain);
  });
});

describe("splitWeekdayWindfallRow", () => {
  it("takes the first six numbers as the line and the last two as supplementary slots", () => {
    expect(WEEKDAY_WINDFALL_DRAW_SIZE).toBe(8);
    expect(splitWeekdayWindfallRow([4, 42, 28, 14, 43, 1, 26, 2])).toEqual({
      played: [4, 42, 28, 14, 43, 1],
      suppSlots: [26, 2],
    });
  });

  it("keeps the recorded order rather than sorting, so position decides the role", () => {
    expect(splitWeekdayWindfallRow([45, 1, 44, 2, 43, 3, 42, 4]).played).toEqual([45, 1, 44, 2, 43, 3]);
  });

  it("ignores anything past the eighth number", () => {
    expect(splitWeekdayWindfallRow([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]).suppSlots).toEqual([7, 8]);
  });

  it("handles a short row without inventing numbers", () => {
    expect(splitWeekdayWindfallRow([1, 2, 3])).toEqual({ played: [1, 2, 3], suppSlots: [] });
    expect(splitWeekdayWindfallRow([])).toEqual({ played: [], suppSlots: [] });
  });

  it("feeds only the played six to the prize functions", () => {
    const drawMain = new Set([10, 11, 12, 13, 14, 15]);
    const drawSupp = new Set([20, 21]);
    // Row records 4 matching mains, then 14 and 40 in the supplementary slots.
    const { played, suppSlots } = splitWeekdayWindfallRow([10, 11, 12, 13, 30, 31, 14, 40]);
    expect(suppSlots).toEqual([14, 40]);
    expect(computeWeekdayWindfallPrizeDivision(played, drawMain, drawSupp)).toBe("Div4");
  });
});
