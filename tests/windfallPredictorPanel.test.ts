import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { WindfallPredictorPanel, WindfallPredictorRecord } from "../src/components/WindfallPredictorPanel";
import { PredictionJournalPanel } from "../src/components/PredictionJournalPanel";
import { parseCSVorJSON } from "../src/parseCSVorJSON";
import { portfolioIsoDate, preparePortfolioHistory } from "../src/lib/evidencePortfolio";
import { buildWindfallPredictor, type BuildWindfallPredictorOptions, type WindfallPredictorSnapshot } from "../src/lib/windfallPredictor";
import { createWindfallPredictorEntry } from "../src/lib/windfallPredictorJournal";
import { loadPredictionJournalEntries, savePredictionJournalEntries } from "../src/lib/predictionJournal";
import type { Draw } from "../src/types";
import { previewPredictorComposition, type PredictorCompositionInput } from "../src/lib/predictorComposition";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const recorded = preparePortfolioHistory(parseCSVorJSON(readFileSync("src/windfall_history_lottolyzer.csv", "utf8")) as Draw[]).draws;
const target = "2026-10-19", history = recorded.filter(draw => portfolioIsoDate(draw.date) < target);
const snapshot = buildWindfallPredictor({history,targetDate:target,seed:1,now:"2026-10-16T01:00:00Z"});
let root: Root, container: HTMLDivElement;
const button = (text: string) => [...container.querySelectorAll<HTMLButtonElement>("button")].find(control => control.textContent === text)!;
const click = async (element: HTMLElement) => { expect(element).toBeTruthy(); await act(async () => element.click()); };
beforeEach(() => { localStorage.clear(); container=document.createElement("div"); document.body.append(container); root=createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); localStorage.clear(); vi.unstubAllGlobals(); });

class RealModelWorker {
  onmessage: ((event: {data: {snapshot?: WindfallPredictorSnapshot;plan?:ReturnType<typeof previewPredictorComposition>;error?:string}})=>void) | null = null;
  onerror: (()=>void) | null = null;
  postMessage(options: BuildWindfallPredictorOptions | {input:PredictorCompositionInput;forced:number[];excluded:number[]}) {
    try { this.onmessage?.({data: "input" in options ? {plan:previewPredictorComposition(options.input,options.forced,options.excluded)} : {snapshot:buildWindfallPredictor(options)}}); }
    catch (error) { this.onmessage?.({data:{error:(error as Error).message}}); }
  }
  terminate() {}
}

describe("Windfall Predictor interface", () => {
  it("discloses entertainment, scope, actual constraints and neutral gates without fabricated rows", () => {
    const html = renderToStaticMarkup(React.createElement(WindfallPredictorPanel,{history:[],targetDate:target,forced:[],excluded:[],onSave:vi.fn(),onViewJournal:vi.fn()}));
    expect(html).toContain("for entertainment only"); expect(html).toContain("not a reliable forecast");
    expect(html).toContain("not applied"); expect(html).toContain("No Predictor entries saved yet");
    expect(html).not.toContain("Balanced evidence</th>"); expect(html).not.toContain("Div1");
    expect(html).toContain("Learning:");
  });
  it("builds the real model in a worker, saves the source-labelled batch once, and invalidates stale previews", async () => {
    vi.stubGlobal("Worker",RealModelWorker);
    const onSave = vi.fn((value:WindfallPredictorSnapshot,reviewed:boolean) => savePredictionJournalEntries([createWindfallPredictorEntry(value,reviewed)]));
    const props = {history,targetDate:target,forced:[],excluded:[],onSave,onViewJournal:vi.fn()};
    await act(async () => root.render(React.createElement(WindfallPredictorPanel,props)));
    await click(button("Create four games"));
    expect(container.querySelector('[aria-label^="Windfall Predictor receipt"]')).not.toBeNull();
    expect(container.textContent).toContain("four unplayed controls frozen");
    await click(button("Save to journal"));
    expect(loadPredictionJournalEntries()[0].windfallPredictor?.games).toHaveLength(4);
    expect(button("Saved to journal").disabled).toBe(true);
    expect(onSave).toHaveBeenCalledTimes(1);
    await click(button("Create four games"));
    await act(async () => root.render(React.createElement(WindfallPredictorPanel,{...props,forced:[45]})));
    expect(button("Save to journal").disabled).toBe(true);
    expect(container.textContent).toContain("forced/excluded numbers changed");
  });
  it("shows missing-result context and does not build across a gap", async () => {
    await act(async () => root.render(React.createElement(WindfallPredictorPanel,{history,targetDate:"2026-10-21",forced:[],excluded:[],onSave:vi.fn(),onViewJournal:vi.fn()})));
    expect(button("Create four games").disabled).toBe(true);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("2026-10-19");
  });
  it("does not describe an already-recorded target as missing history", async () => {
    await act(async () => root.render(React.createElement(WindfallPredictorPanel,{history:recorded,targetDate:target,forced:[],excluded:[],onSave:vi.fn(),onViewJournal:vi.fn()})));
    expect(button("Create four games").disabled).toBe(true);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("already loaded");
    expect(container.textContent).not.toContain("History needs updating");
  });
  it("keeps the preview on save failure and never reports success", async () => {
    vi.stubGlobal("Worker",RealModelWorker);
    await act(async () => root.render(React.createElement(WindfallPredictorPanel,{history,targetDate:target,forced:[],excluded:[],onSave:()=>{throw new Error("Storage full");},onViewJournal:vi.fn()})));
    await click(button("Create four games")); await click(button("Save to journal"));
    expect(container.querySelector('[role="status"]')?.textContent).toBe("Storage full");
    expect(button("Save to journal").disabled).toBe(false);
    expect(container.querySelector('[aria-label^="Windfall Predictor receipt"]')).not.toBeNull();
  });
  it("lists the composition constraints before the checkbox is ticked, so none has to be remembered", async () => {
    const compositionInput: PredictorCompositionInput = { history, ratios: ["4:4"], linked: false,
      shapes: { enabled: true, allocationBasis: "equal", selectedShapes: ["2+2+1+1+1+1"], shapeOptions: [] },
      runs: { enabled: true, mode: "requireAll", selectedRuns: ["1-2"], runOptions: [] } };
    await act(async () => root.render(React.createElement(WindfallPredictorPanel,
      { history, targetDate: target, forced: [], excluded: [], compositionInput, onSave: vi.fn(), onViewJournal: vi.fn() })));

    const optIn = container.querySelector<HTMLInputElement>('fieldset input[type="checkbox"]')!;
    expect(optIn.checked).toBe(false);
    const list = container.querySelector<HTMLElement>('[aria-label="Composition constraints currently selected"]')!;
    // The whole point: readable while the plan does not exist, because the plan is only built
    // once the checkbox is on.
    expect(list).toBeTruthy();
    expect(container.textContent).toContain("Off · four games without composition quotas");
    expect(list.textContent).toContain("would apply 3 of 3 constraint families");
    expect(list.textContent).toContain("Allowed ratios: 4:4.");
    expect(list.textContent).toContain("Allowed shapes: 2+2+1+1+1+1.");
    expect(list.textContent).toContain("Every game must contain all of: 1-2.");
    // And it says what it is not, since the Predictor ignores every other generator control.
    expect(list.textContent).toContain("Other generator controls are not used by the Predictor");
  });

  it("says plainly when nothing is selected, instead of showing an empty list", async () => {
    const compositionInput: PredictorCompositionInput = { history, ratios: [], linked: false,
      shapes: { enabled: false, selectedShapes: [], shapeOptions: [] },
      runs: { enabled: false, mode: "allocation", selectedRuns: [], runOptions: [] } };
    await act(async () => root.render(React.createElement(WindfallPredictorPanel,
      { history, targetDate: target, forced: [], excluded: [], compositionInput, onSave: vi.fn(), onViewJournal: vi.fn() })));

    const list = container.querySelector<HTMLElement>('[aria-label="Composition constraints currently selected"]')!;
    expect(list.textContent).toContain("No composition constraint is currently selected, so this checkbox would restrict nothing.");
    expect(list.textContent).toContain("any odd/even ratio is allowed");
  });

  it("keeps four by default, requires explicit count adoption and resets adoption after shared settings change", async () => {
    vi.stubGlobal("Worker",RealModelWorker);
    const compositionInput: PredictorCompositionInput = {history,ratios:[],linked:false,
      shapes:{enabled:true,allocationBasis:"equal",selectedShapes:["2+2+1+1+1+1","3+1+1+1+1+1","2+2+2+1+1","3+2+1+1+1","2+1+1+1+1+1+1"],shapeOptions:[]},
      runs:{enabled:false,mode:"allocation",selectedRuns:[],runOptions:[]}};
    const onSave = vi.fn();
    const props = {history,targetDate:target,forced:[],excluded:[],compositionInput,onSave,onViewJournal:vi.fn()};
    await act(async()=>root.render(React.createElement(WindfallPredictorPanel,props)));
    const optIn = container.querySelector<HTMLInputElement>('fieldset input[type="checkbox"]')!;
    expect(optIn.checked).toBe(false); expect(button("Create four games").disabled).toBe(false);
    await click(optIn);
    expect(button("Create four games").disabled).toBe(false);
    expect(container.textContent).toContain("Zero-game allocations with four");
    const suggested = [...container.querySelectorAll<HTMLLabelElement>("label")].find(label=>label.textContent?.includes("5 games (composition coverage)"))!;
    await click(suggested.querySelector("input")!);
    expect(button("Create 5 games").disabled).toBe(false);
    await click(button("Create 5 games"));
    expect(container.querySelectorAll('section[aria-label^="Windfall Predictor receipt"] > div table tbody tr')).toHaveLength(5);
    await click(button("Save to journal"));
    expect(onSave.mock.calls[0][0].games).toHaveLength(5); expect(onSave.mock.calls[0][0].controls).toHaveLength(5);
    expect(onSave.mock.calls[0][0].composition.countChoice).toBe("suggested");
    expect(container.textContent).toContain("Created: 5 games");
    expect(container.textContent).toContain("Composition coverage count: 5");
    expect(container.textContent).toContain("Coverage count selected");
    await act(async()=>root.render(React.createElement(WindfallPredictorPanel,{...props,forced:[45]})));
    expect(button("Create four games")).toBeTruthy();
    expect(button("Save to journal").disabled).toBe(true);
    await click(container.querySelector<HTMLInputElement>('fieldset input[type="checkbox"]')!);
    expect(button("Create four games").disabled).toBe(false);
  },20000);
  it("keeps the seed in closed Advanced and exposes accessible help with default and changed-seed examples", async () => {
    await act(async () => root.render(React.createElement(WindfallPredictorPanel, {
      history, targetDate: target, forced: [], excluded: [], onSave: vi.fn(), onViewJournal: vi.fn(),
    })));
    const advanced = container.querySelector<HTMLDetailsElement>('#panel-windfall-predictor-advanced')!;
    const seed = advanced.querySelector<HTMLInputElement>('#windfall-predictor-seed')!;
    const count = container.querySelector('[aria-label="Predictor game count"]')!;
    expect(advanced.open).toBe(false);
    expect(seed.value).toBe("1");
    expect(count.closest('.windfall-predictor__actions')).toBe(button("Create four games").parentElement);
    expect(count.querySelector('input[type="number"]')).toBeNull();
    await click(advanced.querySelector('summary')!);
    const help = advanced.querySelector<HTMLButtonElement>('[aria-label="What does the Candidate seed do?"]')!;
    await click(help);
    expect(help.getAttribute('aria-expanded')).toBe("true");
    const explanation = document.getElementById(help.getAttribute('aria-controls')!)!;
    expect(explanation.textContent).toContain("Default 1:");
    expect(explanation.textContent).toContain("Change 1 to 8:");
    expect(explanation.textContent).toContain("does not request eight games or force number 8");
    expect(explanation.textContent).toContain("Return to 1:");
    expect(explanation.textContent).toContain("No seed is known to improve winning odds");
    await click(help);
    expect(help.getAttribute('aria-expanded')).toBe("false");
  });
  it("uses seed 8 as a sampling change, keeps four games and reproduces the original rows after returning to seed 1", async () => {
    vi.stubGlobal("Worker", RealModelWorker);
    const onSave = vi.fn();
    await act(async () => root.render(React.createElement(WindfallPredictorPanel, {
      history, targetDate: target, forced: [], excluded: [], onSave, onViewJournal: vi.fn(),
    })));
    await click(button("Create four games"));
    await click(button("Save to journal"));
    const original = onSave.mock.calls[0][0] as WindfallPredictorSnapshot;
    const seed = container.querySelector<HTMLInputElement>('#windfall-predictor-seed')!;
    const setSeed = async (value: string) => act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(seed, value);
      seed.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await setSeed("8");
    expect(button("Save to journal").disabled).toBe(true);
    expect(button("Create four games").disabled).toBe(false);
    await click(button("Create four games"));
    await click(button("Save to journal"));
    const changed = onSave.mock.calls[1][0] as WindfallPredictorSnapshot;
    expect(changed.seed).toBe(8);
    expect(changed.games).toHaveLength(4);
    expect(changed.controls).toHaveLength(4);
    expect(changed.games).not.toEqual(original.games);
    expect(changed.audits).toEqual(original.audits);
    expect(changed.constraints).toEqual(original.constraints);
    await setSeed("1");
    await click(button("Create four games"));
    await click(button("Save to journal"));
    expect(onSave.mock.calls[2][0].games).toEqual(original.games);
    expect(onSave.mock.calls[2][0].controls).toEqual(original.controls);
  });
  it("offers eight games explicitly and distinguishes a four-game receipt from its eight-game coverage count", async () => {
    vi.stubGlobal("Worker", RealModelWorker);
    const compositionInput: PredictorCompositionInput = { history, ratios: [], linked: false,
      shapes: { enabled: true, allocationBasis: "equal", selectedShapes: [
        "2+2+1+1+1+1", "3+1+1+1+1+1", "2+2+2+1+1", "3+2+1+1+1", "2+1+1+1+1+1+1", "3+3+1+1", "4+1+1+1+1", "4+2+1+1",
      ], shapeOptions: [] },
      runs: { enabled: false, mode: "allocation", selectedRuns: [], runOptions: [] } };
    const onSave = vi.fn();
    await act(async () => root.render(React.createElement(WindfallPredictorPanel, {
      history, targetDate: target, forced: [], excluded: [], compositionInput, onSave, onViewJournal: vi.fn(),
    })));
    await click(container.querySelector('fieldset input[type="checkbox"]')!);
    await click(button("Create four games"));
    expect(container.textContent).toContain("Created: 4 games");
    expect(container.textContent).toContain("Composition coverage count: 8");
    expect(container.textContent).toContain("Larger count not selected");
    const count = container.querySelector('[aria-label="Predictor game count"]')!;
    await click([...count.querySelectorAll('label')].find(label => label.textContent === "8 games (composition coverage)")!.querySelector('input')!);
    expect(button("Create 8 games").disabled).toBe(false);
    expect(button("Save to journal").disabled).toBe(true);
    await click(button("Create 8 games"));
    await click(button("Save to journal"));
    expect(onSave.mock.calls[0][0].games).toHaveLength(8);
    expect(onSave.mock.calls[0][0].controls).toHaveLength(8);
    expect(container.textContent).toContain("Created: 8 games");
    expect(container.textContent).toContain("Coverage count selected");
  }, 20000);
  it("mounts stored receipt tables only when that receipt is opened", async () => {
    savePredictionJournalEntries([createWindfallPredictorEntry(snapshot,false,"2026-10-16T02:00:00Z")]);
    await act(async () => root.render(React.createElement(WindfallPredictorPanel,{history,targetDate:target,forced:[],excluded:[],onSave:vi.fn(),onViewJournal:vi.fn()})));
    expect(container.querySelector('[aria-label^="Windfall Predictor receipt"]')).toBeNull();
    const saved = [...container.querySelectorAll("details")].find(detail => detail.firstElementChild?.textContent?.startsWith("Saved Predictor games"))!;
    await act(async () => { saved.open = true; saved.dispatchEvent(new Event("toggle")); });
    const receipt = saved.querySelector("details")!;
    expect(receipt).not.toBeNull();
    expect(container.querySelector('[aria-label^="Windfall Predictor receipt"]')).toBeNull();
    await act(async () => { receipt.open = true; receipt.dispatchEvent(new Event("toggle")); });
    expect(container.querySelector('[aria-label^="Windfall Predictor receipt"]')).not.toBeNull();
    await act(async () => { receipt.open = false; receipt.dispatchEvent(new Event("toggle")); });
    expect(container.querySelector('[aria-label^="Windfall Predictor receipt"]')).toBeNull();
  });
  it("shows separate prize and overlap flags and simulates an isolated copy of the frozen row", async () => {
    const source = JSON.stringify(snapshot);
    const fixture: Draw = {date:target,main:snapshot.games[0].main,supp:snapshot.games[0].supp};
    const simulate = vi.fn(game => { game.main.reverse(); game.supp.push(99); });
    await act(async () => root.render(React.createElement(WindfallPredictorRecord,{snapshot,history:[...history,fixture],onSimulate:simulate})));
    expect(container.textContent).toContain("Hit · 8/8"); expect(container.textContent).toContain("Div1");
    expect(container.textContent).toContain("not part of a six-number ticket");
    await click(container.querySelector<HTMLButtonElement>('[aria-label="Simulate predictor game 1 in DGA"]')!);
    expect(simulate).toHaveBeenCalledTimes(1); expect(JSON.stringify(snapshot)).toBe(source);
  });
  it("discloses neutral weights, same-day eligibility and the preserved legacy timing warning", async () => {
    const legacy = {...snapshot,version:"WP-2" as const,frozenAt:"2026-10-19T07:23:00Z",formalTimingEligible:false,
      warnings:["Created on/after the target Melbourne calendar date. Descriptive scoring only; excluded from formal prospective review."]};
    const savedTiming = {createdAt:"2026-10-19T07:31:00Z",reviewedAt:"2026-10-19T07:31:00Z",reviewStatus:"reviewedByUser"};
    await act(async () => root.render(React.createElement(WindfallPredictorRecord,{snapshot:legacy,history:recorded,savedTiming})));
    expect(container.querySelector('[aria-label="Applied influence summary"]')?.textContent).toContain("Neutral");
    expect(container.textContent).toContain("Timing eligible");
    expect(container.textContent).toMatch(/8:30\s*pm/i);
    expect(container.textContent).toContain("Original receipt note (legacy policy)");
    expect(container.textContent).toContain("not independently attested proof");
    expect(container.querySelector(`a[href*="900000403663"]`)).not.toBeNull();
  });
  it("shows small-batch omissions and the new joint-pairing policy on the receipt", () => {
    const input: PredictorCompositionInput = {history,ratios:[],linked:false,
      shapes:{enabled:true,allocationBasis:"equal",selectedShapes:["2+2+1+1+1+1","3+1+1+1+1+1","2+2+2+1+1","3+2+1+1+1","2+1+1+1+1+1+1"],shapeOptions:[]},
      runs:{enabled:false,mode:"allocation",selectedRuns:[],runOptions:[]}};
    const receipt = buildWindfallPredictor({history,targetDate:target,now:"2026-10-19T07:23:00Z",seed:1,composition:{input,gameCount:4,countChoice:"four"}});
    const html = renderToStaticMarkup(React.createElement(WindfallPredictorRecord,{snapshot:receipt,history}));
    expect(html).toContain("Small-batch coverage"); expect(html).toContain("1 selected category receives");
    expect(html).toContain("seeded joint tie-breaking"); expect(html).toContain("not uniform sampling");
  });
  it("displays the journal source badge and prize, and offers review-only changes for frozen games", async () => {
    const entry = createWindfallPredictorEntry(snapshot,false,"2026-10-16T02:00:00Z");
    await act(async () => root.render(React.createElement(PredictionJournalPanel,{history,initialEntries:[entry],now:()=>"2026-10-17T00:00:00Z"})));
    expect(container.querySelector('[data-testid="prediction-predictor-badge"]')?.textContent).toContain("Created by Predictor");
    await click(container.querySelector<HTMLButtonElement>('article > button[aria-expanded]')!);
    expect(container.querySelector('[data-testid="prediction-structured-provenance"]')).toBeNull();
    expect(container.querySelector('[aria-label^="Windfall Predictor receipt"]')).not.toBeNull();
    expect(button("Mark reviewed")).toBeTruthy(); expect(button("Edit prediction")).toBeUndefined();
    await click(button("Mark reviewed"));
    expect(loadPredictionJournalEntries()[0].windfallPredictor).toEqual(snapshot);
    expect(loadPredictionJournalEntries()[0].reviewStatus).toBe("reviewedByUser");
    const fixture: Draw = {date:target,main:snapshot.games[0].main,supp:snapshot.games[0].supp};
    await act(async () => root.render(React.createElement(PredictionJournalPanel,{history:[...history,fixture],initialEntries:[entry]})));
    expect(container.querySelector('[data-testid="prediction-entry-target-prize-pill"]')?.textContent).toContain("Div1");
    const summary = container.querySelector('article > button[aria-expanded]')!;
    expect(summary.textContent).toContain("Game 1 of 4 (most matches)");
    expect(summary.textContent).toContain("Target matches 8/8");
    expect(summary.querySelectorAll('[data-target-hit="true"]')).toHaveLength(8);
    const gameRow = container.querySelector('[aria-label^="Windfall Predictor receipt"] table tbody tr')!;
    expect(gameRow.querySelectorAll('[data-target-hit="true"]')).toHaveLength(8);
  });
});
