import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Draw } from "../types";
import { parseCSVorJSON } from "../parseCSVorJSON";
import { prepareNextDrawEvidenceHistory } from "./nextDrawEvidenceEnsemble";
import { parseDrawDateToEpoch } from "./recentDraws";
import { buildDgaDrawAxis, groupDgaMonthHeaders } from "./dgaDrawAxis";

describe("DGA monthly draw axis", () => {
  it("keeps the original draw identities while resetting recorded monthly positions", () => {
    const labels = ["999", "1000", "1001", "1002"];
    const dates = ["9/28/26", "2026-09-30", "10/2/26", "2026-10-05"];
    const result = buildDgaDrawAxis(labels, dates);
    expect(result.map(column => column.position)).toEqual([1, 2, 1, 2]);
    expect(result.map(column => column.drawLabel)).toEqual(labels);
    expect(result[1].description).toContain("Draw D1000");
    expect(result[1].description).toContain("30 Sept 2026");
    expect(result[1].monthKey).toBe("2026-09");
    expect(labels).toEqual(["999", "1000", "1001", "1002"]);
  });

  it("calculates positions from dates without changing source column order or inventing unknown dates", () => {
    const columns = buildDgaDrawAxis(["100001", "100000", "unknown"], ["2026-10-05", "2026-10-02", "not a date"]);
    expect(columns.map(column => column.position)).toEqual([2, 1, null]);
    expect(columns.map(column => column.drawLabel)).toEqual(["100001", "100000", "unknown"]);
    expect(columns[2].description).toContain("Monthly position unavailable");
    expect(buildDgaDrawAxis(["1"])[0].position).toBeNull();
  });

  it("splits month headings at sticky-lens boundaries without adding or dropping columns", () => {
    const columns = buildDgaDrawAxis(["1", "2", "3", "4"], ["9/28/26", "9/30/26", "10/2/26", "10/5/26"]);
    expect(groupDgaMonthHeaders(columns, new Set([1, 2]))).toEqual([
      { start: 0, count: 1, monthKey: "2026-09", sticky: false },
      { start: 1, count: 1, monthKey: "2026-09", sticky: true },
      { start: 2, count: 1, monthKey: "2026-10", sticky: true },
      { start: 3, count: 1, monthKey: "2026-10", sticky: false },
    ]);
    expect(groupDgaMonthHeaders(columns, new Set()).map(group => group.count)).toEqual([2, 2]);
  });

  it("uses full loaded real history for the current monthly position, including honest partial-month numbering", () => {
    const history = prepareNextDrawEvidenceHistory(parseCSVorJSON(readFileSync("src/windfall_history_lottolyzer.csv", "utf8")) as Draw[]).draws
      .filter(draw => parseDrawDateToEpoch(draw.date) <= parseDrawDateToEpoch("2026-10-23"));
    const axis = buildDgaDrawAxis(history.map((_, index) => String(index + 1)), history.map(draw => draw.date));
    expect(axis[0].monthKey).toBe("2024-05"); expect(axis[0].position).toBe(1);
    expect(axis[5].position).toBe(6);
    expect(axis[380]).toMatchObject({ drawLabel: "381", monthKey: "2026-10", position: 10 });
    expect(axis.slice(-3).map(column => column.position)).toEqual([8, 9, 10]);
  });
});
