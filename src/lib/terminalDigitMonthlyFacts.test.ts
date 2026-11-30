import { describe, expect, it } from "vitest";
import type { Draw } from "../types";
import {
  buildTerminalDigitMonthFacts,
  describeTerminalDigitMonth,
  terminalFamilyNumbers,
  TERMINAL_COLUMN_ORDER,
} from "./terminalDigitMonthlyFacts";

const draw = (date: string, main: number[], supp: number[]): Draw => ({ date, main, supp });

describe("terminal families", () => {
  it("knows which families hold five numbers and which hold four", () => {
    expect(terminalFamilyNumbers(1)).toEqual([1, 11, 21, 31, 41]);
    expect(terminalFamilyNumbers(5)).toEqual([5, 15, 25, 35, 45]);
    expect(terminalFamilyNumbers(6)).toEqual([6, 16, 26, 36]);
    expect(terminalFamilyNumbers(0)).toEqual([10, 20, 30, 40]);
    const sizes = TERMINAL_COLUMN_ORDER.map(d => terminalFamilyNumbers(d).length);
    expect(sizes).toEqual([5, 5, 5, 5, 5, 4, 4, 4, 4, 4]);
    expect(sizes.reduce((a, b) => a + b, 0)).toBe(45);
  });
});

describe("terminal digit monthly facts", () => {
  // Two November draws, hand-countable.
  //   2026-11-02: 1,11,2,3,4,5 + 6,7   -> terminal 1 twice (1,11), then 2,3,4,5,6,7 once each
  //   2026-11-04: 21,31,41,12,13,14 + 15,16 -> terminal 1 three times (21,31,41), 2 (12), ...
  const history: Draw[] = [
    draw("11/02/26", [1, 11, 2, 3, 4, 5], [6, 7]),
    draw("11/04/26", [21, 31, 41, 12, 13, 14], [15, 16]),
  ];

  it("counts every slot once and reports each family's own fair share", () => {
    const facts = buildTerminalDigitMonthFacts(history)!;
    expect(facts.monthLabel).toBe("2026-11");
    expect(facts.drawCount).toBe(2);
    expect(facts.drawDates).toEqual(["2026-11-02", "2026-11-04"]);

    const one = facts.rows.find(r => r.digit === 1)!;
    expect(one.perDraw).toEqual([2, 3]);          // 1,11 then 21,31,41
    expect(one.appearances).toBe(5);
    expect(one.drawsPresent).toBe(2);
    expect(one.familySize).toBe(5);
    expect(one.fairShare).toBeCloseTo(2 * 8 * 5 / 45, 10);   // 1.778

    const six = facts.rows.find(r => r.digit === 6)!;
    expect(six.perDraw).toEqual([1, 1]);          // 6 then 16
    expect(six.familySize).toBe(4);
    expect(six.fairShare).toBeCloseTo(2 * 8 * 4 / 45, 10);   // 1.422

    const eight = facts.rows.find(r => r.digit === 8)!;
    expect(eight.appearances).toBe(0);
    expect(eight.drawsPresent).toBe(0);
    expect(eight.perDraw).toEqual([0, 0]);
  });

  it("accounts for every drawn slot, so the fair shares sum to the slots actually dealt", () => {
    const facts = buildTerminalDigitMonthFacts(history)!;
    const seen = facts.rows.reduce((sum, row) => sum + row.appearances, 0);
    const fair = facts.rows.reduce((sum, row) => sum + row.fairShare, 0);
    expect(seen).toBe(facts.drawCount * 8);
    expect(fair).toBeCloseTo(facts.drawCount * 8, 10);
    expect(facts.rows).toHaveLength(10);
  });

  it("uses the month of the most recent real draw, and can be pointed at another", () => {
    const spanning = [
      draw("10/28/26", [1, 2, 3, 4, 5, 6], [7, 8]),
      ...history,
    ];
    expect(buildTerminalDigitMonthFacts(spanning)!.monthLabel).toBe("2026-11");
    expect(buildTerminalDigitMonthFacts(spanning)!.drawCount).toBe(2);
    const october = buildTerminalDigitMonthFacts(spanning, { monthLabel: "2026-10" })!;
    expect(october.drawCount).toBe(1);
    expect(october.rows.find(r => r.digit === 1)!.appearances).toBe(1);
  });

  it("ignores simulated rows and undated rows rather than counting them as real draws", () => {
    const polluted = [
      ...history,
      { ...draw("11/06/26", [1, 2, 3, 4, 5, 6], [7, 8]), isSimulated: true },
      draw("not a date", [1, 2, 3, 4, 5, 6], [7, 8]),
    ];
    const facts = buildTerminalDigitMonthFacts(polluted)!;
    expect(facts.drawCount).toBe(2);
    expect(facts.rows.find(r => r.digit === 1)!.appearances).toBe(5);
  });

  it("returns nothing when there is no usable dated real draw", () => {
    expect(buildTerminalDigitMonthFacts([])).toBeNull();
    expect(buildTerminalDigitMonthFacts([draw("nonsense", [1, 2, 3, 4, 5, 6], [7, 8])])).toBeNull();
    expect(buildTerminalDigitMonthFacts(history, { monthLabel: "2025-01" })).toBeNull();
  });

  it("tracks the running gap between appearances and fair share after each draw", () => {
    const facts = buildTerminalDigitMonthFacts(history)!;
    const one = facts.rows.find(r => r.digit === 1)!;
    const perDrawFair = 8 * 5 / 45;                 // 0.8889 for a family of five
    // Appearances were 2 then 3, so the gap runs 2-0.889 then 5-1.778.
    expect(one.drift[0]).toBeCloseTo(2 - perDrawFair, 10);
    expect(one.drift[1]).toBeCloseTo(5 - 2 * perDrawFair, 10);
    expect(one.drift).toHaveLength(2);

    const eight = facts.rows.find(r => r.digit === 8)!;
    const absentFair = 8 * 4 / 45;
    expect(eight.drift[0]).toBeCloseTo(-absentFair, 10);
    expect(eight.drift[1]).toBeCloseTo(-2 * absentFair, 10);
  });

  it("sizes the fair-wander band from the hypergeometric variance of one draw", () => {
    const facts = buildTerminalDigitMonthFacts(history)!;
    const variance = (f: number) => 8 * (f / 45) * (1 - f / 45) * (45 - 8) / (45 - 1);
    const one = facts.rows.find(r => r.digit === 1)!;
    expect(one.driftSd[0]).toBeCloseTo(Math.sqrt(variance(5)), 10);
    expect(one.driftSd[1]).toBeCloseTo(Math.sqrt(2 * variance(5)), 10);
    // A family of four wanders less than a family of five, having fewer numbers to land on.
    const six = facts.rows.find(r => r.digit === 6)!;
    expect(six.driftSd[1]).toBeLessThan(one.driftSd[1]);
    expect(six.driftSd[1]).toBeCloseTo(Math.sqrt(2 * variance(4)), 10);
    // The band widens with draws rather than staying flat.
    expect(one.driftSd[1]).toBeGreaterThan(one.driftSd[0]);
    // Closing gap over closing spread, which is what the SD column shows.
    expect(one.driftZ).toBeCloseTo(one.drift[1] / one.driftSd[1], 10);
    expect(facts.rows.find(r => r.digit === 8)!.driftZ).toBeLessThan(0);
  });

  it("keeps the drift honest against the totals it is derived from", () => {
    const facts = buildTerminalDigitMonthFacts(history)!;
    for (const row of facts.rows) {
      // The closing gap must be exactly Seen minus Fair, or the picture and the numbers disagree.
      expect(row.drift[row.drift.length - 1]).toBeCloseTo(row.appearances - row.fairShare, 10);
      expect(row.drift).toHaveLength(facts.drawCount);
      expect(row.driftSd).toHaveLength(facts.drawCount);
    }
    // Across all ten families the gaps cancel: every slot is somebody's appearance.
    const closing = facts.rows.reduce((sum, row) => sum + row.drift[row.drift.length - 1], 0);
    expect(closing).toBeCloseTo(0, 10);
  });

  it("describes a family's month as a record, naming the draws and refusing to forecast", () => {
    const facts = buildTerminalDigitMonthFacts(history)!;
    const one = describeTerminalDigitMonth(facts.rows.find(r => r.digit === 1)!, facts);
    expect(one).toContain("Terminal 1 (1, 11, 21, 31, 41)");
    expect(one).toContain("5 appearances in 2 draws this month");
    expect(one).toContain("against 1.8 expected for a family of 5");
    expect(one).toContain("appeared 2026-11-02 x2, 2026-11-04 x3");
    expect(one).toContain("not a forecast");

    // Five appearances in only two draws really is an extreme run, so the label says so.
    expect(one).toContain("closing +3.2 against fair");
    expect(one).toContain("2.80 standard deviations outside the range fair draws wander over");

    // Terminal 6 appeared once in each draw, which is ordinary, and reads that way.
    const six = describeTerminalDigitMonth(facts.rows.find(r => r.digit === 6)!, facts);
    expect(six).toContain("standard deviations inside the range fair draws wander over");

    const eight = describeTerminalDigitMonth(facts.rows.find(r => r.digit === 8)!, facts);
    expect(eight).toContain("has not appeared yet");
  });
});
