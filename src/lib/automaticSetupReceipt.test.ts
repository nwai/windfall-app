import { describe, expect, it } from "vitest";
import { attachAutomaticSetupContext, attachGenerationExecution, setupFingerprint, setupHistoryScope, setupReceiptRows, setupSaveTiming } from "./automaticSetupReceipt";
import { buildPredictionJournalEntry, parsePredictionJournalBackup, serializePredictionJournalBackup } from "./predictionJournal";
import type { AppPresetSnapshot } from "./presets";
import type { Draw } from "../types";

const history: Draw[] = [{ date: "10/30/26", main: [1, 2, 3, 4, 5, 6], supp: [7, 8] }];
const setup = () => attachAutomaticSetupContext({ knobs: {}, rwr45Enabled: false, maxLastDrawMatchesEnabled: true,
  maxLastDrawMatchesValue: 2, mrbEnabled: false, selectedRatios: ["4:4"], userSelectedNumbers: [1, 10],
  generationContext: { monthlyBuckets: { undrawn: new Set([1, 10]) }, arbitraryFutureSetting: 0 },
} as unknown as AppPresetSnapshot, { history: [setupHistoryScope("WFMQYH", history)],
  target: { date: "2026-11-02", month: "2026-11", ordinal: 1, monthLength: 13 } }, "2026-11-02T06:00:00Z");

describe("Automatic setup receipts", () => {
  it("records real scopes, role-sensitive fingerprints, zero/Off values and serializable monthly sets", () => {
    const snapshot = setup();
    expect(snapshot.automaticSetupContext).toMatchObject({ version: "ASR-1", source: "current-setup", capturedAt: "2026-11-02T06:00:00Z" });
    expect(snapshot.generationContext?.monthlyBuckets).toEqual({ undrawn: [1, 10] });
    expect(setupReceiptRows(snapshot)).toContainEqual({ path: "rwr45Enabled", value: "Off" });
    expect(setupReceiptRows(snapshot)).toContainEqual({ path: "generationContext.arbitraryFutureSetting", value: "0" });
    expect(setupHistoryScope("Test", [...history, { ...history[0], isSimulated: true }]).count).toBe(1);
    expect(setupHistoryScope("Test", [{ ...history[0], supp: [7, 9] }]).fingerprint).not.toBe(setupHistoryScope("Test", history).fingerprint);
    expect(setupFingerprint({ a: 0, b: false })).toBe(setupFingerprint({ b: false, a: 0 }));
    expect(setupFingerprint({ a: 1 })).not.toBe(setupFingerprint({ a: 0 }));
  });

  it("freezes the actual request and seed without embedding or mutating history", () => {
    const original = setup();
    const request = { num: 20, history, excludedNumbers: [45], randomSeed: 91 };
    const snapshot = attachGenerationExecution(original, "standard", request, 91);
    request.excludedNumbers.push(44);
    expect(snapshot.generationExecution).toEqual({ mode: "standard", randomSeed: 91, request: { num: 20, excludedNumbers: [45], randomSeed: 91 } });
    expect(snapshot.automaticSetupContext?.source).toBe("generation-start");
    expect(snapshot.lastWorkerGenerationSeed).toBe(91);
    expect(original.automaticSetupContext?.source).toBe("current-setup");
    expect(attachGenerationExecution(original, "rwr45", {}, null).generationExecution?.randomSeed).toBeNull();
  });

  it("discloses late edits and retrospective experiments without certifying local timestamps", () => {
    expect(setupSaveTiming("2026-11-02", "2026-11-02T07:00:00Z", "2026-11-02T08:00:00Z").status).toBe("before-entry-close");
    expect(setupSaveTiming("2026-11-02", "2026-11-02T07:00:00Z", "2026-11-02T09:30:00Z").status).toBe("late-or-retrospective");
    expect(setupSaveTiming("2026-11-02", "2026-11-02T07:00:00Z", "2026-11-02T08:00:00Z", true).status).toBe("late-or-retrospective");
    expect(setupSaveTiming(null, "2026-11-02T07:00:00Z", "2026-11-02T08:00:00Z").status).toBe("unknown");
    expect(setupSaveTiming("2026-11-02", "2026-11-02T07:00:00", "2026-11-02T08:00:00Z").status).toBe("unknown");
  });

  it("preserves original receipts through edits and JSON backup, including unknown legacy settings", () => {
    const original = buildPredictionJournalEntry({ latestDraw: history[0], targetKind: "nextDraw", inputs: { notes: "My intuition" },
      setupSnapshot: setup(), now: "2026-11-02T06:00:00Z" });
    const updated = buildPredictionJournalEntry({ previousEntry: original, latestDraw: history[0], targetKind: "nextDraw",
      inputs: { notes: "Reviewed reasoning" }, setupSnapshot: { ...setup(), maxLastDrawMatchesValue: 8 }, now: "2026-11-02T07:00:00Z" });
    expect(updated.setupSnapshot).toEqual(original.setupSnapshot);
    expect(updated.setupSnapshot).not.toBe(original.setupSnapshot);
    expect(updated.inputs.notes).toBe("Reviewed reasoning");
    expect(updated.createdAt).toBe(original.createdAt);
    expect(updated.setupTiming?.firstTargetDate).toBe("2026-11-02");
    expect(updated.setupTiming?.status).toBe("before-entry-close");
    const late = buildPredictionJournalEntry({ previousEntry: updated, latestDraw: history[0], targetKind: "nextDraw", inputs: updated.inputs, now: "2026-11-03T07:00:00Z" });
    expect(late.setupTiming?.status).toBe("late-or-retrospective");
    expect(late.setupSnapshot).toEqual(original.setupSnapshot);
    expect(parsePredictionJournalBackup(serializePredictionJournalBackup([updated])).entries[0].setupSnapshot).toEqual(original.setupSnapshot);
    const legacy = { ...original, setupSnapshot: undefined, setupSummary: undefined };
    expect(buildPredictionJournalEntry({ previousEntry: legacy, latestDraw: history[0], targetKind: "nextDraw", inputs: {}, setupSnapshot: setup() }).setupSnapshot).toBeUndefined();
  });
});
