import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { AutomaticSetupReceipt } from "../src/components/AutomaticSetupReceipt";
import type { AppPresetSnapshot } from "../src/lib/presets";
import { readFileSync } from "node:fs";
import { PredictionJournalPanel } from "../src/components/PredictionJournalPanel";
import { PREDICTION_JOURNAL_STORAGE_KEY } from "../src/lib/predictionJournal";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("Automatic setup receipt UI and wiring", () => {
  it("opens legacy receipts without inventing timestamps and exposes searchable saved Off values", async () => {
    const container = document.createElement("div"); document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => { root.render(React.createElement(AutomaticSetupReceipt, { snapshot: { rwr45Enabled: false, minRecentMatches: 0 } as AppPresetSnapshot })); });
    expect(container.textContent).toContain("Legacy snapshot");
    expect(container.textContent).not.toContain("rwr45Enabled");
    await act(async () => { const details = container.querySelector("details")!; details.open = true; details.dispatchEvent(new Event("toggle")); });
    const inspect = Array.from(container.querySelectorAll("button")).find(button => button.textContent === "Inspect all saved values")!;
    await act(async () => inspect.click());
    expect(container.textContent).toContain("rwr45Enabled");
    expect(container.textContent).toContain("Off");
    expect(container.querySelector("input[type=search]")).not.toBeNull();
    expect(container.textContent).toContain("Missing details are not reconstructed");
    await act(async () => root.unmount()); container.remove();
  });
  it("captures omitted main-generator controls, real scopes and actual execution before result handling", () => {
    const app = readFileSync("src/App.tsx", "utf8");
    const snapshot = app.slice(app.indexOf("  function buildSnapshot("), app.indexOf("  function applySnapshot("));
    for (const field of ["rwr45Enabled", "maxLastDrawMatchesEnabled", "maxLastDrawMatchesValue", "mrbEnabled", "mrbIncludeSupp", "mrbBucketBoosts", "monthlyConstraintPayload", "savedZoneWeights", "ratioOptions", "generationSessionRows"]) expect(snapshot).toContain(field);
    expect(snapshot).toContain('setupHistoryScope("Active WFMQYH", realFilteredHistory)');
    expect(app).toContain('attachGenerationExecution(generationSetup, "standard", workerArgs, workerArgs.randomSeed)');
    expect(app).toContain('recordPredictionCaptureOutput("generated", processedCandidates, executionSetup)');
    expect(app).toContain("captureSession={journalCaptureSession}");
    expect(app).toContain('"app:autosave:v1", () => buildSnapshot({ includeReceipt: false })');
  });
  it("keeps the draft open if the browser cannot persist its receipt", async () => {
    localStorage.clear();
    const container = document.createElement("div"); document.body.appendChild(container);
    const root = createRoot(container);
    try {
      await act(async () => root.render(React.createElement(PredictionJournalPanel, {
        history: [{ date: "10/30/26", main: [1,2,3,4,5,6], supp: [7,8] }], newPredictionDraft: { id: 1 },
        now: () => "2026-11-02T06:00:00Z", getSetupSnapshot: () => ({ knobs: {}, rwr45Enabled: false } as AppPresetSnapshot),
      })));
      const notes = container.querySelector("textarea[aria-label=Notes]") as HTMLTextAreaElement;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(notes, "Keep my reasoning");
        notes.dispatchEvent(new Event("input", { bubbles: true }));
      });
      const realSetItem = Storage.prototype.setItem;
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(function(this: Storage, key, value) {
        if (key === PREDICTION_JOURNAL_STORAGE_KEY) throw new DOMException("Full", "QuotaExceededError");
        realSetItem.call(this, key, value);
      });
      await act(async () => Array.from(container.querySelectorAll("button")).find(button => button.textContent === "Save prediction")!.click());
      expect(container.textContent).toContain("Prediction was not saved");
      expect(notes.value).toBe("Keep my reasoning");
      expect(container.querySelector("[data-testid=prediction-journal-draft-region]")).not.toBeNull();
      expect(JSON.parse(localStorage.getItem(PREDICTION_JOURNAL_STORAGE_KEY) ?? "[]")).toHaveLength(0);
    } finally {
      vi.restoreAllMocks(); await act(async () => root.unmount()); container.remove(); localStorage.clear();
    }
  });
});
