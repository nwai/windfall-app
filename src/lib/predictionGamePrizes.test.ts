import { describe, expect, it } from "vitest";
import { annotateJournalGamePrize, changeGamePrizeReport, eligibleJournalPrizeTarget, normalizeGamePrizeReports } from "./predictionGamePrizes";
import { buildPredictionCaptureBatch, parsePredictionCaptureRows, scorePredictionCaptureBatch } from "./predictionCapture";
import { buildPredictionJournalEntry, parsePredictionJournalBackup, serializePredictionJournalBackup } from "./predictionJournal";
import type { Draw } from "../types";

const anchor: Draw = { date: "2026-06-24", main: [10, 11, 12, 13, 14, 15], supp: [16, 17] };
const target: Draw = { date: "2026-06-26", main: [1, 2, 3, 4, 5, 6], supp: [7, 8] };
const batch = () => buildPredictionCaptureBatch({ externalRows: parsePredictionCaptureRows("1,7,8,20,21,22\n2,3,7,8,23,24\n1,2,3,7,20,21\n20,21,22,23,24,25") });

describe("Journal per-game prize outcomes", () => {
  it("automatically finds Div6 for one OR two main matches plus both supps, without pooling games", () => {
    expect(scorePredictionCaptureBatch(batch(), target)?.gameScores.map(score => score.division)).toEqual(["Div5", "Div6", "Div6", "—"]);
    const noMain = buildPredictionCaptureBatch({ externalRows: parsePredictionCaptureRows("7,8,20,21,22,23") });
    expect(scorePredictionCaptureBatch(noMain, target)?.bestDivision).toBe("—");
  });
  it("rejects simulated, invalid, off-schedule and duplicate-date outcomes", () => {
    for (const bad of [{ ...target, isSimulated: true }, { ...target, date: "2026-06-25" }, { ...target, supp: [1, 8] }]) {
      expect(scorePredictionCaptureBatch(batch(), bad)).toBeNull();
      expect(eligibleJournalPrizeTarget([anchor, bad], bad)).toBeUndefined();
    }
    expect(eligibleJournalPrizeTarget([anchor, target, { ...target, date: "6/26/26" }], target)).toBeUndefined();
    expect(eligibleJournalPrizeTarget([anchor, target], target)?.date).toBe("2026-06-26");
  });
  it("stores reports as annotations without changing prediction timestamps, setup, reasons or computed results", () => {
    const entry = buildPredictionJournalEntry({ latestDraw: anchor, targetKind: "nextDraw", now: "2026-06-25T00:00:00Z",
      reviewStatus: "reviewedByUser", inputs: { notes: "Before the draw" }, captureBatch: batch(), inputMode: "playedGames" });
    const key = entry.captureBatch!.games.find(game => game.numbers.includes(22))!.mainKey;
    const updated = annotateJournalGamePrize(entry, key, true, "Div1", "2026-06-27T00:00:00Z");
    expect(updated.updatedAt).toBe(entry.updatedAt);
    expect(updated.createdAt).toBe(entry.createdAt);
    expect(updated.reviewedAt).toBe(entry.reviewedAt);
    expect(updated.setupSnapshot).toBe(entry.setupSnapshot);
    expect(updated.inputs).toBe(entry.inputs);
    expect(updated.captureBatch).toBe(entry.captureBatch);
    expect(updated.revision).toBe(entry.revision + 1);
    expect(updated.gamePrizeReports?.[key]).toMatchObject({ source: "user", division: "Div1", reportedAt: "2026-06-27T00:00:00Z" });
    expect(scorePredictionCaptureBatch(updated.captureBatch!, target)?.bestDivision).toBe("Div5");
    const restored = parsePredictionJournalBackup(serializePredictionJournalBackup([updated])).entries[0];
    expect(restored.gamePrizeReports).toEqual(updated.gamePrizeReports);
    expect(restored.outcomeAnnotationsUpdatedAt).toBe("2026-06-27T00:00:00Z");
    const broken = { ...updated, gamePrizeReports: { bogus: { source: "automatic", division: "Div0" } } };
    const imported = parsePredictionJournalBackup(JSON.stringify([broken])).entries;
    expect(imported).toHaveLength(1);
    expect(imported[0].gamePrizeReports).toBeUndefined();
    expect(annotateJournalGamePrize(entry, "not-a-game", true, "Div6", "2026-06-27T00:00:00Z")).toBe(entry);
  });
  it("keeps reports by six-number identity and removes malformed or removed-game annotations", () => {
    const initial = changeGamePrizeReport({}, "1-7-8-20-21-22", true, "Div6", "2026-06-25T00:00:00Z");
    const updated = changeGamePrizeReport(initial, "1-7-8-20-21-22", true, "Div5", "2026-06-27T00:00:00Z");
    expect(updated["1-7-8-20-21-22"].reportedAt).toBe("2026-06-25T00:00:00Z");
    expect(normalizeGamePrizeReports(updated, [])).toEqual({});
    expect(normalizeGamePrizeReports({ bad: { division: "Div0" } }, ["bad"])).toEqual({});
    expect(changeGamePrizeReport(updated, "1-7-8-20-21-22", false, null, "2026-06-27T00:00:00Z")).toEqual({});
  });
});
