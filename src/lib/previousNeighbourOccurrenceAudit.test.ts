import { describe, expect, it } from "vitest";
import type { Draw } from "../types";
import { analyzeNeighbourOccurrence, neighbourOccurrenceCsv } from "./previousNeighbourOccurrenceAudit";

const source = (date: string): Draw => ({ date, main: [1, 10, 12, 13, 40, 45], supp: [20, 30] });
const target = (date: string): Draw => ({ date, main: [11, 2, 44, 13, 33, 23], supp: [3, 30] });

describe("draw-by-draw neighbour occurrence audit", () => {
  it("deduplicates within each distance and across both while preserving cross-month IDs", () => {
    const audit = analyzeNeighbourOccurrence([target("2026-11-02"), source("2026-10-30")]);
    expect(audit.rows).toHaveLength(1);
    const [row] = audit.rows;
    expect(row).toMatchObject({
      drawId: 2, previousDrawId: 1, ordinal: 1, monthLength: 13,
      pm1Hits: 4, pm2Hits: 2, bothHits: 1, uniqueHits: 5,
      pm1Numbers: [2, 11, 13, 44], pm2Numbers: [3, 11],
      uniqueNumbers: [2, 3, 11, 13, 44],
    });
    const choose = (n: number, k: number) => {
      let result = 1;
      for (let i = 1; i <= k; i++) result *= (n - i + 1) / i;
      return result;
    };
    expect(row.expectedHits).toBeCloseTo(8 * row.cloudSize / 45);
    expect(audit.averagePm1Hits).toBe(4);
    expect(audit.averagePm2Hits).toBe(2);
    expect(audit.averageExpectedPm1Hits).toBeCloseTo(8 * row.pm1CloudSize / 45);
    expect(audit.averageExpectedPm2Hits).toBeCloseTo(8 * row.pm2CloudSize / 45);
    expect(audit.expectedAnyHitRate).toBeCloseTo(1 - choose(45 - row.cloudSize, 8) / choose(45, 8));
    expect(neighbourOccurrenceCsv([row]).trim().split("\n")[1]).toContain(
      "2,2026-11-02,1,2026-10-30,1,13,4,2,1,5,",
    );
    const [csvHeader, csvRow] = neighbourOccurrenceCsv([row]).trim().split("\n");
    expect(csvHeader).toMatch(/,unique_numbers,earlier_source_draw_id,earlier_source_date,earlier_source_numbers$/);
    expect(csvRow).toMatch(/,2 3 11 13 44,,,$/);
  });

  it("rebuilds and deduplicates the cloud from both scheduled predecessors", () => {
    const history: Draw[] = [
      { date: "11/2/26", main: [15, 9, 24, 16, 39, 26], supp: [12, 27] },
      { date: "11/4/26", main: [14, 44, 21, 38, 2, 36], supp: [20, 15] },
      { date: "11/6/26", main: [43, 16, 34, 24, 42, 40], supp: [20, 35] },
    ];
    expect(analyzeNeighbourOccurrence(history).rows.map(row => row.uniqueHits)).toEqual([3, 7]);
    const audit = analyzeNeighbourOccurrence(history, 2);
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0]).toMatchObject({
      drawId: 3, previousDrawId: 2, earlierSource: { drawId: 1, date: "2026-11-02" },
      pm1Numbers: [16, 20, 35, 40, 43], pm2Numbers: [16, 24, 34, 40, 42],
      bothHits: 2, uniqueHits: 8,
    });
    expect(neighbourOccurrenceCsv(audit.rows).trim()).toMatch(/,1,2026-11-02,9 12 15 16 24 26 27 39$/);
  });

  it("does not use two earlier rows when either required predecessor is missing", () => {
    const audit = analyzeNeighbourOccurrence([
      source("2026-11-02"), source("2026-11-06"), source("2026-11-09"), target("2026-11-11"),
    ], 2);
    expect(audit.skippedForGap).toBe(1);
    expect(audit.rows.map(row => row.drawId)).toEqual([4]);
  });

  it("preserves zero-hit draws and does not count an exact repeat alone", () => {
    const audit = analyzeNeighbourOccurrence([
      { date: "10/30/26", main: [3, 45, 33, 9, 20, 34], supp: [2, 31] },
      { date: "11/2/26", main: [15, 9, 24, 16, 39, 26], supp: [12, 27] },
    ]);
    expect(audit.rows[0]).toMatchObject({ pm1Hits: 0, pm2Hits: 0, uniqueHits: 0, uniqueNumbers: [], cloudSize: 23 });
    expect(audit.anyDraws).toBe(0);
  });

  it("does not bridge missing, conflicting, malformed, or simulated scheduled results", () => {
    const audit = analyzeNeighbourOccurrence([
      source("2026-11-02"),
      source("2026-11-04"),
      target("2026-11-04"),
      source("2026-11-05"),
      source("2026-11-06"),
      target("2026-11-09"),
      { ...source("2026-11-11"), isSimulated: true },
      source("2026-11-13"),
      { ...source("2026-11-16"), supp: [] },
      source("2026-11-18"),
    ]);
    expect(audit.validDraws).toBe(5);
    expect(audit.skippedForGap).toBe(3);
    expect(audit.rows.map(row => [row.drawId, row.previousDrawId])).toEqual([[6, 5]]);
    expect(audit.warnings.join(" ")).toMatch(/simulated.*invalid.*conflicting.*off-schedule/);
  });

  it("leaves expectations unavailable when no transition is testable", () => {
    expect(analyzeNeighbourOccurrence([source("2026-11-02")])).toMatchObject({
      rows: [], validDraws: 1, anyDraws: 0, averageHits: null, expectedAnyHitRate: null,
    });
  });
});
