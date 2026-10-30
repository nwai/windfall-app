import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { Draw } from "../types";
import { parseCSVorJSON } from "../parseCSVorJSON";
import { analyzeUndrawnHistory, prepareUndrawnHistory, undrawnIsoDate, UNDRAWN_AUDIT_PROTOCOL } from "./undrawnForecast";

// Recorded real outcomes are the replay fixture; mutations below test rejection and leakage guards only.
const recorded = parseCSVorJSON(readFileSync("src/windfall_history_lottolyzer.csv", "utf8")) as Draw[];
const history = prepareUndrawnHistory(recorded).draws.slice(0, 90);

describe("real-history undrawn validation", () => {
  it("uses no sampler and returns unavailable metrics, not invented zero results, without real targets", () => {
    const empty = analyzeUndrawnHistory([], { includeSupp: true });
    expect(empty.records).toEqual([]);
    expect(empty.summary).toMatchObject({ targets: 0, meanCorrect: null, medianCorrect: null, meanBlocked: null, frequencyMean: null, verdict: "insufficient" });
    expect(empty.current.top).toEqual([]);
    const random = vi.spyOn(Math, "random").mockImplementation(() => { throw new Error("Sampling forbidden"); });
    try { expect(analyzeUndrawnHistory(history, { includeSupp: true }).records.length).toBeGreaterThan(0); }
    finally { random.mockRestore(); }
    expect(readFileSync("src/lib/undrawnForecast.ts", "utf8")).not.toMatch(/seededRng|weightedSample|Math\.random|DEFAULT_TRIALS/);
  });

  it("reconstructs every score from actual targets in both mains and mains+supp modes", () => {
    for (const includeSupp of [false, true]) {
      const result = analyzeUndrawnHistory(history, { includeSupp, lookback: 13 });
      expect(result.records).toHaveLength(history.length - 13);
      const expected = 5 * (45 - (includeSupp ? 8 : 6)) / 45;
      let correct = 0, blocked = 0, frequency = 0;
      for (const row of result.records) {
        const actual = history.find(draw => undrawnIsoDate(draw.date) === row.targetDate)!;
        const hits = new Set(includeSupp ? [...actual.main, ...actual.supp] : actual.main);
        expect(row.advisedUndrawn).toHaveLength(5);
        expect(new Set(row.advisedUndrawn).size).toBe(5);
        expect(row.stayedUndrawn).toEqual(row.advisedUndrawn.filter(n => !hits.has(n)));
        expect(row.drawnDespiteAdvice).toEqual(row.advisedUndrawn.filter(n => hits.has(n)));
        expect(row.frequencyCorrect).toBe(row.frequencyOnly.filter(n => !hits.has(n)).length);
        expect(row.lowerSupportDrawn).toEqual(row.lowerAbsenceSupport.filter(n => hits.has(n)));
        expect(row.randomExpected).toBeCloseTo(expected);
        expect(row.trainingDraws).toBe(13);
        correct += row.stayedUndrawn.length; blocked += row.drawnDespiteAdvice.length; frequency += row.frequencyCorrect;
      }
      expect(result.summary.meanCorrect).toBe(correct / result.records.length);
      expect(result.summary.meanBlocked).toBe(blocked / result.records.length);
      expect(result.summary.frequencyMean).toBe(frequency / result.records.length);
      expect(result.summary.randomMean).toBeCloseTo(expected);
      expect(result.summary.vsRandom![0]).toBeLessThanOrEqual(correct / result.records.length - expected);
      expect(result.numberAudit.reduce((sum, row) => sum + row.advised, 0)).toBe(result.records.length * 5);
      expect(result.numberAudit.reduce((sum, row) => sum + row.stayedUndrawn, 0)).toBe(correct);
    }
  });

  it("never trains on its target or later outcomes, and keeps earlier rows unchanged when history grows", () => {
    const prefix = analyzeUndrawnHistory(history.slice(0, 50), { includeSupp: true });
    const full = analyzeUndrawnHistory(history, { includeSupp: true });
    expect(full.records.slice(0, prefix.records.length)).toEqual(prefix.records);
    const row = full.records[12], targetIndex = history.findIndex(draw => undrawnIsoDate(draw.date) === row.targetDate);
    const before = analyzeUndrawnHistory(history.slice(0, targetIndex), { includeSupp: true });
    expect(row.advisedUndrawn).toEqual(before.current.top.map(item => item.number));
    const altered = history.map((draw, index) => index === targetIndex ? { ...history[0], date: draw.date } : draw);
    const alteredRow = analyzeUndrawnHistory(altered, { includeSupp: true }).records.find(item => item.targetDate === row.targetDate)!;
    expect(alteredRow.advisedUndrawn).toEqual(row.advisedUndrawn);
    expect(row.cutoffDate < row.targetDate).toBe(true);
    expect(full.version).toBe(UNDRAWN_AUDIT_PROTOCOL.version);
  });

  it("rejects simulated, malformed and off-schedule evidence and quarantines conflicting dates", () => {
    const contaminated = [...history, history[0], { ...history[0], date: "not-a-date" },
      { ...history[0], date: "2024-05-21" }, { ...history[0], date: "2024-05-22", isSimulated: true },
      { ...history[2], date: history[1].date }];
    const prepared = prepareUndrawnHistory(contaminated);
    expect(prepared.draws).toHaveLength(history.length - 1);
    expect(prepared.draws.some(draw => draw.date === history[1].date)).toBe(false);
    expect(prepared.warnings.join(" ")).toMatch(/simulated.*malformed.*duplicate.*conflicting.*off-schedule/);
    expect(prepared.ignoredRows).toBe(6);
    const simOnly = analyzeUndrawnHistory(history.map(draw => ({ ...draw, isSimulated: true })), { includeSupp: true });
    expect(simOnly.records).toEqual([]);
    expect(simOnly.current.top).toEqual([]);
  });

  it("does not bridge missing scheduled draws for targets, transitions or streaks", () => {
    const gapped = history.filter((_, index) => index !== 20);
    const result = analyzeUndrawnHistory(gapped, { includeSupp: true, lookback: 13 });
    expect(result.gapTargets).toBe(1);
    expect(result.records.some(row => row.targetDate === undrawnIsoDate(history[21].date))).toBe(false);
    const twoNonAdjacent = analyzeUndrawnHistory([history[0], history[2]], { includeSupp: true, lookback: 1 });
    expect(twoNonAdjacent.records).toEqual([]);
    const advice = analyzeUndrawnHistory([history[0], history[2]], { includeSupp: true, lookback: 2 });
    expect(advice.current.ranking.every(row => row.transitionTrials === 0)).toBe(true);
  });

  it("supports one-draw and expanding lookbacks without using future data or changing input", () => {
    const original = JSON.stringify(history);
    const one = analyzeUndrawnHistory(history, { includeSupp: true, lookback: 1 });
    expect(one.warmup).toBe(1); expect(one.records).toHaveLength(history.length - 1);
    expect(one.records.every(row => row.trainingDraws === 1)).toBe(true);
    const expanding = analyzeUndrawnHistory(history, { includeSupp: true, lookback: history.length });
    expect(expanding.warmup).toBe(13);
    expect(expanding.records[0].trainingDraws).toBe(13);
    expect(expanding.records.at(-1)!.trainingDraws).toBe(history.length - 1);
    expect(expanding.current.trainingDraws).toBe(history.length);
    expect(analyzeUndrawnHistory(history, { includeSupp: true, lookback: Number.NaN }).lookback).toBe(13);
    expect(JSON.stringify(history)).toBe(original);
  });

  it("keeps tied numbers tied and uses numeric order rather than the hidden target to resolve them", () => {
    const result = analyzeUndrawnHistory(history.slice(0, 1), { includeSupp: true });
    expect(result.current.cutoffTies).toBe(37);
    const absent = Array.from({ length: 45 }, (_, index) => index + 1).filter(n => ![...history[0].main, ...history[0].supp].includes(n));
    expect(result.current.top.map(row => row.number)).toEqual(absent.slice(0, 5));
    expect(result.summary.verdict).toBe("insufficient");
  });
});
