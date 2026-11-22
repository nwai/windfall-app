import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCSVorJSON } from "../parseCSVorJSON";
import type { Draw } from "../types";
import { analyzeDgaBlankSpace, blankSpaceFairEmpty, summarizeBlankSpaceAudits } from "./dgaBlankSpace";

const dates = ["2026-11-02", "2026-11-04", "2026-11-06", "2026-11-09", "2026-11-11", "2026-11-13", "2026-11-16", "2026-11-18"];
const draw = (date: string): Draw => ({ date, main: [1, 6, 10, 20, 30, 40], supp: [44, 45] });
const fixture = dates.map(draw);
const analyze = (history: Draw[], asOfDate = "2026-11-19") => analyzeDgaBlankSpace(history, { asOfDate });

describe("DBSP-1 prior-only blank-space contours", () => {
  it("builds bounded variable-width contours with at least three empty cross-sections", () => {
    const history = fixture.slice(0, 3).map((row, i) => ({ ...row, main: [1 + i, 7 + i, 10, 20, 30, 40] }));
    const result = analyze(history);
    const pocket = result.latest.find(row => row.contour.at(-1)?.low === 4)!;
    expect(pocket.contour.map(row => [row.low, row.high])).toEqual([[2, 6], [3, 7], [4, 8]]);
    expect(pocket.drift).toBe(1);
    expect(pocket.depthLimited).toBe(true);
    const audit = result.audits.find(row => row.pocket.id === pocket.id && row.horizon === 3)!;
    expect(audit.projection.map(row => [row.low, row.high])).toEqual([[5, 9], [6, 10], [7, 11]]);
    expect(audit.complete).toBe(false);
    expect(audit.available).toBe(0);
    for (const p of result.latest) for (const section of p.contour) {
      const actual = history[section.index];
      const numbers = [...actual.main, ...actual.supp];
      expect(numbers).toContain(section.low - 1);
      expect(numbers).toContain(section.high + 1);
      expect(numbers.some(n => n >= section.low && n <= section.high)).toBe(false);
    }
    expect(analyze(fixture.slice(0, 2)).latest).toEqual([]);
  });

  it("freezes the same contour and future masks before actual outcomes become known", () => {
    const before = analyze(fixture.slice(0, 3));
    const withHit = fixture.map((row, i) => i === 3 ? { ...row, main: [3, 6, 10, 20, 30, 40] } : row);
    const after = analyze(withHit);
    for (const frozen of before.audits) {
      const observed = after.audits.find(row => row.pocket.id === frozen.pocket.id && row.horizon === frozen.horizon)!;
      expect(observed.pocket).toEqual(frozen.pocket);
      expect(observed.projection).toEqual(frozen.projection);
    }
    const record = after.audits.find(row => row.pocket.id === "2026-11-06:2-5" && row.horizon === 3)!;
    expect(record.firstIntrusion).toEqual({ date: "2026-11-09", step: 1, numbers: [{ number: 3, role: "main" }] });
    expect(record.complete).toBe(true);
    expect(record.hits).toBe(1);
    const pending = analyze(withHit.slice(0, 4)).audits.find(row => row.pocket.id === record.pocket.id && row.horizon === 3)!;
    expect(pending.firstIntrusion).toEqual(record.firstIntrusion);
    expect(pending.complete).toBe(false);
    expect(summarizeBlankSpaceAudits([pending]).checks).toBe(0);
  });

  it("counts supplementary intrusions and matches only known, exact drought ages", () => {
    const history = [...fixture.slice(0, 5)];
    history[0] = { date: dates[0], main: [2, 3, 4, 5, 7, 11], supp: [22, 33] };
    history[4] = { date: dates[4], main: [1, 6, 10, 20, 30, 40], supp: [3, 7] };
    const result = analyze(history);
    const record = result.audits.find(row => row.pocket.id === "2026-11-09:2-5" && row.horizon === 1)!;
    expect(record.projection[0].control).toEqual([7, 11, 22, 33]);
    expect(record.controlHits).toBe(1);
    expect(record.firstIntrusion?.numbers).toEqual([{ number: 3, role: "supp" }]);
    expect(summarizeBlankSpaceAudits([record])).toMatchObject({ checks: 1, empty: 0, matchedChecks: 1, matchedPocketEmpty: 0, matchedControlEmpty: 0 });
    const unknown = analyze(fixture).audits.find(row => row.pocket.id === "2026-11-06:2-5" && row.horizon === 1)!;
    expect(unknown.projection[0].control).toBeNull();
    expect(unknown.controlHits).toBeNull();
  });

  it("never treats a missing draw, conflict, simulation or future result as empty evidence", () => {
    const history = [fixture[0], fixture[2], fixture[3]];
    expect(analyze(history).gapResets).toBe(1);
    expect(analyze(history).latest).toEqual([]);
    const conflict = { ...fixture[1], main: [2, 6, 10, 20, 30, 40] };
    const result = analyze([...fixture.slice(0, 3), conflict, { ...fixture[3], isSimulated: true }, draw("2026-11-03"), ...fixture.slice(4)]);
    expect(result.draws.some(row => row.date === dates[1] || row.date === dates[3] || row.date === "2026-11-03")).toBe(false);
    expect(result.warnings.join(" ")).toContain("conflicting");
    const cutoff = analyze(fixture, "2026-11-06");
    expect(cutoff.draws).toHaveLength(3);
    expect(cutoff.audits.every(row => !row.complete)).toBe(true);
    expect(cutoff.warnings.join(" ")).toContain("future-dated");
  });

  it("uses the real calendar ordinal and does not restart monthly numbering in a slice", () => {
    const result = analyze(fixture.slice(3, 7));
    expect(result.latest.every(row => result.audits.find(audit => audit.pocket.id === row.id)?.targetOrdinal === 8)).toBe(true);
    expect(result.audits.find(row => row.pocket.cutoff === dates[5])?.targetOrdinal).toBe(7);
  });

  it("computes exact fair-draw empty expectations and rejects unsupported options", () => {
    expect(blankSpaceFairEmpty(1)).toBeCloseTo(37 / 45, 12);
    expect(blankSpaceFairEmpty(2)).toBeCloseTo(37 * 36 / (45 * 44), 12);
    expect(blankSpaceFairEmpty(38)).toBe(0);
    expect(() => blankSpaceFairEmpty(-1)).toThrow();
    expect(() => analyzeDgaBlankSpace(fixture, { depth: 99 as 13, asOfDate: "2026-11-19" })).toThrow();
    const record = analyze(fixture).audits.find(row => row.pocket.id === "2026-11-06:2-5" && row.horizon === 3)!;
    expect(record.expectedEmpty).toBeCloseTo(blankSpaceFairEmpty(4) ** 3, 12);
    expect(record.expectedHits).toBeCloseTo(3 * 8 * 4 / 45, 12);
  });

  it("recognises tapering contours and never counts projections outside the field as successes", () => {
    const tapered = fixture.slice(0, 3).map((row, index) => ({ ...row, main: [[1, 8], [2, 8], [3, 7]][index].concat([10, 20, 30, 40]) }));
    const pocket = analyze(tapered).latest.find(row => row.contour[row.contour.length - 1].low === 4)!;
    expect(pocket.contour.map(row => row.high - row.low + 1)).toEqual([6, 5, 3]);
    const shrinking = fixture.slice(0, 3).map((row, index) => ({ ...row, main: [3 - index, 6 - index, 10, 20, 30, 40] }));
    const result = analyze(shrinking);
    const invalid = result.audits.find(row => row.pocket.id.endsWith(":2-3") && row.horizon === 5)!;
    expect(invalid.invalidProjection).toBe(true);
    expect(invalid.complete).toBe(false);
    expect(invalid.projection.map(row => [row.low, row.high])).toEqual([[1, 2], [1, 1]]);
    expect(summarizeBlankSpaceAudits([invalid]).checks).toBe(0);
  });

  it("replays the real CSV deterministically without mutating history or inventing future results", () => {
    const history = parseCSVorJSON(readFileSync("src/windfall_history_lottolyzer.csv", "utf8")) as Draw[];
    const original = JSON.stringify(history);
    const result = analyze(history);
    expect(JSON.stringify(history)).toBe(original);
    expect(result.draws.length).toBeGreaterThan(300);
    expect(result.latest).toEqual(result.audits.filter(row => row.pocket.cutoff === result.draws.at(-1)?.date && row.horizon === 1).map(row => row.pocket));
    expect(result.summary.every(row => row.result.checks > 0)).toBe(true);
    const cutoff = result.audits.find(row => row.complete && row.horizon === 5)!.pocket.cutoffIndex + 1;
    const prefix = analyze(result.draws.slice(0, cutoff));
    for (const record of prefix.audits.filter(row => row.pocket.cutoffIndex === cutoff - 1)) {
      const full = result.audits.find(row => row.pocket.id === record.pocket.id && row.horizon === record.horizon)!;
      expect(full.projection).toEqual(record.projection);
    }
    expect(result.audits.filter(row => row.pocket.cutoff === result.draws.at(-1)?.date).every(row => row.available === 0 && !row.complete)).toBe(true);
  });
});
