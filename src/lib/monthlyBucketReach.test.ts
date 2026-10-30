import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Draw } from "../types";
import { parseCSVorJSON } from "../parseCSVorJSON";
import { countScheduledDrawsInMonth, monthLabelFromDateParts, parseDrawDateParts } from "./planningDrawContext";
import { prepareNextDrawEvidenceHistory } from "./nextDrawEvidenceEnsemble";
import { buildMonthlyBucketReach } from "./monthlyBucketReach";

const history = prepareNextDrawEvidenceHistory(parseCSVorJSON(readFileSync("src/windfall_history_lottolyzer.csv", "utf8")) as Draw[]).draws
  .filter(draw => new Date(draw.date).getTime() <= new Date(2026, 9, 23).getTime());
const input = (target: string) => {
  const parts = parseDrawDateParts(target)!, month = monthLabelFromDateParts(parts);
  return { history, targetDrawDate: target, targetMonthLabel: month, targetDrawOrdinal: countScheduledDrawsInMonth(month, parts.day), targetMonthExpectedDrawCount: countScheduledDrawsInMonth(month) };
};
const options = input("2026-10-26");

describe("monthly bucket reach from real history", () => {
  it("reproduces N1's completed-month record without excluding it for a short draw drought", () => {
    const before = JSON.stringify(history), result = buildMonthlyBucketReach(options), n1 = result.rows[0];
    expect(result.source.realDraws).toBe(381); expect(result.source.baselineDraws).toBe(375);
    expect(result.source.completedMonths).toHaveLength(28);
    expect(result.source.excludedOpeningMonths).toEqual(["2024-05"]);
    expect(result.source.incompleteMonths).toEqual(["2026-10"]);
    expect(n1).toMatchObject({ number: 1, currentBucket: 3, currentDrought: 3, maximumCompletedBucket: 3 });
    expect(n1.cells[2].monthsReached).toBe(12);
    expect(n1.cells[3]).toMatchObject({ monthsReached: 0, advanceHits: 0, advanceTrials: 28, lastReachedMonth: null, monthsWithoutReach: 28 });
    expect(result.rows.filter(row => row.cells[3].monthsReached === 0).map(row => row.number)).toEqual([1]);
    expect(JSON.stringify(history)).toBe(before);
  });

  it("counts a first reach only after a fully recorded month's final result, not from future rows", () => {
    const before = buildMonthlyBucketReach(input("2026-07-31"));
    const after = buildMonthlyBucketReach(input("2026-08-03"));
    expect(before.rows[44].cells[3].monthsReached).toBe(0);
    expect(before.source.incompleteMonths).toContain("2026-07");
    expect(after.rows[44].cells[3]).toMatchObject({ monthsReached: 1, firstReachedDate: "7/31/26", lastReachedMonth: "2026-07", monthsWithoutReach: 0 });
    expect(after.source.completedMonths).toContain("2026-07");
    expect(before.source.futureRows).toBeGreaterThan(0);
  });

  it("does not invent evidence for empty, simulated or off-schedule histories", () => {
    const empty = buildMonthlyBucketReach({ ...options, history: [] });
    expect(empty.source.completedMonths).toEqual([]);
    expect(empty.rows).toHaveLength(45); expect(empty.rows.every(row => row.currentDrought === null)).toBe(true);
    const extra: Draw[] = [
      { date: "2026-10-24", main: [1, 2, 3, 4, 5, 6], supp: [7, 8] },
      { date: "2026-10-21", main: [1, 2, 3, 4, 5, 6], supp: [7, 8], isSimulated: true },
    ];
    const result = buildMonthlyBucketReach({ ...options, history: [...history, ...extra, history[0]] });
    expect(result.source.realDraws).toBe(381);
    expect(result.source.invalidRows).toBe(1); expect(result.source.simulatedRows).toBe(1); expect(result.source.duplicateRows).toBe(1);
    expect(result.rows[0].cells[3].monthsReached).toBe(0);
  });

  it("excludes internal-gap months from completed reach totals and rejects invented target context", () => {
    const result = buildMonthlyBucketReach({ ...options, history: history.filter(draw => draw.date !== "6/14/24") });
    expect(result.source.completedMonths).toHaveLength(27); expect(result.source.incompleteMonths).toContain("2024-06");
    expect(() => buildMonthlyBucketReach({ ...options, targetDrawOrdinal: 1 })).toThrow("ordinal or month length");
  });
});
