import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Draw } from "../types";
import { parseCSVorJSON } from "../parseCSVorJSON";
import { preparePortfolioHistory } from "./evidencePortfolio";
import { parseDrawDateToEpoch } from "./recentDraws";
import { buildSupplementaryPairComparison } from "./supplementaryPairComparison";

const prior = preparePortfolioHistory(parseCSVorJSON(readFileSync("src/windfall_history_lottolyzer.csv", "utf8"))).draws
  .filter(draw => parseDrawDateToEpoch(draw.date) <= parseDrawDateToEpoch("10/23/26"));
// Actual 26 October result supplied by the user, not a generated historical outcome.
const actual: Draw = { date: "10/26/26", main: [32, 33, 42, 12, 14, 31], supp: [13, 3] };
const anchors = [...actual.main, ...actual.supp];

describe("supplementary pair provenance and the October known-eight case", () => {
  it("reproduces the prior-only role choices without claiming that its supplied eight were predicted", () => {
    const before = JSON.stringify(prior);
    const result = buildSupplementaryPairComparison(anchors, prior.slice(-13), prior)!;
    expect(result.fullDrawCount).toBe(381);
    expect(result.fullLatestDate).toBe("10/23/26");
    expect(result.matchingAnchorDrawDates).toEqual([]);
    expect(result.current.pair).toEqual([14, 32]);
    expect(result.alternative.pair).toEqual([13, 14]);
    expect(result.rows.find(row => row.pair.join("-") === "3-13")).toMatchObject({
      fullCoDraws: 10, fullPairSuppCount: 1, windowCoDraws: 0, autoRank: 14, blendRank: 2,
    });
    expect(result.rows).toHaveLength(28);
    expect(new Set(result.rows.flatMap(row => row.pair))).toEqual(new Set(anchors));
    expect(JSON.stringify(prior)).toBe(before);
  });

  it("explicitly identifies a selected result once included, rather than silently treating refreshed counts as a pre-draw record", () => {
    const loaded = [...prior, actual];
    const result = buildSupplementaryPairComparison(anchors, loaded.slice(-13), loaded)!;
    expect(result.matchingAnchorDrawDates).toEqual(["10/26/26"]);
    expect(result.fullLatestDate).toBe("10/26/26");
    expect(result.rows.find(row => row.pair.join("-") === "3-13")).toMatchObject({ fullCoDraws: 11, fullPairSuppCount: 2 });
  });
});
