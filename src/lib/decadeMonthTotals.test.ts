import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Draw } from "../types";
import { parseCSVorJSON } from "../parseCSVorJSON";
import { portfolioIsoDate } from "./evidencePortfolio";
import { countCurrentMonthDecades, DECADE_MONTH_KEYS } from "./decadeMonthTotals";

// Deliberate boundary fixtures; not application fallback history.
const first: Draw = { date: "2026-10-02", main: [1, 9, 10, 19, 20, 29], supp: [30, 45] };
const second: Draw = { date: "2026-10-05", main: [8, 18, 28, 38, 39, 40], supp: [41, 44] };

describe("current calendar month decade totals", () => {
  it("counts disjoint decades, repeats across draws, and mains and supps separately", () => {
    const result = countCurrentMonthDecades([second, first], "2026-10-30");
    expect(result.month).toBe("2026-10"); expect(result.draws).toBe(2);
    expect(result.totals).toEqual({
      decade0x: { main: 3, supp: 0, total: 3 }, decade1x: { main: 3, supp: 0, total: 3 },
      decade2x: { main: 3, supp: 0, total: 3 }, decade3x: { main: 2, supp: 1, total: 3 },
      decade4x: { main: 1, supp: 3, total: 4 },
    });
    expect(DECADE_MONTH_KEYS.reduce((sum, key) => sum + result.totals[key].total, 0)).toBe(16);
  });

  it("uses the calendar month rather than latest history or a replacement window and excludes future dates", () => {
    const old = { ...first, date: "2026-09-30" };
    const result = countCurrentMonthDecades([old, first, second], "2026-10-03");
    expect(result.draws).toBe(1); expect(result.futureMonthRows).toBe(1);
    expect(result.totals.decade4x).toEqual({ main: 0, supp: 1, total: 1 });
    const nextMonth = countCurrentMonthDecades([old, first, second], "2026-11-01");
    expect(nextMonth.draws).toBe(0);
    expect(Object.values(nextMonth.totals).every(row => row.total === 0)).toBe(true);
  });

  it("ignores bad or simulated results and exact duplicates without changing input history", () => {
    const history = [first, { ...first }, { ...second, isSimulated: true }, { ...second, supp: [41, 41] }, { ...second, date: "2026-10-06" }];
    const before = JSON.stringify(history);
    const result = countCurrentMonthDecades(history, "2026-10-30");
    expect(result.draws).toBe(1); expect(result.omittedSourceRows).toBe(4);
    expect(JSON.stringify(history)).toBe(before);
    const conflict = countCurrentMonthDecades([first, { ...first, supp: [31, 45] }], "2026-10-30");
    expect(conflict.draws).toBe(0); expect(conflict.omittedSourceRows).toBe(2);
  });

  it("keeps an actual partial month rather than inventing full-month counts", () => {
    const result = countCurrentMonthDecades([{ ...first, date: "2024-05-20" }], "2024-05-31");
    expect(result.draws).toBe(1); expect(result.totals.decade0x.total).toBe(2);
    expect(countCurrentMonthDecades([], "2026-10-30").totals.decade0x.total).toBe(0);
    expect(() => countCurrentMonthDecades([], "not-a-date")).toThrow("valid current date");
  });

  it("reconciles the genuine CSV with independent current-month tallies", () => {
    const history = parseCSVorJSON(readFileSync("src/windfall_history_lottolyzer.csv", "utf8")) as Draw[];
    const rows = history.filter(draw => portfolioIsoDate(draw.date).startsWith("2026-10-") && portfolioIsoDate(draw.date) <= "2026-10-30");
    const result = countCurrentMonthDecades(history, "2026-10-30");
    expect(result.draws).toBe(rows.length); expect(result.omittedSourceRows).toBe(0);
    DECADE_MONTH_KEYS.forEach((key, index) => {
      for (const role of ["main", "supp"] as const) {
        expect(result.totals[key][role]).toBe(rows.reduce((sum, draw) => sum + draw[role].filter(number => Math.floor(number / 10) === index).length, 0));
      }
    });
    expect(Object.values(result.totals).reduce((sum, row) => sum + row.total, 0)).toBe(rows.length * 8);
  });
});
