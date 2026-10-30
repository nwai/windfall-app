import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCSVorJSON } from "../parseCSVorJSON";
import type { Draw } from "../types";
import { analyzeSupplementaryAppearances } from "./supplementaryAppearances";
import { datePartsToIso, parseDrawDateParts } from "./planningDrawContext";

// Deliberate test fixtures, never used as panel fallback data.
const draw = (date: string, supp: number[] = [7, 8]): Draw => ({ date, main: [1, 2, 3, 4, 5, 6], supp });
const history = [draw("2026-10-07", [7, 9]), draw("9/30/26", [8, 10]), draw("2026-10-05")];

describe("supplementary appearance rankings", () => {
  it("counts only supplementary roles, shares ranks on ties and leaves zero counts unranked", () => {
    const result = analyzeSupplementaryAppearances(history, [history[0]]);
    expect(result.allHistory).toMatchObject({ draws: 3, appearances: 6, firstDate: "2026-09-30", lastDate: "2026-10-07" });
    expect(result.allHistory.rows.slice(0, 4).map(row => [row.number, row.count, row.rank])).toEqual([
      [7, 2, 1], [8, 2, 1], [9, 1, 3], [10, 1, 3],
    ]);
    expect(result.allHistory.rows.find(row => row.number === 1)).toMatchObject({ count: 0, rank: null, drawShare: 0, latestDate: null });
    expect(result.allHistory.rows[0]).toMatchObject({ drawShare: 2 / 3, latestDate: "2026-10-07" });
    expect(result.allHistory.rows[0].occurrences).toEqual([
      { date: "2026-10-07", companion: 9 }, { date: "2026-10-05", companion: 8 },
    ]);
    expect(result.window.rows.slice(0, 2).map(row => row.number)).toEqual([7, 9]);
    expect(result.window.rows[0].drawShare).toBe(1);
  });

  it("groups by recorded calendar month independently of WFMQYH, including partial months", () => {
    const result = analyzeSupplementaryAppearances(history, [history[1]]);
    expect(result.months.map(month => [month.month, month.draws])).toEqual([["2026-10", 2], ["2026-09", 1]]);
    expect(result.months[0].rows[0]).toMatchObject({ number: 7, count: 2, drawShare: 1 });
    expect(result.months[1].rows[0]).toMatchObject({ number: 8, count: 1, latestDate: "2026-09-30" });
    expect(result.months[1].rows[0].occurrences).toEqual([{ date: "2026-09-30", companion: 10 }]);
    expect(result.allHistory.rows.find(row => row.number === 8)?.occurrences[0].companion).toBe(7);
    expect(result.window.rows[0].occurrences).toEqual([{ date: "2026-09-30", companion: 10 }]);
    expect(result.window).toMatchObject({ draws: 1, firstDate: "2026-09-30" });
  });

  it("rejects bad, simulated, off-schedule and conflicting rows, and deduplicates equivalent results", () => {
    const source = [
      draw("2026-10-05"), { ...draw("10/5/26", [8, 7]), main: [6, 5, 4, 3, 2, 1] },
      draw("2026-10-06"), { ...draw("2026-10-09"), isSimulated: true },
      draw("2026-10-12", [7, 7]), draw("2/30/26"), draw("2026-10-14"), draw("2026-10-14", [8, 9]),
    ];
    const before = JSON.stringify(source);
    const result = analyzeSupplementaryAppearances(source, [source[6]]);
    expect(result.allHistory).toMatchObject({ draws: 1, appearances: 2 });
    expect(result.allHistory.rows[0].occurrences).toEqual([{ date: "2026-10-05", companion: 8 }]);
    expect(result.window.draws).toBe(0);
    expect(result.warnings.join(" ")).toContain("1 simulated");
    expect(result.warnings.join(" ")).toContain("2 real rows");
    expect(result.warnings.join(" ")).toContain("1 exact duplicate");
    expect(result.warnings.join(" ")).toContain("2 rows from dates with conflicting");
    expect(result.warnings.join(" ")).toContain("1 off-schedule");
    expect(result.windowWarnings.join(" ")).toContain("do not match an eligible result in full history");
    expect(JSON.stringify(source)).toBe(before);
  });

  it("does not invent ranks, rates, dates or months for missing history", () => {
    const result = analyzeSupplementaryAppearances([], []);
    expect(result.months).toEqual([]);
    expect(result.allHistory).toMatchObject({ draws: 0, appearances: 0, firstDate: null, lastDate: null });
    expect(result.allHistory.rows).toHaveLength(45);
    expect(result.allHistory.rows.every(row => row.count === 0 && row.rank === null && row.drawShare === null && row.occurrences.length === 0)).toBe(true);
    expect(result.window.rows).toEqual(result.allHistory.rows);
  });

  it("matches independent raw supplementary tallies from the genuine CSV, in every month and window", () => {
    const csv = parseCSVorJSON(readFileSync("src/windfall_history_lottolyzer.csv", "utf8")) as Draw[];
    const chronological = [...csv].sort((a, b) => datePartsToIso(parseDrawDateParts(a.date)!).localeCompare(datePartsToIso(parseDrawDateParts(b.date)!)));
    const window = chronological.slice(-13);
    const result = analyzeSupplementaryAppearances(csv, window);
    expect(result.warnings).toEqual([]);
    expect(result.allHistory.draws).toBe(csv.length);
    expect(result.months.some(month => month.month === "2024-05")).toBe(true);
    for (const [scope, input] of [[result.allHistory, csv], [result.window, window],
      ...result.months.map(month => [month, csv.filter(row => datePartsToIso(parseDrawDateParts(row.date)!).startsWith(month.month))] as const)] as const) {
      expect(scope.rows.reduce((sum, row) => sum + row.count, 0)).toBe(input.length * 2);
      for (const row of scope.rows) {
        const appearances = input.filter(draw => draw.supp.includes(row.number));
        expect(row.count).toBe(appearances.length);
        expect(row.drawShare).toBe(input.length ? appearances.length / input.length : null);
        const latest = appearances.map(draw => datePartsToIso(parseDrawDateParts(draw.date)!)).sort().at(-1) ?? null;
        expect(row.latestDate).toBe(latest);
        expect(row.occurrences).toEqual(appearances.map(draw => ({
          date: datePartsToIso(parseDrawDateParts(draw.date)!), companion: draw.supp.find(number => number !== row.number)!,
        })).sort((a, b) => b.date.localeCompare(a.date)));
      }
    }
  });
});
