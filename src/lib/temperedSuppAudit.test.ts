import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCSVorJSON } from "../parseCSVorJSON";
import { portfolioIsoDate, preparePortfolioHistory } from "./evidencePortfolio";
import { analyzeDgaAutoSuppLearningAudit, buildDgaAutoSuppCurrentComparison } from "./dgaAutoSuppLearningAudit";
import { rankSupplementaryPairs } from "./nextDrawEvidenceEnsemble";
import { rankTemperedSuppPairs, TEMPERED_SUPP_POLICY, TEMPERED_SUPP_VERSION } from "./temperedSuppPairs";
import { analyzeTemperedSuppReview } from "./temperedSuppAudit";

const history = preparePortfolioHistory(parseCSVorJSON(readFileSync("src/windfall_history_lottolyzer.csv", "utf8"))).draws
  .filter(draw => portfolioIsoDate(draw.date) <= "2026-10-23");
const selected = [3, 12, 13, 14, 31, 32, 33, 42];
const legacy = analyzeDgaAutoSuppLearningAudit(history, { activeWindowSize: 13 });
const audit = analyzeTemperedSuppReview(history, legacy);

describe("TSR-1 fixed tempered supplementary review", () => {
  it("scores the same real targets without replacing or mutating any original method", () => {
    const before = JSON.stringify(legacy);
    const result = analyzeTemperedSuppReview(history, legacy);
    expect(result.version).toBe("TSR-1");
    expect(result.records.map(row => row.targetDate)).toEqual(legacy.records.map(row => row.targetDate));
    expect(result.records).toHaveLength(357);
    expect(result.summaries.map(row => row.twoHits)).toEqual([9, 9, 12, 15]);
    expect(result.summaries[3].meanHits).toBeCloseTo(168 / 357, 12);
    expect(result.status).toBe("Watch only; no demonstrated advantage");
    expect(result.versusCurrent![0]).toBeLessThan(0);
    expect(result.versusNeutral![0]).toBeLessThan(0);
    expect(result.strata.reduce((sum, row) => sum + row.trials, 0)).toBe(357);
    expect(result.strata[1]).toMatchObject({ trials: 21, currentMean: 10 / 21, temperedMean: 6 / 21 });
    expect(JSON.stringify(legacy)).toBe(before);
    expect(result.records.every(row => row.cutoffDate < portfolioIsoDate(row.targetDate))).toBe(true);
  });

  it("never lets the target supplementary roles choose their own pair", () => {
    const last = audit.records[audit.records.length - 1], pair = last.tempered.pair;
    const changed = history.map((draw, index) => index < history.length - 1 ? draw
      : { ...draw, main: [...draw.main, ...draw.supp].filter(number => !pair.includes(number)), supp: pair.slice() });
    const replay = analyzeTemperedSuppReview(changed, analyzeDgaAutoSuppLearningAudit(changed, { activeWindowSize: 13 }));
    expect(replay.records[replay.records.length - 1].tempered.pair).toEqual(pair);
    expect(replay.records[replay.records.length - 1].tempered.hits).toBe(2);
    expect(replay.records.slice(0, -1)).toEqual(audit.records.slice(0, -1));
    expect(() => analyzeTemperedSuppReview(changed, legacy)).toThrow(/source does not match/);
  });

  it("keeps older and recent observations disjoint and bounds their influence transparently", () => {
    const before = JSON.stringify([history, selected]);
    const result = rankTemperedSuppPairs(selected, history.slice(-13), history)!;
    const n32 = result.numbers.find(row => row.number === 32)!;
    expect(result.recentDraws + result.backgroundDraws).toBe(history.length);
    expect(n32).toMatchObject({ recentAppearances: 1, recentSupps: 1, backgroundAppearances: 57, backgroundSupps: 12 });
    expect(n32.recentEvidenceShare).toBe(1 / 17);
    expect(result.numbers.every(row => row.recentLift >= 0.8 && row.recentLift <= 1.25)).toBe(true);
    expect(result.pair).toEqual([3, 32]);
    expect(result.rows.find(row => row.pair.join("-") === "3-13")?.rank).toBe(3);
    expect(result.pair).not.toEqual([3, 13]);
    expect(JSON.stringify([history, selected])).toBe(before);
    expect(TEMPERED_SUPP_POLICY).toMatchObject({ recentPriorAppearances: 16, pairPriorCoDraws: 56, pairWeight: 0.25 });
  });

  it("uses the declared neutral recency adjustment when no genuine recent/older contrast exists", () => {
    const expected = rankSupplementaryPairs(selected, history);
    for (const active of [[], history]) {
      const result = rankTemperedSuppPairs(selected, active, history)!;
      expect(result.recentContrastAvailable).toBe(false);
      expect(result.numbers.every(row => row.recentLift === 1 && row.recentEvidenceShare === 0)).toBe(true);
      expect(result.rows.map(row => ({ pair: row.pair, score: row.score }))).toEqual(expected.map(row => ({ pair: row.numbers, score: row.score })));
    }
    expect(rankTemperedSuppPairs(selected.slice(1), [], history)).toBeNull();
    expect(rankTemperedSuppPairs(selected, [], [])?.pair).toBeNull();
    const empty = analyzeTemperedSuppReview([], analyzeDgaAutoSuppLearningAudit([]));
    expect(empty.status).toBe("Insufficient evidence");
    expect(empty.summaries.every(row => row.meanHits === null && row.exactRate === null)).toBe(true);
    expect(empty.versusNeutral).toBeNull();
  });

  it("keeps current custom scopes separate from newest-N replay and rejects invalid live scopes", () => {
    const comparison = buildDgaAutoSuppCurrentComparison(history, history.slice(10, 23), selected);
    expect(comparison.scopeValid).toBe(true);
    const current = rankTemperedSuppPairs(comparison.selectedNumbers, comparison.activeHistory, comparison.fullHistory)!;
    expect(current.recentDraws).toBe(13);
    const reordered = buildDgaAutoSuppCurrentComparison(history, history.slice(10, 23).reverse(), selected);
    expect(reordered.scopeValid).toBe(false);
    expect(TEMPERED_SUPP_VERSION).toBe("TSR-1");
  });
});
