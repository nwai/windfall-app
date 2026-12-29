import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { Draw } from "../types";
import { parseDrawDateToEpoch } from "./recentDraws";
import {
  buildCoOccurrenceReport,
  chanceOfAtLeast,
  chanceSetAppearsInOneDraw,
  countCombinations,
} from "./numberSetCoOccurrence";

const realHistory = (): Draw[] => readFileSync(resolve(process.cwd(), "src/windfall_history_lottolyzer.csv"), "utf8")
  .trim().split("\n").slice(1)
  .map((line) => {
    const f = line.split(",");
    return { date: f[0], main: f.slice(1, 7).map(Number), supp: f.slice(7, 9).map(Number) };
  })
  .filter((d) => [...d.main, ...d.supp].every((n) => Number.isInteger(n) && n >= 1 && n <= 45));

const draw = (date: string, main: number[], supp: number[], isSimulated = false): Draw => ({ date, main, supp, isSimulated });

/**
 * A triple the committed history has never held, found in the history rather than
 * written down here. About a fifth of all triples are never-drawn, but which fifth
 * changes: {18,32,34} was the standing choice and is expected to appear roughly 1.6
 * times in a history this long, so a future draw would have quietly turned every
 * "never" test into a failure about the wrong thing. Deterministic, so a failure is
 * always reproducible.
 */
const neverDrawnTriple = (rows: Draw[]): number[] => {
  const eights = rows.map((row) => new Set([...row.main, ...row.supp]));
  for (let a = 1; a <= 45; a += 1) {
    for (let b = a + 1; b <= 45; b += 1) {
      for (let c = b + 1; c <= 45; c += 1) {
        if (!eights.some((eight) => eight.has(a) && eight.has(b) && eight.has(c))) return [a, b, c];
      }
    }
  }
  throw new Error("every triple has been drawn, which cannot happen for this history size");
};

describe("the exact chance arithmetic", () => {
  it("gives the chance one draw holds a given pair or triple", () => {
    expect(chanceSetAppearsInOneDraw(2, "eight")).toBeCloseTo((8 * 7) / (45 * 44), 12);
    expect(chanceSetAppearsInOneDraw(3, "eight")).toBeCloseTo((8 * 7 * 6) / (45 * 44 * 43), 12);
    expect(chanceSetAppearsInOneDraw(2, "mains")).toBeCloseTo((6 * 5) / (45 * 44), 12);
    expect(chanceSetAppearsInOneDraw(3, "mains")).toBeCloseTo((6 * 5 * 4) / (45 * 44 * 43), 12);
  });

  it("returns no chance for a set larger than the draw", () => {
    expect(chanceSetAppearsInOneDraw(7, "mains")).toBe(0);
    expect(chanceSetAppearsInOneDraw(9, "eight")).toBe(0);
  });

  it("counts the sets a chooser could have picked", () => {
    expect(countCombinations(45, 2)).toBe(990);
    expect(countCombinations(45, 3)).toBe(14190);
    expect(countCombinations(45, 6)).toBe(8145060);
    expect(countCombinations(8, 2)).toBe(28);
  });

  it("gives an exact binomial upper tail", () => {
    expect(chanceOfAtLeast(407, 0.5, 0)).toBe(1);
    expect(chanceOfAtLeast(10, 0.5, 11)).toBe(0);
    // every outcome is 0 or more, and 1 or more plus never equals certainty
    const chance = chanceSetAppearsInOneDraw(3, "eight");
    expect(chanceOfAtLeast(407, chance, 1) + (1 - chance) ** 407).toBeCloseTo(1, 12);
    // a tail can only shrink as the bar rises
    let previous = 1;
    for (let bar = 0; bar <= 8; bar += 1) {
      const tail = chanceOfAtLeast(407, chance, bar);
      expect(tail).toBeLessThanOrEqual(previous);
      previous = tail;
    }
  });
});

describe("what it refuses to answer", () => {
  const history = [draw("1/1/26", [1, 2, 3, 4, 5, 6], [7, 8])];
  it("needs at least two numbers", () => {
    expect(buildCoOccurrenceReport([5], history).problem).toContain("at least 2");
  });
  it("accepts a set of eight, the whole of a draw", () => {
    expect(buildCoOccurrenceReport([1, 2, 3, 4, 5, 6, 7, 8], history).problem).toBeUndefined();
  });
  it("refuses a set of nine, which could never appear at all", () => {
    const report = buildCoOccurrenceReport([1, 2, 3, 4, 5, 6, 7, 8, 9], history);
    expect(report.problem).toContain("at most 8");
    expect(report.problem).toContain("A draw holds eight numbers");
  });
  it("rejects numbers outside 1 to 45", () => {
    expect(buildCoOccurrenceReport([0, 5], history).problem).toContain("1 to 45");
    expect(buildCoOccurrenceReport([5, 46], history).problem).toContain("1 to 45");
    expect(buildCoOccurrenceReport([5, 7.5], history).problem).toContain("1 to 45");
  });
  it("says so when no real draws are loaded", () => {
    expect(buildCoOccurrenceReport([5, 7], []).problem).toContain("No real draws");
  });
  it("treats a repeated number as one number", () => {
    expect(buildCoOccurrenceReport([5, 5, 7], history).numbers).toEqual([5, 7]);
  });
});

describe("counting against a known history", () => {
  const history = [
    draw("1/1/26", [1, 2, 3, 10, 11, 12], [20, 21]),
    draw("1/3/26", [1, 2, 30, 31, 32, 33], [40, 41]),
    draw("1/5/26", [1, 5, 6, 7, 8, 9], [2, 30]),
    draw("1/7/26", [1, 2, 3, 4, 5, 6], [7, 8], true),
  ];

  it("counts a pair in the mains and in the eight separately", () => {
    const report = buildCoOccurrenceReport([1, 2], history);
    expect(report.mains.together).toBe(2);
    expect(report.eight.together).toBe(3);
    expect(report.eight.dates).toEqual(["1/1/26", "1/3/26", "1/5/26"]);
  });

  it("ignores simulated draws entirely", () => {
    // the simulated row holds 1, 2, 3 and 4; without it 3 and 4 never meet
    expect(buildCoOccurrenceReport([3, 4], history).eight.together).toBe(0);
    expect(buildCoOccurrenceReport([1, 2], history).drawsConsidered).toBe(3);
  });

  it("requires every number of the set, not just some", () => {
    // 1, 2 and 11 meet only in the first draw
    expect(buildCoOccurrenceReport([1, 2, 11], history).eight.together).toBe(1);
    // each of 1, 2, 11 and 30 appears somewhere, but 11 and 30 never share a draw
    expect(buildCoOccurrenceReport([1, 2, 11, 30], history).eight.together).toBe(0);
  });

  it("breaks a set of three or more into its pairs, and leaves a pair whole", () => {
    expect(buildCoOccurrenceReport([1, 2], history).pairs).toEqual([]);
    const pairs = buildCoOccurrenceReport([1, 2, 30], history).pairs;
    expect(pairs.map((p) => p.pair)).toEqual([[1, 2], [1, 30], [2, 30]]);
    expect(pairs.find((p) => p.pair[0] === 1 && p.pair[1] === 30)?.together).toBe(2);
  });
});

describe("no count is reported without the figure that makes it readable", () => {
  const history = realHistory();

  it("pairs every count with an exact expected count", () => {
    const report = buildCoOccurrenceReport([19, 35], history);
    expect(report.eight.expected).toBeCloseTo(history.length * (8 * 7) / (45 * 44), 10);
    expect(report.mains.expected).toBeCloseTo(history.length * (6 * 5) / (45 * 44), 10);
  });

  it("always says something about chance in the headline, whatever the count", () => {
    for (const numbers of [[19, 35], neverDrawnTriple(history), [11, 29, 37], [1, 2, 3, 4, 5]]) {
      for (const scope of ["eight", "mains"] as const) {
        const headline = buildCoOccurrenceReport(numbers, history)[scope].headline;
        expect(headline, `${numbers} ${scope}`).toMatch(/chance|fair machine/i);
      }
    }
  });

  it("tells a never-drawn set how ordinary that is", () => {
    const report = buildCoOccurrenceReport(neverDrawnTriple(history), history);
    expect(report.eight.verdict).toBe("never");
    expect(report.eight.headline).toContain("ordinary outcome");
  });

  it("carries the look-everywhere figure, so a high count can be judged against its chances", () => {
    const report = buildCoOccurrenceReport([11, 29, 37], history);
    expect(report.eight.expectedSetsAtLeastThisMany).toBeGreaterThan(0);
    expect(report.eight.expectedSetsAtLeastThisMany)
      .toBeCloseTo(14190 * report.eight.atLeastThisMany, 6);
  });
});

describe("sets of seven and eight, where the ground shifts", () => {
  const history = realHistory();

  it("calls the mains scope impossible, not merely empty, for a set of seven or eight", () => {
    for (const size of [7, 8]) {
      const numbers = Array.from({ length: size }, (_, index) => index + 1);
      const report = buildCoOccurrenceReport(numbers, history);
      expect(report.mains.verdict, `${size}`).toBe("impossible");
      expect(report.mains.chancePerDraw, `${size}`).toBe(0);
      expect(report.mains.headline, `${size}`).toContain("only six main numbers");
      expect(report.mains.headline, `${size}`).toContain("arithmetic rather than a result");
    }
  });

  it("still counts a set of six among the mains, which is unlikely but not impossible", () => {
    const report = buildCoOccurrenceReport([1, 2, 3, 4, 5, 6], history);
    expect(report.mains.verdict).not.toBe("impossible");
    expect(report.mains.chancePerDraw).toBeGreaterThan(0);
  });

  it("surfaces no look-everywhere figure for a scope where the set cannot appear", () => {
    const report = buildCoOccurrenceReport([1, 2, 3, 4, 5, 6, 7, 8], history);
    expect(report.mains.expectedSetsAtLeastThisMany).toBe(0);
    expect(report.eight.expectedSetsAtLeastThisMany).toBeGreaterThan(0);
  });

  it("answers a never with a waiting time once an appearance stops being expected", () => {
    const eight = buildCoOccurrenceReport([1, 2, 3, 4, 5, 6, 7, 8], history).eight;
    expect(eight.verdict).toBe("never");
    expect(eight.headline).toContain("all but certain");
    expect(eight.headline).toMatch(/years of draws/);
    // and NOT the share-of-sets framing, which is the wrong frame at this size
    expect(eight.headline).not.toContain("ordinary outcome");
  });

  it("keeps the share-of-sets framing where it is still the useful one", () => {
    const three = buildCoOccurrenceReport(neverDrawnTriple(history), history).eight;
    expect(three.headline).toContain("ordinary outcome");
    expect(three.headline).not.toMatch(/years of draws/);
  });

  it("gives a draw-count waiting time for a set of eight that matches the pool arithmetic", () => {
    const eight = buildCoOccurrenceReport([1, 2, 3, 4, 5, 6, 7, 8], history).eight;
    // one specific eight out of every possible eight
    expect(eight.drawsForOneAppearance).toBeCloseTo(countCombinations(45, 8), 0);
    expect(eight.drawsForOneAppearance).toBeCloseTo(215553195, 0);
  });

  it("reports infinity rather than a number when a set cannot appear in a scope", () => {
    const report = buildCoOccurrenceReport([1, 2, 3, 4, 5, 6, 7], history);
    expect(Number.isFinite(report.mains.drawsForOneAppearance)).toBe(false);
  });

  it("compares a set of eight against every possible eight", () => {
    const { distribution } = buildCoOccurrenceReport([1, 2, 3, 4, 5, 6, 7, 8], history);
    expect(distribution.comparableSets).toBe(215553195);
    expect(distribution.neverTogether).toBe(215553195 - history.length);
    expect(distribution.busiestCount).toBe(1);
  });
});

describe("the real history, cross-checked against an independent count", () => {
  // These figures were produced separately in Python before this module existed.
  // If the two ever disagree, one of them is wrong and the test says so.
  const history = realHistory();

  it("has enough history for the distribution figures below to mean anything", () => {
    // Not pinned to an exact count: Kono adds a draw three times a week, and a test that
    // fails every Monday teaches people to ignore it. The figures below are derived from
    // whatever history is committed, not hard-coded against one snapshot of it.
    expect(history.length).toBeGreaterThanOrEqual(400);
  });

  /** Counts the draws holding every number of a set, the slow and obvious way. */
  const countTheSlowWay = (numbers: number[], rows: Draw[], scope: "eight" | "mains") => rows
    .reduce((total, row) => {
      const pool = scope === "eight" ? [...row.main, ...row.supp] : row.main;
      return total + (numbers.every((number) => pool.includes(number)) ? 1 : 0);
    }, 0);

  // The history as it stood when the Python figures below were produced. Anchoring them
  // to a date rather than to "all history" keeps them true for good: a new draw can only
  // ever be added after this, so it cannot move a count taken up to here.
  const UP_TO = parseDrawDateToEpoch("12/25/26");
  const historyToAnchorDate = history.filter((row) => parseDrawDateToEpoch(row.date) <= UP_TO);

  it("still holds the history the Python figures were taken from", () => {
    expect(historyToAnchorDate.length).toBe(408);
  });

  it.each([
    // Produced separately in Python, against the 408 draws up to 25 December 2026.
    { numbers: [17, 31, 33], eight: 2, mains: 1 },
    { numbers: [18, 32, 34], eight: 0, mains: 0 },
    { numbers: [19, 35], eight: 11, mains: 6 },
    { numbers: [14, 22, 30], eight: 0, mains: 0 },
    { numbers: [19, 33, 35], eight: 3, mains: 0 },
  ])("counts $numbers as $eight in the eight and $mains in the mains, up to 25 Dec 2026", ({ numbers, eight, mains }) => {
    const report = buildCoOccurrenceReport(numbers, historyToAnchorDate);
    expect(report.eight.together).toBe(eight);
    expect(report.mains.together).toBe(mains);
  });

  it.each([
    { numbers: [17, 31, 33] }, { numbers: [18, 32, 34] }, { numbers: [19, 35] },
    { numbers: [14, 22, 30] }, { numbers: [19, 33, 35] },
  ])("counts $numbers over the whole committed history as a plain scan does", ({ numbers }) => {
    // The pinned figures above are a fixed anchor; this one moves with the history, so a
    // new draw cannot break it. Between them the module is checked both against a figure
    // computed outside it and against a second implementation inside this file.
    const report = buildCoOccurrenceReport(numbers, history);
    expect(report.eight.together).toBe(countTheSlowWay(numbers, history, "eight"));
    expect(report.mains.together).toBe(countTheSlowWay(numbers, history, "mains"));
    expect(report.eight.together).toBeGreaterThanOrEqual(
      buildCoOccurrenceReport(numbers, historyToAnchorDate).eight.together,
    );
  });

  /**
   * The module tallies only the sets that occur, taking C(8,size) from each draw. This
   * walks every possible set and scans the history for it - the slow, obvious way - so
   * the two implementations are genuinely independent and neither can drift unnoticed
   * as draws are added.
   */
  const distributionTheSlowWay = (size: number) => {
    const eights = history.map((draw) => new Set([...draw.main, ...draw.supp]));
    const counts: number[] = [];
    let never = 0;
    const walk = (start: number, chosen: number[]) => {
      if (chosen.length === size) {
        const seen = eights.reduce((total, eight) => total + (chosen.every((n) => eight.has(n)) ? 1 : 0), 0);
        if (seen === 0) never += 1; else counts.push(seen);
        return;
      }
      for (let n = start; n <= 45; n += 1) { chosen.push(n); walk(n + 1, chosen); chosen.pop(); }
    };
    walk(1, []);
    counts.sort((a, b) => a - b);
    return { never, busiest: counts[counts.length - 1], median: counts[Math.floor(counts.length / 2)], seen: counts.length };
  };

  it("finds the same pair distribution as counting every pair the slow way", () => {
    const { distribution } = buildCoOccurrenceReport([19, 35], history);
    const slow = distributionTheSlowWay(2);
    expect(distribution.comparableSets).toBe(990);
    expect(distribution.neverTogether).toBe(slow.never);
    expect(distribution.busiestCount).toBe(slow.busiest);
    expect(distribution.medianWhenSeen).toBe(slow.median);
    // every pair has occurred, which is the fact the panel reports
    expect(slow.never).toBe(0);
  });

  it("finds the same triple distribution as counting every triple the slow way", () => {
    const { distribution } = buildCoOccurrenceReport([17, 31, 33], history);
    const slow = distributionTheSlowWay(3);
    expect(distribution.comparableSets).toBe(14190);
    expect(distribution.neverTogether).toBe(slow.never);
    expect(distribution.busiestCount).toBe(slow.busiest);
    expect(distribution.medianWhenSeen).toBe(slow.median);
    // about a fifth of all triples have never come up, which is what chance predicts
    expect(slow.never / 14190).toBeGreaterThan(0.17);
    expect(slow.never / 14190).toBeLessThan(0.23);
  });

  it("agrees that a fifth of all triples have never been drawn together, as chance predicts", () => {
    const { distribution, eight } = buildCoOccurrenceReport(neverDrawnTriple(history), history);
    const observedShare = distribution.neverTogether / distribution.comparableSets;
    // the exact binomial chance of never, and the observed share, should match closely
    expect(observedShare).toBeCloseTo(eight.chanceOfNever, 2);
    expect(observedShare).toBeGreaterThan(0.19);
    expect(observedShare).toBeLessThan(0.21);
  });
});
