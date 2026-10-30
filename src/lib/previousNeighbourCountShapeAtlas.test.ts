import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

import type { Draw } from "../types";
import { parseCSVorJSON } from "../parseCSVorJSON";
import { analyzePreviousNeighbourCountShapeAtlas } from "./previousNeighbourCountShapeAtlas";

const draw = (date: string, main: number[], supp: number[]): Draw => ({ date, main, supp });

describe("previousNeighbourCountShapeAtlas", () => {
  it("keeps unique hits separate from directional paths and classifies their composition", () => {
    const history = [
      draw("1/30/26", [1, 10, 20, 30, 40, 45], [5, 15]),
      draw("2/2/26", [2, 9, 18, 31, 38, 44], [6, 16]),
      draw("2/4/26", [4, 8, 19, 29, 39, 43], [12, 17]),
    ];

    const analysis = analyzePreviousNeighbourCountShapeAtlas(history);

    expect(analysis.transitionCount).toBe(2);
    expect(analysis.transitions[0].drawOrdinal).toBe(1);
    expect(analysis.transitions[0].crossMonth).toBe(true);
    expect(analysis.transitions[0].uniqueHitCount).toBe(8);
    expect(analysis.transitions[0].hitNumbers).toEqual([2, 6, 9, 16, 18, 31, 38, 44]);
    expect(analysis.transitions[0].oddHitCount + analysis.transitions[0].evenHitCount).toBe(8);
    expect(analysis.transitions[0].oneDigitHitCount + analysis.transitions[0].twoDigitHitCount).toBe(8);
    expect(analysis.transitions[0].directionalHitTotal).toBeGreaterThanOrEqual(analysis.transitions[0].uniqueHitCount);
    expect(analysis.countDistribution.find((row) => row.count === 8)?.observed).toBe(1);
    expect(analysis.byDrawOrdinal.map((row) => row.label)).toEqual(["D1", "D2"]);
    expect(analysis.byDrawOrdinal[0].averageTargetCount).toBe(analysis.transitions[0].targetCount);
    expect(analysis.byDrawOrdinal[0].averageFieldCoverage).toBeCloseTo(analysis.transitions[0].targetCount / 45);
    const d1CloudBand = analysis.byDrawOrdinalAndCloudSize.find((row) => row.drawOrdinal === 1);
    expect(d1CloudBand).toBeDefined();
    expect(analysis.transitions[0].targetCount).toBeGreaterThanOrEqual(d1CloudBand?.bandMinimum ?? 46);
    expect(analysis.transitions[0].targetCount).toBeLessThanOrEqual(d1CloudBand?.bandMaximum ?? -1);
    expect(d1CloudBand?.averageExcessHits).toBeCloseTo(
      analysis.transitions[0].uniqueHitCount - analysis.transitions[0].expectedUniqueHits,
    );
    expect(d1CloudBand?.excessHitsCiLow).toBeNull();
    expect([
      ...(analysis.planningCloud?.singletonTargetNumbers ?? []),
      ...(analysis.planningCloud?.duplicateTargetNumbers ?? []),
    ].sort((left, right) => left - right)).toEqual(analysis.planningCloud?.targetNumbers);
    expect(analysis.parity.reduce((total, row) => total + row.observed, 0)).toBe(
      analysis.transitions.reduce((total, row) => total + row.uniqueHitCount, 0),
    );
    expect(analysis.digitWidth.reduce((total, row) => total + row.observed, 0)).toBe(
      analysis.transitions.reduce((total, row) => total + row.uniqueHitCount, 0),
    );
  });

  it("excludes baseline target months without removing their final source draw", () => {
    const history = [
      draw("12/31/25", [1, 10, 20, 30, 40, 45], [5, 15]),
      draw("1/2/26", [2, 9, 18, 31, 38, 44], [6, 16]),
      draw("1/5/26", [4, 8, 19, 29, 39, 43], [12, 17]),
      draw("2/2/26", [3, 7, 18, 28, 38, 42], [11, 16]),
    ];

    const analysis = analyzePreviousNeighbourCountShapeAtlas(history, {
      excludedTargetMonthLabels: ["2026-01"],
    });

    expect(analysis.excludedTargetDraws).toBe(2);
    expect(analysis.transitionCount).toBe(1);
    expect(analysis.transitions[0].previousDateLabel).toBe("1/5/26");
    expect(analysis.transitions[0].currentDate).toBe("2/2/26");
    expect(analysis.transitions[0].drawOrdinal).toBe(1);
    expect(analysis.transitions[0].crossMonth).toBe(true);
  });

  it("marks small ordinal groups as thin evidence", () => {
    const analysis = analyzePreviousNeighbourCountShapeAtlas([
      draw("1/2/26", [1, 10, 20, 30, 40, 45], [5, 15]),
      draw("1/5/26", [2, 9, 18, 31, 38, 44], [6, 16]),
    ]);

    expect(analysis.byDrawOrdinal[0].sampleQuality).toBe("Thin");
    expect(analysis.warnings.join(" ")).toContain("fewer than 20 tested transitions");
  });

  it("reports a draw-level excess interval when a stage and cloud band has repeated trials", () => {
    const d1 = [1, 10, 20, 30, 40, 45];
    const d1Supp = [5, 15];
    const d2 = [2, 9, 18, 31, 38, 44];
    const d2Supp = [6, 16];
    const analysis = analyzePreviousNeighbourCountShapeAtlas([
      draw("12/31/25", d2, d2Supp),
      draw("1/2/26", d1, d1Supp),
      draw("1/5/26", d2, d2Supp),
      draw("2/2/26", d1, d1Supp),
      draw("2/4/26", d2, d2Supp),
      draw("3/2/26", d1, d1Supp),
      draw("3/4/26", d2, d2Supp),
    ]);

    const repeatedD2Band = analysis.byDrawOrdinalAndCloudSize.find((row) => (
      row.drawOrdinal === 2 && row.trials === 3
    ));
    expect(repeatedD2Band).toBeDefined();
    expect(repeatedD2Band?.excessHitsCiLow).not.toBeNull();
    expect(repeatedD2Band?.excessHitsCiHigh).not.toBeNull();
    expect(Number.isFinite(repeatedD2Band?.excessHitsCiLow ?? Number.NaN)).toBe(true);
    expect(Number.isFinite(repeatedD2Band?.excessHitsCiHigh ?? Number.NaN)).toBe(true);
  });

  it.each([
    ["mains", 1], ["mains", 2], ["mains-plus-supps", 1], ["mains-plus-supps", 2],
  ] as const)("preserves calendar positions and eligible transitions in a mid-month %s slice, lookback %s", (scope, lookbackDraws) => {
    const history = [
      "10/2/26", "10/5/26", "10/7/26", "10/9/26", "10/12/26", "10/14/26", "10/16/26",
      "10/19/26", "10/21/26", "10/23/26", "10/26/26", "10/28/26", "10/30/26", "11/2/26", "11/4/26",
    ].map((date) => draw(date, [1, 10, 20, 30, 40, 45], [5, 15]));
    const before = JSON.stringify(history);
    const options = { scope, lookbackDraws };
    const full = analyzePreviousNeighbourCountShapeAtlas(history, options);
    const slice = history.slice(7);
    const shortened = analyzePreviousNeighbourCountShapeAtlas([...slice].reverse(), options);
    const targetDates = new Set(slice.slice(lookbackDraws).map((row) => row.date));

    expect(shortened.transitions).toEqual(full.transitions.filter((row) => targetDates.has(row.currentDate)));
    expect(shortened.transitions.map((row) => row.drawOrdinal)).toEqual(
      [8, 9, 10, 11, 12, 13, 1, 2].slice(lookbackDraws),
    );
    expect(shortened.transitions.filter((row) => row.monthLabel === "2026-10").every((row) => row.monthDrawCount === 13)).toBe(true);
    expect(shortened.byDrawOrdinal.find((row) => row.drawOrdinal === 1)?.trials).toBe(1);
    expect(shortened.planningCloud).toEqual(full.planningCloud);
    expect(JSON.stringify(history)).toBe(before);
  });

  it("does not renumber later draws when early rows are missing or malformed", () => {
    const analysis = analyzePreviousNeighbourCountShapeAtlas([
      draw("2026-10-02", [1], [5, 15]),
      draw("2026-10-19", [1, 10, 20, 30, 40, 45], [5, 15]),
      draw("2026-10-21", [2, 9, 18, 31, 38, 44], [6, 16]),
    ]);

    expect(analysis.transitions.map((row) => [row.drawOrdinal, row.monthDrawCount])).toEqual([[9, 13]]);
    expect(analysis.byDrawOrdinal.map((row) => row.label)).toEqual(["D9"]);
    expect(analysis.byDrawOrdinalAndCloudSize.map((row) => row.drawLabel)).toEqual(["D9"]);
  });

  it.each([1, 2] as const)("keeps 2 November 2026 as D1 with cross-month lookback %s", (lookbackDraws) => {
    const prior = ["10/28/26", "10/30/26", "11/2/26"].map((date) => (
      draw(date, [1, 10, 20, 30, 40, 45], [5, 15])
    ));
    const analysis = analyzePreviousNeighbourCountShapeAtlas(prior, { lookbackDraws });
    const next = analyzePreviousNeighbourCountShapeAtlas([
      ...prior, draw("11/4/26", [2, 9, 18, 31, 38, 44], [6, 16]),
    ], { lookbackDraws });
    const d1 = analysis.transitions.find((row) => row.drawOrdinal === 1)!;

    expect(d1.currentDate).toBe("11/2/26");
    expect(d1.monthDrawCount).toBe(13);
    expect(d1.crossMonth).toBe(true);
    expect(d1.previousDateLabel).toBe(lookbackDraws === 1 ? "10/30/26" : "10/28/26..10/30/26");
    expect(next.transitions.slice(0, analysis.transitionCount)).toEqual(analysis.transitions);
    expect(next.transitions.at(-1)?.drawOrdinal).toBe(2);
  });

  it("omits off-schedule rows rather than assigning them a scheduled monthly position", () => {
    const analysis = analyzePreviousNeighbourCountShapeAtlas([
      draw("1/2/26", [1, 10, 20, 30, 40, 45], [5, 15]),
      draw("1/3/26", [4, 8, 19, 29, 39, 43], [12, 17]),
      draw("1/5/26", [2, 9, 18, 31, 38, 44], [6, 16]),
    ]);

    expect(analysis.validDraws).toBe(2);
    expect(analysis.transitions.map((row) => row.drawOrdinal)).toEqual([2]);
    expect(analysis.warnings.join(" ")).toContain("1 off-schedule source row was omitted");
  });

  it("reconciles real CSV monthly positions and preserves full-history results within the latest 13-draw slice", () => {
    const history = parseCSVorJSON(readFileSync("src/windfall_history_lottolyzer.csv", "utf8"));
    const full = analyzePreviousNeighbourCountShapeAtlas(history, { excludedTargetMonthLabels: ["2024-05"] });
    for (const row of full.transitions) {
      const date = new Date(row.currentDate);
      const scheduledDays = Array.from({ length: new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate() }, (_, i) => i + 1)
        .filter((day) => [1, 3, 5].includes(new Date(date.getFullYear(), date.getMonth(), day).getDay()));
      expect(row.drawOrdinal).toBe(scheduledDays.indexOf(date.getDate()) + 1);
      expect(row.monthDrawCount).toBe(scheduledDays.length);
    }
    const slice = [...history].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()).slice(-13);
    for (const lookbackDraws of [1, 2] as const) {
      const fullScope = analyzePreviousNeighbourCountShapeAtlas(history, { lookbackDraws });
      const windowed = analyzePreviousNeighbourCountShapeAtlas(slice, { lookbackDraws });
      const dates = new Set(slice.slice(lookbackDraws).map((row) => row.date));
      expect(windowed.transitions).toEqual(fullScope.transitions.filter((row) => dates.has(row.currentDate)));
      expect(windowed.planningCloud).toEqual(fullScope.planningCloud);
    }
  });
});
