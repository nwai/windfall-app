import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PredictionJournalPanel } from "../src/components/PredictionJournalPanel";
import { buildPredictionJournalEntry, PREDICTION_JOURNAL_STORAGE_KEY, type PredictionJournalEntry } from "../src/lib/predictionJournal";
import { appendPredictionCaptureRun, buildPredictionCaptureBatch, createPredictionCaptureSession, parsePredictionCaptureRows, predictionCaptureGameReasons } from "../src/lib/predictionCapture";
import type { AppPresetSnapshot } from "../src/lib/presets";
import type { Draw } from "../src/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const source: Draw = { date: "2026-06-24", main: [10, 11, 12, 13, 14, 15], supp: [16, 17] };
const now = () => "2026-06-25T00:00:00Z";
const games = ["1,2,3,4,5,6", "7,8,9,10,11,12", "13,14,15,16,17,18", "19,20,21,22,23,24"];
let container: HTMLDivElement;
let root: Root;
const input = async (element: HTMLInputElement | HTMLTextAreaElement, value: string) => act(async () => {
  Object.getOwnPropertyDescriptor(element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value")!.set!.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
});
const click = async (element: Element) => act(async () => { (element as HTMLElement).click(); });
const button = (text: string) => Array.from(container.querySelectorAll("button")).find(item => item.textContent === text)!;
const reason = (scope: Element, key: string) => scope.querySelector<HTMLInputElement>(`input[value='${key}']`)!;
const saved = (): PredictionJournalEntry[] => JSON.parse(localStorage.getItem(PREDICTION_JOURNAL_STORAGE_KEY) ?? "[]");

describe("journal paste games workflow", () => {
  beforeEach(async () => {
    localStorage.clear();
    container = document.createElement("div"); document.body.append(container); root = createRoot(container);
    await act(async () => root.render(React.createElement(PredictionJournalPanel, { history: [source], now, newPredictionDraft: { id: 1, inputMode: "playedGames" } })));
  });
  afterEach(async () => { await act(async () => root.unmount()); container.remove(); });

  it("saves four games with inherited and individual reasons, restores edits and scores each real target independently", async () => {
    const textarea = container.querySelector<HTMLTextAreaElement>("textarea")!;
    expect(container.textContent).not.toContain("Odd/even ratio");
    await input(textarea, games.join("\n"));
    const shared = container.querySelector("[aria-label='Shared selection reasons']")!;
    await click(reason(shared, "dgaPattern")); await click(reason(shared, "selectionInsights"));
    const first = container.querySelector("details[aria-label='Game 1 reasons']")!;
    await click(first.querySelector("summary")!);
    await click(first.querySelector("input[type='checkbox']")!);
    await click(reason(first, "dgaPattern"));
    await click(reason(first, "other"));
    await input(first.querySelector<HTMLInputElement>("input[placeholder='Describe the reason briefly']")!, "Terminal family observation");
    await click(reason(shared, "selectionInsights")); await click(reason(shared, "idmBuckets"));
    expect(reason(first, "selectionInsights").checked).toBe(true);
    expect(reason(first, "idmBuckets").checked).toBe(false);
    await input(textarea, [games[1], games[0], games[2], games[3]].join("\n"));
    await click(container.querySelector("input[value='reviewedByUser']")!);
    await click(button("Save prediction"));
    const entry = saved()[0];
    const batch = entry.captureBatch!;
    expect(entry.inputMode).toBe("playedGames");
    expect(entry.inputs.numbers).toBeUndefined();
    expect(entry.inputs.oddEvenRatio).toBeUndefined();
    expect(entry.reviewStatus).toBe("reviewedByUser");
    expect(batch.games).toHaveLength(4);
    expect(batch.games[0].numbers).toEqual([7, 8, 9, 10, 11, 12]);
    const custom = batch.games.find(game => game.mainKey === "1-2-3-4-5-6")!;
    expect(predictionCaptureGameReasons(batch, custom).map(item => item.key)).toEqual(["selectionInsights", "other"]);
    expect(predictionCaptureGameReasons(batch, batch.games[0]).map(item => item.key)).toEqual(["dgaPattern", "idmBuckets"]);
    expect(custom.selectionReasonOverride?.[1].detail).toBe("Terminal family observation");
    expect(batch.sourceSummary.externalGames).toBe(4);
    await click(container.querySelector("button[aria-controls^='prediction-journal-entry-']")!);
    expect(container.textContent).toContain("No individual game has a historical D1/D2 match");
    await click(container.querySelector("button[aria-label^='Inspect game 2:']")!);
    expect(container.textContent).toContain("Terminal family observation");
    await click(button("Edit prediction"));
    const restored = container.querySelector("details[aria-label='Game 2 reasons']")!;
    expect(restored.querySelector<HTMLInputElement>("input[type='checkbox']")!.checked).toBe(true);
    await click(button("Update prediction"));
    expect(saved()[0].id).toBe(entry.id);
    expect(saved()[0].revision).toBe(2);
    const target: Draw = { date: "2026-06-26", main: [1, 2, 3, 4, 5, 6], supp: [7, 8] };
    await act(async () => root.render(React.createElement(PredictionJournalPanel, { history: [source, target], now, newPredictionDraft: { id: 1, inputMode: "playedGames" } })));
    expect(container.textContent).toContain("Prize Div1");
    expect(container.textContent).toContain("4 games checked");
    await click(container.querySelector("button[aria-controls^='prediction-journal-entry-']")!);
    expect(container.textContent).toContain("Played games and portfolio scorecard");
    expect(container.textContent).toContain("Reasons");
    expect(container.textContent).toContain("Div1");
    expect(button("Edit prediction")).toBeUndefined();
  });

  it("blocks invalid rows without silently dropping them or inventing supplementary choices", async () => {
    const textarea = container.querySelector<HTMLTextAreaElement>("textarea")!;
    await input(textarea, `${games[0]}\n1,2,3,4,5,6,7,8`);
    expect(container.textContent).toContain("Line 2: Enter exactly 6 numbers");
    expect((button("Save prediction") as HTMLButtonElement).disabled).toBe(true);
    expect(saved()).toEqual([]);
    await input(textarea, Array.from({ length: 6 }, (_, index) => games[index % games.length]).join("\n"));
    expect((button("Save prediction") as HTMLButtonElement).disabled).toBe(false);
    await click(button("Save prediction"));
    expect(saved()[0].captureBatch!.sourceSummary.purchasedLines).toBe(6);
    expect(saved()[0].captureBatch!.analyticalForecasts).toEqual([]);
    expect(container.textContent).toContain("Not reviewed");
  });

  it("shows the group spread and frozen run receipts only after the intended draw is available", async () => {
    const session = appendPredictionCaptureRun(createPredictionCaptureSession(now()), {
      action: "generated", candidates: [{ main: [1, 2, 8, 9, 10, 11], supp: [29, 30] }],
      setupSnapshot: { customDrawCount: 13 } as AppPresetSnapshot, now: now(), windowLabel: "Custom", windowDrawCount: 13,
    }).session;
    const batch = buildPredictionCaptureBatch({ session, externalRows: parsePredictionCaptureRows([
      "1,2,8,9,10,11", "3,4,12,13,14,15", "5,6,16,17,18,19", "1,7,20,21,22,23",
    ].join("\n")), now: now() });
    const entry = buildPredictionJournalEntry({ latestDraw: source, targetKind: "nextDraw", inputMode: "playedGames", inputs: {}, captureBatch: batch, now: now() });
    const later: Draw = { date: "2026-06-29", main: [1, 2, 8, 9, 10, 11], supp: [12, 13] };
    const target: Draw = { date: "2026-06-26", main: [1, 2, 3, 4, 5, 6], supp: [7, 8] };
    const initialEntries = [entry];
    const journal = { key: "coverage-fixture", now, initialEntries, viewEntriesRequestId: 1 };
    await act(async () => root.render(React.createElement(PredictionJournalPanel, { ...journal, history: [source, later] })));
    await click(container.querySelector("button[aria-controls^='prediction-journal-entry-']")!);
    expect(container.textContent).toContain("Awaiting the valid 2026-06-26 draw result. Later draws are not substituted.");
    expect(container.querySelector("[data-testid='prediction-entry-target-prize-pill']")).toBeNull();
    expect(button("Edit prediction")).toBeUndefined();
    expect(container.querySelector("[aria-label='Group coverage review']")).toBeNull();

    await act(async () => root.render(React.createElement(PredictionJournalPanel, { ...journal, history: [source, target, later] })));
    expect(container.textContent).toContain("Worth reviewing: 8/8 covered");
    const review = container.querySelector("[aria-label='Group coverage review']")!;
    expect(review.textContent).toContain("6/6 mains (0 mains short)");
    expect(review.textContent).toContain("2/6 mains (4 mains short)");
    expect(review.textContent).toContain("4.09/8 expected hits for 23 unique picks");
    expect(container.querySelector("[data-testid='prediction-entry-target-prize-pill']")).toBeNull();
    expect(review.querySelector("tbody tr")?.textContent).toContain("Game 1, Game 2");
    expect(review.textContent).toContain("Game 1 · generated run");
    expect(review.textContent).toContain("Game 2, Game 3, Game 4: source unknown");
  });

  it("keeps manual prize reports by game identity and checks Div6 automatically when its real target arrives", async () => {
    const winning = "1,7,8,20,21,22", losing = "30,31,32,33,34,35";
    const textarea = container.querySelector<HTMLTextAreaElement>("textarea")!;
    await input(textarea, `${winning}\n${losing}`);
    const first = container.querySelector("details[aria-label='Game 1 reasons']")!;
    await click(first.querySelector("summary")!);
    await click(first.querySelector("input[aria-label='Prize reported for game 1']")!);
    const division = first.querySelector("select")!;
    await act(async () => { division.value = "Div5"; division.dispatchEvent(new Event("change", { bubbles: true })); });
    await input(textarea, `${losing}\n${winning}`);
    await click(button("Save prediction"));
    const original = saved()[0];
    expect(original.gamePrizeReports?.["1-7-8-20-21-22"].division).toBe("Div5");
    expect(original.gamePrizeReports?.["30-31-32-33-34-35"]).toBeUndefined();
    const target: Draw = { date: "2026-06-26", main: [1,2,3,4,5,6], supp: [7,8] };
    await act(async () => root.render(React.createElement(PredictionJournalPanel, { history: [source, target], now, newPredictionDraft: { id: 1, inputMode: "playedGames" } })));
    await click(container.querySelector("button[aria-controls^='prediction-journal-entry-']")!);
    expect(button("Edit prediction")).toBeUndefined();
    await click(container.querySelector("button[aria-label^='Inspect game 2:']")!);
    const automatic = container.querySelector<HTMLInputElement>("input[aria-label='Game 2 automatic prize qualification']")!;
    expect(automatic.checked).toBe(true); expect(automatic.disabled).toBe(true);
    expect(container.textContent).toContain("Qualifies for Div6");
    expect(container.textContent).toContain("does not match this target's calculated result");
    const reportDivision = container.querySelector<HTMLSelectElement>(".prediction-game-prize select")!;
    await act(async () => { reportDivision.value = "Div6"; reportDivision.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(saved()[0].gamePrizeReports?.["1-7-8-20-21-22"].division).toBe("Div6");
    expect(saved()[0].updatedAt).toBe(original.updatedAt);
    expect(saved()[0].createdAt).toBe(original.createdAt);
    expect(saved()[0].inputs).toEqual(original.inputs);
    expect(saved()[0].captureBatch).toEqual(original.captureBatch);
    expect(saved()[0]).not.toHaveProperty("scores");
    expect(saved()[0]).not.toHaveProperty("targetDraws");
    const corrected: Draw = { ...target, supp: [7,9] };
    await act(async () => root.render(React.createElement(PredictionJournalPanel, { history: [source, corrected], now, newPredictionDraft: { id: 1, inputMode: "playedGames" } })));
    expect(container.querySelector<HTMLInputElement>("input[aria-label='Game 2 automatic prize qualification']")!.checked).toBe(false);
    expect(container.textContent).toContain("No qualifying prize");
    expect(saved()[0].gamePrizeReports?.["1-7-8-20-21-22"].division).toBe("Div6");
    const later: Draw = { date: "2026-06-29", main: [1,7,8,20,21,22], supp: [30,31] };
    await act(async () => root.render(React.createElement(PredictionJournalPanel, { history: [source, corrected, later], now, newPredictionDraft: { id: 1, inputMode: "playedGames" } })));
    expect(container.querySelector<HTMLInputElement>("input[aria-label='Game 2 automatic prize qualification']")!.checked).toBe(false);
    expect(container.textContent).not.toContain("Qualifies for Div1");
  });

  it("distinguishes an empty custom list from inheritance and lets the user restore inheritance", async () => {
    await input(container.querySelector<HTMLTextAreaElement>("textarea")!, games[0]);
    const shared = container.querySelector("[aria-label='Shared selection reasons']")!;
    await click(reason(shared, "dgaPattern"));
    const game = container.querySelector("details[aria-label='Game 1 reasons']")!;
    await click(game.querySelector("summary")!);
    const toggle = game.querySelector<HTMLInputElement>("input[type='checkbox']")!;
    await click(toggle); await click(reason(game, "dgaPattern"));
    await click(button("Save prediction"));
    expect(saved()[0].captureBatch!.games[0].selectionReasonOverride).toEqual([]);
    await click(container.querySelector("button[aria-controls^='prediction-journal-entry-']")!);
    await click(button("Edit prediction"));
    const edited = container.querySelector("details[aria-label='Game 1 reasons']")!;
    await click(edited.querySelector("input[type='checkbox']")!);
    await click(button("Update prediction"));
    const batch = saved()[0].captureBatch!;
    expect(batch.games[0].selectionReasonOverride).toBeUndefined();
    expect(predictionCaptureGameReasons(batch, batch.games[0])[0].key).toBe("dgaPattern");
  });

  it("converts game-like multiline input explicitly, retaining punctuation errors, notes and reasons", async () => {
    await act(async () => root.render(React.createElement(PredictionJournalPanel, { history: [source], now, newPredictionDraft: { id: 2 } })));
    const raw = "3,37,35,29,10,22\n1,14,22,28,30,39\n45,40,1.22.30,39\n6,10,11,15,12,43";
    await input(container.querySelector<HTMLTextAreaElement>("textarea[aria-label='Numbers']")!, raw);
    await click(container.querySelector("input[value='dgaPattern']")!);
    expect(container.textContent).toContain("These look like separate games");
    expect(container.querySelector("[data-testid='prediction-draft-prize-collision']")).toBeNull();
    await click(button("Open as games"));
    const rows = container.querySelector<HTMLTextAreaElement>("textarea")!;
    expect(rows.value).toBe(raw);
    expect(container.textContent).toContain("Line 3: Use six whole numbers");
    expect((button("Save prediction") as HTMLButtonElement).disabled).toBe(true);
    expect(reason(container.querySelector("[aria-label='Shared selection reasons']")!, "dgaPattern").checked).toBe(true);
    await input(rows, raw.replace("1.22.30", "1,22,30"));
    expect((button("Save prediction") as HTMLButtonElement).disabled).toBe(false);
    await click(button("Save prediction"));
    expect(saved()[0].captureBatch!.games).toHaveLength(4);
    expect(saved()[0].inputs.notes).toContain("Observed pattern in DGA grid");
    expect(saved()[0].inputs.oddEvenRatio).toBeUndefined();
  });

  it("inspects saved games without triggering simulation or changing a locked entry", async () => {
    const simulated: number[][] = [];
    await act(async () => root.render(React.createElement(PredictionJournalPanel, { history: [source], now, newPredictionDraft: { id: 1, inputMode: "playedGames" }, onSimulateGame: numbers => simulated.push(numbers) })));
    await input(container.querySelector<HTMLTextAreaElement>("textarea")!, games.slice(0, 2).join("\n"));
    await click(button("Save prediction"));
    const target: Draw = { date: "2026-06-26", main: [1, 2, 3, 4, 5, 6], supp: [7, 8] };
    await act(async () => root.render(React.createElement(PredictionJournalPanel, { history: [source, target], now, newPredictionDraft: { id: 1, inputMode: "playedGames" }, onSimulateGame: numbers => simulated.push(numbers) })));
    const before = JSON.stringify(saved());
    await click(container.querySelector("button[aria-controls^='prediction-journal-entry-']")!);
    expect(button("Edit prediction")).toBeUndefined();
    await click(container.querySelector("button[aria-label^='Inspect game 1:']")!);
    expect(container.textContent).toContain("Real target 2026-06-26:");
    expect(simulated).toEqual([]);
    await click(button("Simulate in DGA"));
    expect(simulated).toEqual([[1, 2, 3, 4, 5, 6]]);
    expect(JSON.stringify(saved())).toBe(before);
  });

  it("saves a multiline pool as a shortlist without treating its composition as an eight-ball forecast", async () => {
    const raw = "3,37,35,29,10,22\n1,14,22,28,30,39\n45,40,1,22,30,39\n6,10,11,15,12,43";
    await act(async () => root.render(React.createElement(PredictionJournalPanel, { history: [source], now, newPredictionDraft: { id: 2 } })));
    await input(container.querySelector<HTMLTextAreaElement>("textarea[aria-label='Numbers']")!, raw);
    await input(container.querySelector<HTMLTextAreaElement>("textarea[aria-label='Notes']")!, "My combined inspection pool");
    await click(container.querySelector("input[value='dgaPattern']")!);
    await click(button("Keep as one shortlist"));
    expect(container.textContent).toContain("18 distinct numbers in one pool");
    expect(container.textContent).not.toContain("Target draw bucket-origin mix");
    expect(container.querySelector("textarea[aria-label='Terminal digits']")).toBeNull();
    await click(button("Save prediction"));
    const entry = saved()[0];
    expect(entry.inputMode).toBe("shortlist");
    expect(entry.inputs.numbers).toHaveLength(18);
    expect(entry.inputs.notes).toContain("My combined inspection pool");
    expect(entry.inputs.selectionReasons?.[0].key).toBe("dgaPattern");
    expect(entry.inputs.monthlyBuckets).toBeUndefined();
    expect(entry.inputs.terminalDigits).toBeUndefined();
    expect(entry.inputs.singleDouble).toBeUndefined();
    expect(entry.inputs.previousNeighbourHitCount).toBeUndefined();
    await click(container.querySelector("button[aria-controls^='prediction-journal-entry-']")!);
    expect(container.querySelector("[data-testid='prediction-journal-collapsed-picked-numbers']")!.textContent).toContain("no main/supp roles");
    await click(button("Edit prediction"));
    expect(container.textContent).toContain("Saving as one shortlist");
    await input(container.querySelector<HTMLTextAreaElement>("textarea[aria-label='Numbers']")!, `${raw},44`);
    await click(button("Update prediction"));
    expect(saved()[0].inputs.numbers).toHaveLength(19);
    expect(saved()[0].inputMode).toBe("shortlist");
    const target: Draw = { date: "2026-06-26", main: [3, 37, 35, 29, 10, 22], supp: [1, 14] };
    await act(async () => root.render(React.createElement(PredictionJournalPanel, { history: [source, target], now, newPredictionDraft: { id: 2 } })));
    expect(container.querySelector("[data-testid='prediction-entry-target-prize-pill']")).toBeNull();
    expect(container.querySelector("button[aria-label^='Open journal entry for replay prize']")).toBeNull();
    expect(container.textContent).toContain("Shortlist coverage");
  });

  it("accepts a 45-number shortlist but still rejects malformed values and restores draw limits when switching back", async () => {
    await act(async () => root.render(React.createElement(PredictionJournalPanel, { history: [source], now, newPredictionDraft: { id: 2 } })));
    const numbers = container.querySelector<HTMLTextAreaElement>("textarea[aria-label='Numbers']")!;
    await input(numbers, "1,2,3,4,5,6\n7,8,9,10,11,12");
    await click(button("Keep as one shortlist"));
    await input(numbers, "1,2,-3,46,4.5");
    await click(button("Save prediction"));
    expect(saved()).toEqual([]);
    expect(container.textContent).toContain("Numbers must be whole values from 1 to 45");
    await input(numbers, Array.from({length: 45}, (_, index) => index + 1).join(","));
    await click(button("Use draw hypothesis"));
    await click(button("Save prediction"));
    expect(container.textContent).toContain("Numbers can include at most 8 unique numbers");
    expect(saved()).toEqual([]);
    await click(button("Keep as one shortlist"));
    await click(button("Save prediction"));
    expect(saved()[0].inputs.numbers).toHaveLength(45);
  });
});
