import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildDrawGrid, findDiamondsAllRadii, getPredictedNumbers, makeDiamond } from "../src/dga";

/**
 * getPredictedNumbers answers one question: which numbers does a found diamond put
 * in the Next column? Until 26 December 2026 it answered a different one - every
 * number the diamond spanned, whose cells sit in columns the history has already
 * settled.
 */
describe("a diamond predicts the one number whose cell is in the prediction column", () => {
  it("returns the tip alone, not the rows the diamond spans", () => {
    // centre on number 20 (row 19), tip reaching column 10
    const diamond = makeDiamond(19, 9, 1);
    expect(getPredictedNumbers([diamond], 10)).toEqual([20]);
  });

  it("still returns one number at radius 4, where it used to return nine", () => {
    const diamond = makeDiamond(19, 6, 4);
    const predicted = getPredictedNumbers([diamond], 10);
    expect(predicted).toEqual([20]);
    // the regression this pins: 16..24 were all returned before
    expect(predicted).toHaveLength(1);
    for (const spanned of [16, 17, 18, 19, 21, 22, 23, 24]) {
      expect(predicted).not.toContain(spanned);
    }
  });

  it("ignores a diamond whose tip falls short of the prediction column", () => {
    expect(getPredictedNumbers([makeDiamond(19, 8, 1)], 10)).toEqual([]);
  });

  it("ignores a diamond centred beyond the prediction column", () => {
    expect(getPredictedNumbers([makeDiamond(19, 12, 1)], 10)).toEqual([]);
  });

  it("ignores a diamond whose body crosses the column but whose tip overshoots it", () => {
    // Centre at column 9, radius 4, so the tip lands on column 13 and the body
    // crosses column 11 at two rows - numbers 18 and 22. Those are not a prediction:
    // for such a diamond to exist, its cells in that column must ALREADY be filled,
    // so naming them predicts nothing. The detector cannot build one of these against
    // the last column, because findDiamondsAllRadii keeps every centre at least
    // `radius` from the edge - but the reach guard is what makes that hold for any
    // other prediction column a caller passes in.
    expect(getPredictedNumbers([makeDiamond(19, 8, 4)], 10)).toEqual([]);
  });

  it("gathers the tips of several diamonds reaching the same column, sorted and 1-based", () => {
    const predicted = getPredictedNumbers([
      makeDiamond(29, 8, 2),   // number 30
      makeDiamond(4, 9, 1),    // number 5
      makeDiamond(14, 6, 4),   // number 15
    ], 10);
    expect(predicted).toEqual([5, 15, 30]);
  });

  it("returns nothing when there are no diamonds at all", () => {
    expect(getPredictedNumbers([], 10)).toEqual([]);
  });
});

describe("what the detector finds in the real history", () => {
  // Pins the claim the "Show found diamonds" tooltip makes to the user. If the
  // history grows and the detector starts finding more, this fails and the
  // tooltip must be rewritten rather than quietly going stale.
  const draws = readFileSync(resolve(process.cwd(), "src/windfall_history_lottolyzer.csv"), "utf8")
    .trim().split("\n").slice(1)
    .map((line) => {
      const f = line.split(",");
      return { date: f[0], main: f.slice(1, 7).map(Number), supp: f.slice(7, 9).map(Number) };
    })
    .filter((d) => [...d.main, ...d.supp].every((n) => Number.isInteger(n) && n >= 1 && n <= 45))
    .reverse();   // both loaders sort ascending by date, so the app's grid is oldest-first

  const grid = buildDrawGrid(draws, 45, draws.length).map((row) => [...row, 0]);
  const nextColumn = grid[0].length - 1;
  const found = findDiamondsAllRadii(grid, 1, 4);

  it("finds exactly one diamond, which is not none", () => {
    expect(found).toHaveLength(1);
  });

  it("finds it on number 26, at radius 1, centred on the draw of 30 November 2026", () => {
    const [diamond] = found;
    expect(diamond.centerRow + 1).toBe(26);
    expect(diamond.radius).toBe(1);
    expect(draws[diamond.centerCol].date).toBe("11/30/26");
  });

  it("leaves that diamond short of the Next column, however many draws are added", () => {
    // Pinning the exact gap would fail every time Kono records a draw, which is three
    // times a week. What matters is that the tip does not reach the prediction column.
    const [diamond] = found;
    expect(diamond.centerCol + diamond.radius).toBeLessThan(nextColumn);
  });

  it("predicts nothing from the real draws alone", () => {
    expect(getPredictedNumbers(found, nextColumn)).toEqual([]);
  });

  it("would predict the one number completed, if a simulated pick completed a diamond", () => {
    // number 26 again, this time with the Next column filled in by a simulated pick
    const simulated = grid.map((row) => [...row]);
    const row = 25;
    simulated[row][nextColumn] = 1;
    simulated[row][nextColumn - 1] = 1;
    simulated[row - 1][nextColumn - 1] = 1;
    simulated[row + 1][nextColumn - 1] = 1;
    simulated[row][nextColumn - 2] = 1;
    const withSimulated = findDiamondsAllRadii(simulated, 1, 4)
      .filter((d) => d.centerCol + d.radius === nextColumn);
    expect(withSimulated.length).toBeGreaterThan(0);
    expect(getPredictedNumbers(withSimulated, nextColumn)).toEqual([26]);
  });
});
