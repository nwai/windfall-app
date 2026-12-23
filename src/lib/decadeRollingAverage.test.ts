import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildDecadeRollingAverages, DECADE_RANGES, DEFAULT_ROLLING_SPAN } from "./decadeRollingAverage";
import type { Draw } from "../types";

const draw = (main: number[], supp: number[]): Draw => ({ date: "2026-01-01", main, supp } as Draw);

describe("decade rolling averages", () => {
  it("covers 1-45 once across the five decades", () => {
    const all = DECADE_RANGES.flatMap((d) => Array.from({ length: d.to - d.from + 1 }, (_, i) => d.from + i));
    expect(all.sort((a, b) => a - b)).toEqual(Array.from({ length: 45 }, (_, i) => i + 1));
  });

  it("gives each decade its own chance rate from its size, not a shared one", () => {
    const r = buildDecadeRollingAverages([draw([1, 2, 3, 4, 5, 6], [7, 8])]);
    expect(r.byDecade.decade0x.chance).toBeCloseTo((8 * 9) / 45, 10);   // 1.60
    expect(r.byDecade.decade1x.chance).toBeCloseTo((8 * 10) / 45, 10);  // 1.78
    expect(r.byDecade.decade4x.chance).toBeCloseTo((8 * 6) / 45, 10);   // 1.07
    // the whole board is eight numbers a draw
    const total = DECADE_RANGES.reduce((s, d) => s + r.byDecade[d.key].chance, 0);
    expect(total).toBeCloseTo(8, 10);
  });

  it("counts supplementaries as well as mains", () => {
    // 7 and 8 are supps and both sit in 1-9, so the decade's rate must include them
    const r = buildDecadeRollingAverages([draw([1, 2, 3, 10, 11, 12], [7, 8])]);
    expect(r.byDecade.decade0x.rolling).toBe(5);
    expect(r.byDecade.decade1x.rolling).toBe(3);
  });

  it("averages per draw, so windows of different length are comparable", () => {
    const d = draw([1, 2, 3, 4, 5, 6], [7, 8]);
    expect(buildDecadeRollingAverages([d]).byDecade.decade0x.rolling).toBe(8);
    expect(buildDecadeRollingAverages([d, d, d, d]).byDecade.decade0x.rolling).toBe(8);
  });

  it("uses only the trailing span for the rolling figure, and the whole window beside it", () => {
    const low = draw([1, 2, 3, 4, 5, 6], [7, 8]);
    const high = draw([40, 41, 42, 43, 44, 45], [38, 39]);
    // twenty old low draws, then three recent high ones
    const history = [...Array(20).fill(low), high, high, high];
    const r = buildDecadeRollingAverages(history, 3);
    expect(r.span).toBe(3);
    expect(r.windowDraws).toBe(23);
    expect(r.byDecade.decade4x.rolling).toBe(6);                       // the recent three
    expect(r.byDecade.decade4x.window).toBeCloseTo((3 * 6) / 23, 10);  // diluted by the window
    expect(r.byDecade.decade0x.rolling).toBe(0);
  });

  it("reports the span it actually used when the window is shorter", () => {
    const r = buildDecadeRollingAverages([draw([1, 2, 3, 4, 5, 6], [7, 8])], 13);
    expect(r.span).toBe(1);
    expect(r.windowDraws).toBe(1);
  });

  it("defaults to a thirteen-draw span, about a month of draws", () => {
    expect(DEFAULT_ROLLING_SPAN).toBe(13);
    const history = Array(30).fill(draw([1, 2, 3, 4, 5, 6], [7, 8]));
    expect(buildDecadeRollingAverages(history).span).toBe(13);
  });

  it("states the departure from chance so it need not be worked out", () => {
    const r = buildDecadeRollingAverages([draw([1, 2, 3, 4, 5, 6], [7, 8])]);
    expect(r.byDecade.decade0x.departure).toBeCloseTo(8 - (8 * 9) / 45, 10);
    expect(r.byDecade.decade2x.departure).toBeCloseTo(0 - (8 * 10) / 45, 10);
  });

  it("survives an empty or missing window rather than dividing by zero", () => {
    for (const h of [[], undefined]) {
      const r = buildDecadeRollingAverages(h);
      expect(r.span).toBe(0);
      expect(r.windowDraws).toBe(0);
      for (const d of DECADE_RANGES) {
        expect(r.byDecade[d.key].rolling).toBe(0);
        expect(r.byDecade[d.key].window).toBe(0);
        expect(r.byDecade[d.key].departure).toBe(0);
      }
    }
  });

  it("ignores numbers outside 1-45 and malformed draws", () => {
    const r = buildDecadeRollingAverages([
      draw([0, 46, 100, 1, 2, 3], [7, 8]),
      { date: "x" } as Draw,
    ]);
    // five valid numbers across two draws
    expect(r.byDecade.decade0x.rolling).toBeCloseTo(5 / 2, 10);
  });

  it("makes no predictive claim in the module", () => {
    const src = readFileSync(join(__dirname, "decadeRollingAverage.ts"), "utf8");
    expect(src).toContain("6/45");
    expect(src).toContain("2/45");
    expect(src).toMatch(/NOT comparable between decades/);
  });
});
