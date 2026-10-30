import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Draw } from "../types";
import { buildDrawGrid } from "../dga";
import { parseCSVorJSON } from "../parseCSVorJSON";
import { prepareNextDrawEvidenceHistory } from "./nextDrawEvidenceEnsemble";
import { parseDrawDateToEpoch } from "./recentDraws";
import { buildDgaFrequencyPreview, buildDgaRowFrequency, dgaActiveDrawIndices, dgaFrequencyColor, dgaRowFrequencyRank } from "./dgaRowFrequency";

const history = prepareNextDrawEvidenceHistory(parseCSVorJSON(readFileSync("src/windfall_history_lottolyzer.csv", "utf8")) as Draw[]).draws
  .filter(draw => parseDrawDateToEpoch(draw.date) <= parseDrawDateToEpoch("2026-10-23"));

describe("DGA appearance-frequency source", () => {
  it("matches the actual historical range, not an equal-length newest-draw substitute", () => {
    const active = history.slice(20, 33).map(draw => ({ ...draw, main: draw.main.slice().reverse(), supp: draw.supp.slice().reverse() }));
    expect(dgaActiveDrawIndices(history, active)).toEqual(Array.from({ length: 13 }, (_, i) => i + 20));
    expect(dgaActiveDrawIndices(history, [])).toEqual([]);
    expect(dgaActiveDrawIndices(history, active.map(draw => ({ ...draw, isSimulated: true })))).toEqual([]);
    expect(dgaActiveDrawIndices(history, [{ ...history[0], date: "1900-01-01" }])).toEqual([]);
  });

  it("counts recorded mains and supps once, excludes Next, and reproduces the N45 scope distinction", () => {
    const active = history.slice(-13), grid = buildDrawGrid(history, 45, history.length).map(row => [...row, 2]);
    const result = buildDgaRowFrequency(grid, history.length, dgaActiveDrawIndices(history, active));
    expect(result.activeCounts[44]).toBe(7);
    expect(result.allCounts[44]).toBe(61);
    expect(result.activeRange).toEqual([0, 7]);
    expect(dgaRowFrequencyRank(result.activeCounts, 44)).toBe(1);
    expect(dgaRowFrequencyRank(result.allCounts, 44)).toBe(34);
    for (let row = 0; row < 45; row++) {
      expect(result.activeCounts[row]).toBe(active.filter(draw => [...draw.main, ...draw.supp].includes(row + 1)).length);
      expect(result.allCounts[row]).toBe(history.filter(draw => [...draw.main, ...draw.supp].includes(row + 1)).length);
    }
    expect(buildDgaRowFrequency(grid.map(row => [...row.slice(0, -1), 0]), history.length, result.activeColumns)).toEqual(result);
  });

  it("ignores duplicate/out-of-range column requests and leaves its inputs unchanged", () => {
    const grid = [[1, 2, 0, 2], [0, 1, 1, 1]], original = JSON.stringify(grid);
    const result = buildDgaRowFrequency(grid, 3, [-1, 0, 0, 2, 3, 1.5]);
    expect(result.activeColumns).toEqual([0, 2]);
    expect(result.activeCounts).toEqual([1, 1]); expect(result.allCounts).toEqual([2, 2]);
    expect(JSON.stringify(grid)).toBe(original);
    expect(buildDgaRowFrequency([], 0, []).activeRange).toEqual([0, 0]);
  });

  it("uses a bounded relative palette, neutral ties and shared competition ranks", () => {
    expect(dgaFrequencyColor(7, 0, 7)).toBe("rgba(255,50,0,0.20)");
    expect(dgaFrequencyColor(0, 0, 7)).toBe("rgba(0,220,255,0.20)");
    expect(dgaFrequencyColor(3, 3, 3)).toBe("#fff");
    expect(dgaFrequencyColor(Number.NaN, 0, 7)).toBe("#fff");
    expect(dgaFrequencyColor(99, 0, 7)).toBe(dgaFrequencyColor(7, 0, 7));
    expect(dgaRowFrequencyRank([7, 5, 5, 1], 2)).toBe(2);
    expect(dgaRowFrequencyRank([], 0)).toBeNull();
  });

  it("previews one appearance per selected main or supp without changing real counts or history", () => {
    const grid = [[1, 0, 1], [0, 2, 2], [1, 1, 0], [0, 0, 3]], recorded = [1, 1, 2, 0];
    const before = JSON.stringify({ grid, recorded });
    const preview = buildDgaFrequencyPreview(recorded, grid, 2);
    expect(preview.counts).toEqual([2, 2, 2, 0]);
    expect(preview.range).toEqual([0, 2]); expect(preview.selectedRows).toEqual([0, 1]);
    expect(JSON.stringify({ grid, recorded })).toBe(before);
    expect(buildDgaRowFrequency(grid, 2, [0, 1]).allCounts).toEqual(recorded);
  });

  it("removes the preview contribution when Next is cleared and never invents a draw", () => {
    expect(buildDgaFrequencyPreview([2, 0], [[1, 1, 0], [0, 0, 0]], 2)).toEqual({ counts: [2, 0], range: [0, 2], selectedRows: [] });
    expect(buildDgaFrequencyPreview([0], [[2]], 0)).toEqual({ counts: [0], range: [0, 0], selectedRows: [] });
    expect(buildDgaFrequencyPreview([], [], 0)).toEqual({ counts: [], range: [0, 0], selectedRows: [] });
  });
});
