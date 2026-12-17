import { describe, expect, it } from "vitest";
import {
  INTUITION_TRIAL_PROTOCOL,
  loadIntuitionTrials,
  describeIntuitionTrials,
  eightToSixWeights,
  scoreIntuitionTrial,
  usableEightToSixPairs,
  summarizeIntuitionTrials,
  toolPickForTarget,
  trialsNeededForEffect,
  type IntuitionTrial,
} from "./intuitionTrialLog";
import type { Draw } from "../types";

const draw = (date: string, main: number[], supp: number[] = []): Draw => ({ date, main, supp });

describe("the fixed tool-pick rule", () => {
  // Three December draws; everything they contain is drawn this month, the rest is not.
  const history: Draw[] = [
    draw("2026-11-27", [1, 2, 3, 4, 5, 6], [7, 8]),
    draw("2026-12-02", [10, 11, 12, 13, 14, 15], [16, 17]),
    draw("2026-12-04", [20, 21, 22, 23, 24, 25], [26, 27]),
  ];

  it("takes the longest droughts among numbers not yet drawn this month", () => {
    const pick = toolPickForTarget(history, "2026-12");
    // 1-8 appeared in November only, so they are undrawn this month and their drought is 2.
    // Every other undrawn number has never appeared at all, so its drought is the whole history.
    expect(pick).toHaveLength(6);
    for (const number of pick) {
      expect([10, 11, 12, 13, 14, 15, 16, 17, 20, 21, 22, 23, 24, 25, 26, 27]).not.toContain(number);
    }
    // Never-drawn numbers outrank the November ones, and ties go to the lower number.
    expect(pick).toEqual([9, 18, 19, 28, 29, 30]);
  });

  it("is deterministic: the same state always gives the same six", () => {
    expect(toolPickForTarget(history, "2026-12")).toEqual(toolPickForTarget([...history], "2026-12"));
  });

  it("cannot see the draw it is picking for, because only prior draws are passed", () => {
    const withTarget = [...history, draw("2026-12-07", [9, 18, 19, 28, 29, 30])];
    // Including the target changes the answer, which is exactly why the caller must not.
    expect(toolPickForTarget(withTarget, "2026-12")).not.toEqual(toolPickForTarget(history, "2026-12"));
  });
});

describe("scoring one trial", () => {
  const base: IntuitionTrial = {
    targetDate: "2026-12-18", drawOrdinal: 8,
    toolPick: [4, 15, 28, 33, 38, 45],
    playedPicks: [[4, 15, 28, 33, 38, 45]],
  };

  it("scores zero and carries no information when the picks agree", () => {
    const scored = scoreIntuitionTrial({ ...base, drawnMains: [4, 15, 28, 33, 38, 45] });
    expect(scored.sets[0].departures).toEqual([]);
    expect(scored.sets[0].replaced).toEqual([]);
    expect(scored.score).toBe(0);
    expect(scored.variance).toBe(0);
    expect(scored.informative).toBe(false);   // a perfect score here would still prove nothing
  });

  it("credits a departure that hit and debits a replacement that hit", () => {
    const scored = scoreIntuitionTrial({
      ...base,
      playedPicks: [[4, 15, 28, 33, 17, 21]],     // 38 and 45 swapped out for 17 and 21
      drawnMains: [20, 6, 21, 31, 30, 17],
    });
    expect(scored.sets[0].departures).toEqual([17, 21]);
    expect(scored.sets[0].replaced).toEqual([38, 45]);
    expect(scored.departureHits).toBe(2);
    expect(scored.replacedHits).toBe(0);
    expect(scored.score).toBe(2);
    expect(scored.informative).toBe(true);
  });

  it("goes negative when the numbers dropped were the ones that came up", () => {
    const scored = scoreIntuitionTrial({
      ...base,
      toolPick: [20, 6, 15, 33, 38, 45],
      playedPicks: [[1, 3, 15, 33, 38, 45]],      // dropped 20 and 6, which both came up
      drawnMains: [20, 6, 21, 31, 30, 17],
    });
    expect(scored.score).toBe(-2);
  });

  it("contributes nothing while the draw has not been recorded", () => {
    const open = scoreIntuitionTrial({ ...base, playedPicks: [[1, 2, 3, 4, 5, 6]] });
    expect(open.settled).toBe(false);
    expect(open.score).toBe(0);
    expect(summarizeIntuitionTrials([{ ...base, playedPicks: [[1, 2, 3, 4, 5, 6]] }]).informativeTrials).toBe(0);
  });

  it("uses the variance the null actually has, built from the net weights", () => {
    // p(1-p) x N/(N-1) x sum of W^2, checked against 200,000 simulated draws per arrangement.
    const p = 6 / 45;
    const expected = (weightSquares: number) => p * (1 - p) * (45 / 44) * weightSquares;
    for (const k of [1, 2, 3, 4, 5, 6]) {
      const played = [...[4, 15, 28, 33, 38, 45].slice(k), ...[1, 2, 3, 5, 8, 9].slice(0, k)];
      const scored = scoreIntuitionTrial({ ...base, playedPicks: [played], drawnMains: [20, 6, 21, 31, 30, 17] });
      expect(scored.weightSquares).toBe(2 * k);
      expect(scored.variance).toBeCloseTo(expected(2 * k), 10);
    }
  });
});

describe("the running tally", () => {
  const trial = (played: number[], drawnMains: number[]): IntuitionTrial => ({
    targetDate: "2026-12-18", drawOrdinal: 8,
    toolPick: [4, 15, 28, 33, 38, 45], playedPicks: [played], drawnMains,
  });

  it("reports zero as the null and never calls a count a verdict", () => {
    const summary = summarizeIntuitionTrials([
      trial([4, 15, 28, 33, 17, 21], [20, 6, 21, 31, 30, 17]),   // +2
      trial([4, 15, 28, 33, 1, 3], [20, 6, 21, 31, 30, 17]),     //  0
    ]);
    expect(summary.informativeTrials).toBe(2);
    expect(summary.net).toBe(2);
    expect(summary.protocol).toBe(INTUITION_TRIAL_PROTOCOL);
    expect(summary.verdict).toContain("A count, not a verdict on skill");
    expect(describeIntuitionTrials(summary)).toContain("null expectation is exactly zero");
  });

  it("says plainly when there is nothing to report", () => {
    expect(summarizeIntuitionTrials([]).verdict).toContain("Nothing to report yet");
    expect(summarizeIntuitionTrials([]).sigma).toBe(0);
  });

  it("excludes agreeing trials from the count however they turned out", () => {
    const agreeing = summarizeIntuitionTrials([
      trial([4, 15, 28, 33, 38, 45], [4, 15, 28, 33, 38, 45]),   // a perfect six, but no swap
    ]);
    expect(agreeing.informativeTrials).toBe(0);
    expect(agreeing.net).toBe(0);
  });
});

describe("knowing the wait in advance", () => {
  it("states how many trials an effect of a given size needs", () => {
    // Checked by hand against 4 x per-trial variance / effect squared.
    expect(trialsNeededForEffect(0.1)).toBe(568);
    expect(trialsNeededForEffect(0.2)).toBe(142);
    expect(trialsNeededForEffect(0.5)).toBe(23);
    expect(trialsNeededForEffect(0)).toBe(Number.POSITIVE_INFINITY);
  });

  it("needs more trials for a smaller effect, always", () => {
    const sizes = [0.05, 0.1, 0.2, 0.4];
    const needed = sizes.map((size) => trialsNeededForEffect(size));
    expect(needed).toEqual([...needed].sort((a, b) => b - a));
  });
});


describe("several sets played against one shortlist", () => {
  const shortlist = [4, 15, 28, 33, 38, 45];
  const p = 6 / 45;
  const analytic = (weightSquares: number) => p * (1 - p) * (45 / 44) * weightSquares;
  const trial = (playedPicks: number[][], drawnMains?: number[]): IntuitionTrial => ({
    targetDate: "2026-12-18", drawOrdinal: 8, toolPick: shortlist, playedPicks, drawnMains,
  });

  it("nets the weight of a number across every set", () => {
    const scored = scoreIntuitionTrial(trial([
      [17, 21, 28, 33, 38, 45],   // in 17, 21; out 4, 15
      [17, 15, 28, 33, 38, 45],   // in 17;     out 4
    ]));
    expect(scored.netWeights.get(17)).toBe(2);
    expect(scored.netWeights.get(21)).toBe(1);
    expect(scored.netWeights.get(4)).toBe(-2);
    expect(scored.netWeights.get(15)).toBe(-1);
    expect(scored.weightSquares).toBe(4 + 1 + 4 + 1);
    expect(scored.variance).toBeCloseTo(analytic(10), 10);
  });

  it("does not treat identical sets as independent evidence", () => {
    // The property that matters most. Six copies of a pick give six times the score and six times
    // the standard deviation, leaving sigma unchanged. Scoring them as six separate trials would
    // inflate sigma by sqrt(6), which is 2.45x - evidence conjured from repetition.
    const one = scoreIntuitionTrial(trial([[17, 21, 22, 33, 38, 45]], [20, 6, 21, 31, 30, 17]));
    const six = scoreIntuitionTrial(trial(Array.from({ length: 6 }, () => [17, 21, 22, 33, 38, 45]), [20, 6, 21, 31, 30, 17]));
    expect(one.score).not.toBe(0);
    expect(six.score).toBe(6 * one.score);
    expect(six.variance).toBeCloseTo(36 * one.variance, 10);
    expect(six.score / Math.sqrt(six.variance)).toBeCloseTo(one.score / Math.sqrt(one.variance), 10);
    expect(six.variance).not.toBeCloseTo(6 * one.variance, 4);
  });

  it("never lets a number be both swapped in and swapped out", () => {
    // A number can only be swapped OUT if it is on the shortlist, and only swapped IN if it is
    // not, so the two can never apply to the same number. Net weights therefore never cancel to
    // zero through disagreement: on-shortlist weights are at most zero, off-shortlist at least
    // zero. Worth asserting, because an earlier version of this panel displayed a "cancelled by
    // disagreement" list that could never have had anything in it.
    const scored = scoreIntuitionTrial(trial([
      [17, 21, 28, 33, 38, 45],
      [1, 15, 28, 33, 38, 45],
      [4, 15, 28, 33, 38, 45],
    ]));
    for (const [number, weight] of scored.netWeights) {
      if (shortlist.includes(number)) expect(weight, `shortlist number ${number}`).toBeLessThanOrEqual(0);
      else expect(weight, `swapped-in number ${number}`).toBeGreaterThanOrEqual(0);
    }
    expect([...scored.netWeights.values()].some((weight) => weight === 0)).toBe(false);
  });

  it("carries no information when every set matches the shortlist", () => {
    const scored = scoreIntuitionTrial(trial([shortlist, shortlist, shortlist], shortlist));
    expect(scored.weightSquares).toBe(0);
    expect(scored.variance).toBe(0);
    expect(scored.informative).toBe(false);
    expect(scored.score).toBe(0);                 // a perfect six, and still no evidence
  });

  it("scores the real 2026-12-16 sets against the shortlist actually used", () => {
    const played = [
      [4, 7, 15, 29, 31, 33], [1, 15, 28, 29, 33, 45], [1, 4, 8, 9, 42, 45],
      [4, 12, 15, 33, 35, 40], [4, 14, 17, 27, 32, 35], [4, 13, 21, 26, 35, 39],
    ];
    const scored = scoreIntuitionTrial(trial(played, [20, 6, 21, 31, 30, 17]));
    expect(scored.netWeights.get(31)).toBe(1);
    expect(scored.netWeights.get(17)).toBe(1);
    expect(scored.netWeights.get(21)).toBe(1);
    expect(scored.departureHits).toBe(3);
    expect(scored.replacedHits).toBe(0);
    expect(scored.score).toBe(3);
    // variance for exactly these sets, checked against 200,000 simulated draws: 15.13
    expect(scored.variance).toBeCloseTo(15.1273, 3);
  });
});

describe("reading trials stored before several sets were supported", () => {
  it("migrates a single playedPick into a list of one", () => {
    const storage = {
      getItem: () => JSON.stringify([{
        targetDate: "2026-12-11", drawOrdinal: 5,
        toolPick: [1, 2, 3, 4, 5, 6], playedPick: [1, 2, 3, 4, 5, 7],
      }]),
      setItem: () => {}, removeItem: () => {}, clear: () => {}, key: () => null, length: 0,
    } as unknown as Storage;
    const loaded = loadIntuitionTrials(storage);
    expect(loaded).toHaveLength(1);
    expect(loaded[0].playedPicks).toEqual([[1, 2, 3, 4, 5, 7]]);
  });
});


describe("the 8-to-6 comparison", () => {
  const p = 6 / 45;
  const unit = p * (1 - p) * (45 / 44);
  const trial = (
    sourceEights: number[][], playedPicks: number[][], drawnMains?: number[],
  ): IntuitionTrial => ({
    targetDate: "2026-12-18", drawOrdinal: 8,
    toolPick: [4, 15, 28, 33, 38, 45], playedPicks, sourceEights, drawnMains,
  });

  it("weights each kept number +1/4 and each dropped one -3/4, summing to zero", () => {
    const weights = eightToSixWeights([{ eight: [1, 2, 3, 4, 5, 6, 7, 8], six: [1, 2, 3, 4, 5, 6] }]);
    expect(weights.get(1)).toBeCloseTo(0.25, 10);
    expect(weights.get(7)).toBeCloseTo(-0.75, 10);
    expect([...weights.values()].reduce((sum, w) => sum + w, 0)).toBeCloseTo(0, 10);
    // Sum of squares is 6 x 0.0625 + 2 x 0.5625 = 1.5, checked against 300,000 simulated draws.
    expect([...weights.values()].reduce((sum, w) => sum + w * w, 0)).toBeCloseTo(1.5, 10);
  });

  it("uses the variance those weights imply, confirmed by simulation", () => {
    // one candidate: analytic 0.1773 against 0.1778 simulated; four: 0.7091 against 0.7074.
    const one = scoreIntuitionTrial(trial([[1, 2, 3, 4, 5, 6, 7, 8]], [[1, 2, 3, 4, 5, 6]], [1, 2, 3, 40, 41, 42]));
    expect(one.selection!.variance).toBeCloseTo(unit * 1.5, 10);
    expect(one.selection!.variance).toBeCloseTo(0.1773, 3);
    const four = scoreIntuitionTrial(trial(
      [[1, 2, 3, 4, 5, 6, 7, 8], [9, 10, 11, 12, 13, 14, 15, 16], [17, 18, 19, 20, 21, 22, 23, 24], [25, 26, 27, 28, 29, 30, 31, 32]],
      [[1, 2, 3, 4, 5, 6], [9, 10, 11, 12, 13, 14], [17, 18, 19, 20, 21, 22], [25, 26, 27, 28, 29, 30]],
      [1, 2, 3, 40, 41, 42],
    ));
    expect(four.selection!.variance).toBeCloseTo(0.7091, 3);
  });

  it("credits dropping numbers that did not come up", () => {
    // Kept 1-6, dropped 7 and 8; the draw took 1, 2, 3. Score = 3 x 0.25 - 0 = 0.75.
    const scored = scoreIntuitionTrial(trial([[1, 2, 3, 4, 5, 6, 7, 8]], [[1, 2, 3, 4, 5, 6]], [1, 2, 3, 40, 41, 42]));
    expect(scored.selection!.score).toBeCloseTo(0.75, 10);
  });

  it("penalises dropping a number that did come up", () => {
    // Kept 1-6, dropped 7 and 8; the draw took 7 and 8. Score = 0 - 2 x 0.75 = -1.5.
    const scored = scoreIntuitionTrial(trial([[1, 2, 3, 4, 5, 6, 7, 8]], [[1, 2, 3, 4, 5, 6]], [7, 8, 40, 41, 42, 43]));
    expect(scored.selection!.score).toBeCloseTo(-1.5, 10);
  });

  it("ignores a candidate that does not contain the six played from it", () => {
    const scored = scoreIntuitionTrial(trial([[1, 2, 3, 4, 5, 6, 7, 8]], [[9, 10, 11, 12, 13, 14]], [1, 2, 3, 40, 41, 42]));
    // Rather than scoring the six against a candidate it did not come from.
    expect(scored.selectionCandidates).toBe(0);
    expect(scored.selection).toBeNull();
    expect(usableEightToSixPairs(trial([[1, 2, 3, 4, 5, 6, 7, 8]], [[9, 10, 11, 12, 13, 14]]))).toEqual([]);
  });

  it("leaves the comparison absent when no candidates were recorded", () => {
    const scored = scoreIntuitionTrial({
      targetDate: "2026-12-18", drawOrdinal: 8,
      toolPick: [4, 15, 28, 33, 38, 45], playedPicks: [[1, 2, 3, 4, 5, 6]], drawnMains: [1, 2, 3, 40, 41, 42],
    });
    expect(scored.selection).toBeNull();
    expect(summarizeIntuitionTrials([scored.trial]).selectionVerdict)
      .toContain("No trial yet records the eight-number candidates");
  });

  it("tallies the two arms separately", () => {
    const summary = summarizeIntuitionTrials([
      trial([[1, 2, 3, 4, 5, 6, 7, 8]], [[1, 2, 3, 4, 5, 6]], [1, 2, 3, 40, 41, 42]),
    ]);
    expect(summary.selection.trials).toBe(1);
    expect(summary.selection.net).toBeCloseTo(0.75, 10);
    expect(summary.selectionVerdict).toContain("A count, not a verdict on skill");
    // the shortlist arm is counted independently of it
    expect(summary.informativeTrials).toBe(1);
  });
});
