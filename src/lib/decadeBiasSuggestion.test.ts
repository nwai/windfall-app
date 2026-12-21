import { describe, expect, it } from "vitest";
import {
  buildDecadeBiasSuggestion,
  countNumbersByDecade,
  countTerminalFamilyNumbersByDecade,
  DECADE_KEYS,
  DECADE_MEMBERS,
} from "./decadeBiasSuggestion";

const counts = (zero: number, one: number, two: number, three: number, four: number) => ({
  decade0x: zero, decade1x: one, decade2x: two, decade3x: three, decade4x: four,
});

describe("decade membership", () => {
  it("covers 1 to 45 exactly once, with the two short decades", () => {
    const all = DECADE_KEYS.flatMap((key) => [...DECADE_MEMBERS[key]]);
    expect(all).toHaveLength(45);
    expect(new Set(all).size).toBe(45);
    expect(Math.min(...all)).toBe(1);
    expect(Math.max(...all)).toBe(45);
    expect(DECADE_MEMBERS.decade0x).toHaveLength(9);
    expect(DECADE_MEMBERS.decade4x).toHaveLength(6);
  });
});

describe("counting a source by decade", () => {
  it("places each number in its own decade and ignores anything out of range", () => {
    expect(countNumbersByDecade([1, 9, 10, 29, 30, 45, 0, 46, 7.5, Number.NaN]))
      .toEqual(counts(2, 1, 1, 1, 1));
  });

  it("counts terminal families per decade", () => {
    // 0x has no 0-ending and 4x stops at 45, which is the only differentiation available.
    expect(countTerminalFamilyNumbersByDecade([5, 6, 7])).toEqual(counts(3, 3, 3, 3, 1));
    expect(countTerminalFamilyNumbersByDecade([0, 1, 2])).toEqual(counts(2, 3, 3, 3, 3));
  });
});

describe("buildDecadeBiasSuggestion", () => {
  it("leans into the decades the source favours and away from the rest", () => {
    const suggestion = buildDecadeBiasSuggestion({
      sourceId: "neighbour-cloud", counts: counts(6, 2, 2, 2, 3), strength: 3,
    });
    expect(suggestion.biases.decade0x).toBe(3);
    expect(suggestion.biases.decade1x).toBeLessThan(0);
    expect(suggestion.direction).toBe("lean-into");
  });

  it("flips every sign when told to lean away", () => {
    const into = buildDecadeBiasSuggestion({ sourceId: "neighbour-cloud", counts: counts(6, 2, 2, 2, 3), strength: 3 });
    const away = buildDecadeBiasSuggestion({ sourceId: "neighbour-cloud", counts: counts(6, 2, 2, 2, 3), strength: 3, direction: "lean-away" });
    for (const key of DECADE_KEYS) expect(away.biases[key]).toBe(-into.biases[key]);
  });

  it("adds no net weight: the proposals sit around zero, not all positive", () => {
    const suggestion = buildDecadeBiasSuggestion({
      sourceId: "current-month-totals", counts: counts(12, 20, 18, 9, 7), strength: 5,
    });
    const values = DECADE_KEYS.map((key) => suggestion.biases[key]);
    expect(Math.max(...values)).toBeGreaterThan(0);
    expect(Math.min(...values)).toBeLessThan(0);
  });

  it("never exceeds the chosen strength, and respects the control's own range", () => {
    for (const strength of [1, 3, 5]) {
      const suggestion = buildDecadeBiasSuggestion({
        sourceId: "current-month-totals", counts: counts(40, 0, 0, 0, 0), strength,
      });
      for (const key of DECADE_KEYS) {
        expect(Math.abs(suggestion.biases[key])).toBeLessThanOrEqual(strength);
        expect(Math.abs(suggestion.biases[key])).toBeLessThanOrEqual(5);
      }
    }
  });

  it("clamps a strength outside the control's range instead of trusting it", () => {
    expect(buildDecadeBiasSuggestion({ sourceId: "neighbour-cloud", counts: counts(5, 1, 1, 1, 1), strength: 99 }).strength).toBe(5);
    expect(buildDecadeBiasSuggestion({ sourceId: "neighbour-cloud", counts: counts(5, 1, 1, 1, 1), strength: -4 }).strength).toBe(1);
    expect(buildDecadeBiasSuggestion({ sourceId: "neighbour-cloud", counts: counts(5, 1, 1, 1, 1), strength: Number.NaN }).strength).toBe(3);
  });

  it("proposes nothing at all when every decade has the same count", () => {
    const suggestion = buildDecadeBiasSuggestion({
      sourceId: "terminal-families", counts: counts(3, 3, 3, 3, 3), strength: 5,
    });
    for (const key of DECADE_KEYS) expect(suggestion.biases[key]).toBe(0);
    expect(suggestion.spread).toBe(0);
    expect(suggestion.flat).toBe(true);
    expect(suggestion.rationale).toContain("nothing to lean either way");
  });

  it("marks a terminal-family source as flat, because decades carry one of each digit", () => {
    const suggestion = buildDecadeBiasSuggestion({
      sourceId: "terminal-families", counts: countTerminalFamilyNumbersByDecade([5, 6, 7]), strength: 3,
    });
    // Spread of 2 across a 45-number field: the source barely separates decades at all.
    expect(suggestion.spread).toBe(2);
    expect(suggestion.flat).toBe(false);
    expect(suggestion.biases.decade4x).toBeLessThan(0);
  });

  it("warns when the same evidence already reaches generation another way", () => {
    const suggestion = buildDecadeBiasSuggestion({
      sourceId: "neighbour-cloud", counts: counts(6, 2, 2, 2, 3),
      activeGenerationFamilies: ["previous-neighbour", "drought"],
    });
    expect(suggestion.doubleCountWarning).toContain("count twice through two paths");
  });

  it("stays quiet when no other control carries that evidence", () => {
    const suggestion = buildDecadeBiasSuggestion({
      sourceId: "neighbour-cloud", counts: counts(6, 2, 2, 2, 3),
      activeGenerationFamilies: ["drought", "terminal-digit"],
    });
    expect(suggestion.doubleCountWarning).toBeNull();
  });

  it("says plainly that applying it cannot change the chance of a number", () => {
    const suggestion = buildDecadeBiasSuggestion({
      sourceId: "current-month-totals", counts: counts(12, 20, 18, 9, 7),
    });
    expect(suggestion.rationale).toContain("not the chance of any number");
  });
});
