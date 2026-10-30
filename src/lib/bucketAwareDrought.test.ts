import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Draw } from "../types";
import { parseCSVorJSON } from "../parseCSVorJSON";
import { prepareNextDrawEvidenceHistory } from "./nextDrawEvidenceEnsemble";
import { computeStrictDroughtShortlist } from "./droughtHazard";
import { analyzeBucketAwareDrought, BUCKET_AWARE_DROUGHT_VERSION } from "./bucketAwareDrought";

const history = prepareNextDrawEvidenceHistory(parseCSVorJSON(readFileSync("src/windfall_history_lottolyzer.csv", "utf8")) as Draw[]).draws
  .filter(draw => new Date(draw.date).getTime() <= new Date(2026, 9, 23).getTime());
const input = { history, targetDrawDate: "2026-10-26", targetMonthLabel: "2026-10", targetDrawOrdinal: 11, targetMonthExpectedDrawCount: 13, topK: 8, threshold: 6 };
const result = analyzeBucketAwareDrought(input);

describe("DLA-2 fixed bucket-aware challenger", () => {
  it("keeps raw Strict eligibility unchanged and provides all-45 context for numbers such as N1", () => {
    const original = computeStrictDroughtShortlist(history, history, { threshold: 6 }).rows;
    expect(result.version).toBe(BUCKET_AWARE_DROUGHT_VERSION);
    expect(result.currentLists.strict).toEqual(original.slice(0, 8).map(row => row.number));
    expect(result.currentLists.strictContext.every(n => original.some(row => row.number === n))).toBe(true);
    expect(result.currentLists.strictContext).toHaveLength(result.currentLists.strict.length);
    expect(result.currentScores).toHaveLength(45);
    expect(result.currentScores[0]).toMatchObject({ number: 1, bucket: 3, drought: 3, priorMaximum: 3, strictRank: null, reachMemory: "not-reached" });
    expect(result.currentScores[0].reachTrials).toBeLessThan(result.policy.minimumStateTrials);
    expect(result.currentScores[0].withReachScore).toBe(result.currentScores[0].withoutReachScore);
    expect(result.currentScores.every(row => row.contextFactor >= 0.8 && row.contextFactor <= 1.2)).toBe(true);
    expect(result.currentLists.withReach).toHaveLength(8);
  });

  it("does not let a target's outcome change its own pre-draw lists or scores", () => {
    const target = result.records.at(-1)!;
    const chosen = target.lists.withReach;
    const changed = history.map(draw => draw.date === target.date ? { ...draw, main: chosen.slice(0, 6), supp: chosen.slice(6, 8) } : draw);
    const replay = analyzeBucketAwareDrought({ ...input, history: changed });
    const sameTarget = replay.records.find(row => row.date === target.date)!;
    expect(sameTarget.lists).toEqual(target.lists); expect(sameTarget.forecasts).toEqual(target.forecasts);
    expect(sameTarget.hits.withReach).toBe(8);
    expect(replay.records.slice(0, -1)).toEqual(result.records.slice(0, -1));
  });

  it("does not use the current month's future completion to create prior maximum memory", () => {
    const lastWarmupMonth = result.records.find(row => row.date === "11/29/24")!;
    const followingMonth = result.records.find(row => row.date === "12/2/24")!;
    expect(lastWarmupMonth.priorCompletedMonths).toBe(5);
    expect(lastWarmupMonth.forecasts.every(row => row.priorMaximum === null)).toBe(true);
    expect(followingMonth.priorCompletedMonths).toBe(6);
    expect(followingMonth.forecasts[0].priorMaximum).toBe(3);
    const future: Draw = { date: "2026-10-26", main: [1, 2, 3, 4, 5, 6], supp: [7, 8] };
    const hidden = analyzeBucketAwareDrought({ ...input, history: [...history, future] });
    expect(hidden.currentScores).toEqual(result.currentScores); expect(hidden.records).toEqual(result.records);
    expect(hidden.profile.source.futureRows).toBe(1);
  });

  it("uses real outcomes and mathematical references, with no empty-evidence replacement ranking", () => {
    expect(result.records).toHaveLength(351);
    expect(result.metrics.every(metric => Number.isFinite(metric.averageHits))).toBe(true);
    expect(result.brier.neutral).toBeCloseTo(8 / 45 * (1 - 8 / 45), 10);
    expect(result.comparisons.every(item => item.trials > 0 && item.months > 0 && item.interval?.every(Number.isFinite))).toBe(true);
    const empty = analyzeBucketAwareDrought({ ...input, history: [] });
    expect(empty.records).toEqual([]); expect(empty.currentAvailable).toBe(false);
    expect(Object.values(empty.currentLists).every(list => list.length === 0)).toBe(true);
    expect(empty.comparisons.every(item => item.status === "insufficient" && item.interval === null)).toBe(true);
  });

  it("skips incomplete stage evidence rather than treating missing draws as misses", () => {
    const missing = analyzeBucketAwareDrought({ ...input, history: history.filter(draw => draw.date !== "10/12/26") });
    expect(missing.incompleteStageTargets).toBe(5);
    expect(missing.records.some(row => ["10/14/26", "10/16/26", "10/19/26", "10/21/26", "10/23/26"].includes(row.date))).toBe(false);
    expect(missing.currentStageComplete).toBe(false); expect(missing.currentAvailable).toBe(false);
  });
});
