import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import { PredictionJournalPanel } from "../src/components/PredictionJournalPanel";
import { JournalNumberGroup } from "../src/components/JournalNumberGroup";
import { buildPredictionJournalEntry, PREDICTION_JOURNAL_STORAGE_KEY } from "../src/lib/predictionJournal";
import { buildPredictionCaptureBatch, parsePredictionCaptureRows } from "../src/lib/predictionCapture";
import type { Draw } from "../src/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const anchor: Draw = { date: "2026-06-24", main: [30, 31, 32, 33, 34, 35], supp: [36, 37] };
const target: Draw = { date: "2026-06-26", main: [1, 2, 3, 4, 5, 6], supp: [7, 8] };
const later: Draw = { date: "2026-06-29", main: [40, 41, 42, 43, 44, 45], supp: [38, 39] };
const makeEntry = (numbers: number[], targetKind: "nextDraw" | "next3Draws" = "nextDraw") => buildPredictionJournalEntry({
  id: "highlight-entry", latestDraw: anchor, now: "2026-06-25T01:00:00Z", targetKind, inputs: { numbers },
});
const renderSummary = (entry: ReturnType<typeof makeEntry>, history: Draw[]) => {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(React.createElement(PredictionJournalPanel, { history, initialEntries: [entry] }));
  return container.querySelector("button[aria-controls='prediction-journal-entry-highlight-entry']")!;
};

describe("journal drawn-number highlighting", () => {
  beforeEach(() => localStorage.clear());

  it("marks actual target hits while retaining saved main/supp colours, including crossed roles", () => {
    const entry = makeEntry([1, 7, 20, 21, 22, 23, 2, 30]);
    const summary = renderSummary(entry, [anchor, target, later]);
    expect(summary.textContent).toContain("Target matches 3/8 · 2026-06-26");
    expect(summary.querySelectorAll("[data-target-hit='true']")).toHaveLength(3);
    const savedMain = summary.querySelector<HTMLElement>("[data-picked-role='main'][data-target-role='supp']")!;
    const savedSupp = summary.querySelector<HTMLElement>("[data-picked-role='supp'][data-target-role='main']")!;
    expect(savedMain.getAttribute("aria-label")).toBe("7: drawn as a supplementary on 2026-06-26");
    expect(savedMain.style.color).toBe("rgb(185, 28, 28)");
    expect(savedSupp.style.color).toBe("rgb(22, 101, 52)");
    expect(summary.querySelectorAll("[data-picked-role='main']")).toHaveLength(6);
    expect(entry.inputs.numbers).toEqual([1, 7, 20, 21, 22, 23, 2, 30]);
  });

  it("does not substitute the latest unrelated draw, or mark a pending entry as a miss", () => {
    const summary = renderSummary(makeEntry([40, 41, 42, 43, 44, 45]), [anchor, target, later]);
    expect(summary.textContent).toContain("Target matches 0/6 · 2026-06-26");
    expect(summary.querySelectorAll("[data-target-hit='true']")).toHaveLength(0);
    const pending = renderSummary(makeEntry([1, 2, 3]), [anchor, { ...target, isSimulated: true }]);
    expect(pending.querySelector("[data-target-hit]")).toBeNull();
    expect(pending.textContent).not.toContain("Target matches");
  });

  it("names the single best target in a multi-draw window, without a combined hit count", () => {
    const summary = renderSummary(makeEntry([1, 2, 40, 41, 42, 43], "next3Draws"), [anchor, target, later]);
    expect(summary.textContent).toContain("Target matches 4/6 · 2026-06-29");
    expect(summary.querySelectorAll("[data-target-hit='true']")).toHaveLength(4);
    expect(summary.textContent).not.toContain("Target matches 6/6");
  });

  it("keeps shortlist matches neutral and separate from saved main/supp roles", () => {
    const entry = buildPredictionJournalEntry({ id: "highlight-entry", latestDraw: anchor, now: "2026-06-25T01:00:00Z",
      targetKind: "nextDraw", inputMode: "shortlist", inputs: { numbers: [1, 7, 20, 21, 22, 23, 24, 25, 26] } });
    const summary = renderSummary(entry, [anchor, target]);
    expect(summary.textContent).toContain("Drawn from shortlist: 2 · 2026-06-26 · not a game or prize");
    expect(summary.querySelectorAll("[data-target-hit='true']")).toHaveLength(2);
    expect(summary.querySelectorAll("[data-picked-role='main'], [data-picked-role='supp']")).toHaveLength(0);
  });

  it("shows a batch's best game and highlights each expanded game separately without rewriting storage", async () => {
    const batch = buildPredictionCaptureBatch({ externalRows: parsePredictionCaptureRows("1,2,20,21,22,23\n3,4,5,24,25,26", { playedOnly: true }), now: "2026-06-25T01:00:00Z" });
    const entry = buildPredictionJournalEntry({ id: "highlight-entry", latestDraw: anchor, now: "2026-06-25T01:00:00Z",
      targetKind: "nextDraw", inputMode: "playedGames", captureBatch: batch, inputs: {} });
    const container = document.createElement("div"); document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () => root.render(React.createElement(PredictionJournalPanel, { history: [anchor, target], initialEntries: [entry] })));
      const before = localStorage.getItem(PREDICTION_JOURNAL_STORAGE_KEY);
      const summary = container.querySelector<HTMLButtonElement>("button[aria-controls='prediction-journal-entry-highlight-entry']")!;
      expect(summary.textContent).toContain("Game 2 of 2 (most matches)");
      expect(summary.textContent).toContain("Target matches 3/6");
      await act(async () => summary.click());
      const table = container.querySelector("[data-testid='prediction-capture-entry-scorecard'] table")!;
      const rows = table.querySelectorAll("tbody tr");
      expect(rows[0].querySelectorAll("[data-target-hit='true']")).toHaveLength(2);
      expect(rows[1].querySelectorAll("[data-target-hit='true']")).toHaveLength(3);
      expect(localStorage.getItem(PREDICTION_JOURNAL_STORAGE_KEY)).toBe(before);
    } finally { await act(async () => root.unmount()); container.remove(); }
  });

  it("provides a visible non-colour tick and accessible actual-role description", () => {
    const container = document.createElement("div");
    container.innerHTML = renderToStaticMarkup(React.createElement(JournalNumberGroup, { numbers: [7, 40], role: "main", targetDraw: target }));
    expect(container.querySelector("[data-target-hit='true'] [aria-hidden='true']")?.textContent).toBe("\u2713");
    const hit = container.querySelector<HTMLElement>("[data-target-hit='true']")!;
    expect(hit.style.borderWidth).toBe("1px");
    expect(hit.style.boxShadow).toBe("");
    expect(container.querySelector("[data-target-hit='false']")?.getAttribute("aria-label")).toBe("40: not drawn on 2026-06-26");
  });
});
