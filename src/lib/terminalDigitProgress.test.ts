import { describe, expect, it } from "vitest";
import type { Draw } from "../types";
import { buildTerminalDigitProgress } from "./terminalDigitProgress";

const first: Draw = { date: "11/2/26", main: [1, 11, 4, 7, 27, 18], supp: [20, 31] };
const second: Draw = { date: "2026-11-04", main: [2, 12, 22, 7, 17, 8], supp: [37, 40] };
const third = { ...first, date: "2026-11-06" };

describe("terminal digit progress", () => {
  it("uses the calendar length, even with no results loaded", () => {
    for (const [month, length] of [["2026-11", 13], ["2026-07", 14], ["2026-02", 12]] as const) {
      const { columns } = buildTerminalDigitProgress([], month, true);
      expect(columns).toHaveLength(length);
      expect(columns.at(-1)?.ordinal).toBe(length);
      expect(columns.every(column => column.hits === null)).toBe(true);
    }
  });

  it("ranks every ending by the total known at that draw, with shared ranks and repeat hits", () => {
    const { columns } = buildTerminalDigitProgress([third, second, first], "2026-11", true);
    expect(columns[0]).toMatchObject({ ordinal: 1, date: "2026-11-02", hits: [1, 3, 0, 0, 1, 0, 0, 2, 1, 0] });
    expect(columns[0].ranks?.[1]).toBe(1);
    expect(columns[0].ranks?.[0]).toBe(3);
    expect(columns[0].ranks?.[8]).toBe(3);
    expect(columns[0].ranks?.[2]).toBe(6);
    expect(columns[1].runningTotals?.[7]).toBe(5);
    expect(columns[1].ranks?.[7]).toBe(1);
    expect(columns[1].ranks?.[1]).toBe(2);
    expect(columns[2].runningTotals?.[1]).toBe(6);

    const mains = buildTerminalDigitProgress([first], "2026-11", false).columns[0];
    expect(mains.hits?.[0]).toBe(0);
    expect(mains.hits?.[1]).toBe(2);
    expect(mains.hits?.reduce((sum, hits) => sum + hits, 0)).toBe(6);
  });

  it("does not shift ordinals or invent results or cumulative ranks after a gap", () => {
    const { columns, warnings } = buildTerminalDigitProgress([
      first, { ...second, isSimulated: true }, third, { ...first, date: "2026-11-03" },
      { ...first, date: "2026-11-09" }, { ...second, date: "11/9/26" }, { ...first, date: "2026-11-11", supp: [1, 2] },
    ], "2026-11", true);
    expect(columns[1]).toMatchObject({ date: "2026-11-04", hits: null, runningTotals: null, ranks: null });
    expect(columns[2]).toMatchObject({ date: "2026-11-06", ordinal: 3, hits: columns[0].hits, runningTotals: null, ranks: null });
    expect(columns[3].hits).toBeNull();
    expect(columns[4].hits).toBeNull();
    expect(warnings.join(" ")).toMatch(/conflicting draw records/);
    expect(warnings).toContain("Excluded 1 off-schedule draw.");
  });
});
