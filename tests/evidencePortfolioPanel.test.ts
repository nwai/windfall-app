import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import EvidencePortfolioPanel, { EvidencePortfolioRecord, type EvidencePortfolioSimulationSource } from "../src/components/EvidencePortfolioPanel";
import { getPanelOwnership } from "../src/lib/evidenceFamilyRegistry";
import type { AppPresetSnapshot } from "../src/lib/presets";
import { buildEvidencePortfolio, portfolioIsoDate, preparePortfolioHistory } from "../src/lib/evidencePortfolio";
import { parseCSVorJSON } from "../src/parseCSVorJSON";
import type { Draw } from "../src/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("Evidence Portfolio surface", () => {
  it("explains experimental roles, actual constraints, and progressive audit before running", () => {
    const html = renderToStaticMarkup(React.createElement(EvidencePortfolioPanel, { history: [], activeHistory: [], targetDate: "2026-10-07", windowLabel: "All history", forcedNumbers: [], excludedNumbers: [], getSetupSnapshot: () => ({} as AppPresetSnapshot), onSave: () => {}, onViewJournal: () => {} }));
    expect(html).toContain("Experimental");
    expect(html).toContain("only main-generator constraints applied here");
    expect(html).toContain("Build four candidates");
    expect(html).toContain("Progressive family audit");
    expect(html).toContain("No evidence portfolios saved yet");
  });
  it("has one registered home in Validation", () => {
    const app = readFileSync(resolve(process.cwd(), "src/App.tsx"), "utf8");
    expect(app.indexOf('panelId="evidence-portfolio"')).toBeGreaterThan(app.indexOf('id="workflow-validation"'));
    expect(app.indexOf('panelId="evidence-portfolio"')).toBeLessThan(app.indexOf('id="workflow-generation"'));
    expect(getPanelOwnership("evidence-portfolio")).toMatchObject({ role: "aggregator", primaryFamily: "evidence-aggregation" });
  });

  it("simulates every portfolio and shadow row with unchanged roles and an isolated copy", async () => {
    const recorded = preparePortfolioHistory(parseCSVorJSON(readFileSync(resolve(process.cwd(), "src/windfall_history_lottolyzer.csv"), "utf8")) as Draw[]).draws;
    const history = recorded.slice(0, 80);
    const snapshot = buildEvidencePortfolio({ history, activeHistory: history.slice(-26), targetDate: portfolioIsoDate(recorded[80].date),
      seed: 17, now: `${portfolioIsoDate(history[history.length - 1].date)}T01:00:00Z`, windowLabel: "Recorded 26-draw window", settingsSnapshot: {} as AppPresetSnapshot });
    const frozen = JSON.stringify(snapshot);
    const simulations: Array<{ main: number[]; supp: number[]; source: EvidencePortfolioSimulationSource }> = [];
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      await act(async () => root.render(React.createElement(EvidencePortfolioRecord, { snapshot, history, onSimulate: (candidate, source) => {
        simulations.push({ main: candidate.main.slice(), supp: candidate.supp.slice(), source });
        candidate.main.reverse();
        candidate.supp.push(0);
        candidate.contributions["frequency-state"] = 0;
      } })));
      const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>(".ep-simulate"));
      // Four played rows, four shadow controls, four unplayed challenger rows.
      expect(buttons).toHaveLength(12);
      expect(container.textContent).toContain("Recorded 26-draw window");
      expect(container.textContent).toContain("Ticket M / S hits");
      expect(container.textContent).toContain("Cross-group Support");
      expect(container.textContent).toContain("Unplayed experimental challenger");
      expect(container.textContent).toContain("coverage fallback");
      for (const button of buttons) await act(async () => button.click());
      expect(simulations).toEqual([...snapshot.candidates.map(row => ({ main: row.main, supp: row.supp, source: "portfolio" })),
        ...snapshot.shadowBaseline.map(row => ({ main: row.main, supp: row.supp, source: "shadow-baseline" })),
        ...snapshot.challenger!.candidates.map(row => ({ main: row.main, supp: row.supp, source: "challenger" }))]);
      // Each table must have its own key space, or rows at the same index would collide
      // and more than one button could read as pressed at once.
      const labels = buttons.map(button => button.getAttribute("aria-label") ?? "");
      expect(labels.filter(label => /unplayed challenger/i.test(label))).toHaveLength(4);
      expect(labels.filter(label => /control \d/i.test(label))).toHaveLength(4);
      expect(new Set(labels).size).toBe(12);
      expect(JSON.stringify(snapshot)).toBe(frozen);
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });

  it("does not invent an experimental challenger when viewing a legacy journal entry", () => {
    const recorded = preparePortfolioHistory(parseCSVorJSON(readFileSync(resolve(process.cwd(), "src/windfall_history_lottolyzer.csv"), "utf8")) as Draw[]).draws;
    const history = recorded.slice(0, 80);
    const { challenger: _challenger, ...snapshot } = buildEvidencePortfolio({ history, activeHistory: history.slice(-26), targetDate: portfolioIsoDate(recorded[80].date),
      seed: 17, now: `${portfolioIsoDate(history[history.length - 1].date)}T01:00:00Z`, windowLabel: "Recorded 26-draw window", settingsSnapshot: {} as AppPresetSnapshot });
    const html = renderToStaticMarkup(React.createElement(EvidencePortfolioRecord, { snapshot, history: recorded }));
    expect(html).toContain("Legacy record: no EP-R1 challenger was frozen");
    expect(html).not.toContain("Unplayed experimental challenger");
    const targetDraw = recorded[80];
    const container = document.createElement("div");
    container.innerHTML = renderToStaticMarkup(React.createElement(EvidencePortfolioRecord, { snapshot, history: recorded, highlightTargetDraw: targetDraw }));
    const rows = container.querySelectorAll("table")[0].querySelectorAll("tbody tr");
    snapshot.candidates.forEach((game, index) => {
      const hits = [...game.main, ...game.supp].filter(number => [...targetDraw.main, ...targetDraw.supp].includes(number));
      expect(rows[index].querySelectorAll('[data-target-hit="true"]')).toHaveLength(hits.length);
      expect(rows[index].querySelectorAll('[data-picked-role="main"]')).toHaveLength(6);
      expect(rows[index].querySelectorAll('[data-picked-role="supp"]')).toHaveLength(2);
    });
  }, 30_000);

  it("marks only the active simulation row across records and resets when DGA replaces it", async () => {
    const recorded = preparePortfolioHistory(parseCSVorJSON(readFileSync(resolve(process.cwd(), "src/windfall_history_lottolyzer.csv"), "utf8")) as Draw[]).draws;
    const history = recorded.slice(0, 80);
    const built = buildEvidencePortfolio({ history, activeHistory: history.slice(-26), targetDate: portfolioIsoDate(recorded[80].date),
      seed: 17, now: `${portfolioIsoDate(history[history.length - 1].date)}T01:00:00Z`, windowLabel: "Recorded 26-draw window", settingsSnapshot: {} as AppPresetSnapshot });
    // Identical numbers must not highlight another row, source, or frozen portfolio.
    const snapshot = { ...built, candidates: [built.candidates[0], { ...built.candidates[0], role: built.candidates[1].role }], shadowBaseline: [built.candidates[0]] };
    const otherSnapshot = { ...snapshot, id: `${snapshot.id}-other` };
    const frozen = JSON.stringify(snapshot);
    let activeSimulationKey: string | undefined;
    const container = document.createElement("div");
    const root = createRoot(container);
    const render = async () => act(async () => root.render(React.createElement(React.Fragment, null,
      ...[snapshot, otherSnapshot].map(record => React.createElement(EvidencePortfolioRecord, {
        key: record.id, snapshot: record, history, activeSimulationKey,
        onSimulate: (_candidate, _source, key) => { activeSimulationKey = key; },
      })),
    )));
    const buttons = () => Array.from(container.querySelectorAll<HTMLButtonElement>(".ep-simulate"));
    const activeButtons = () => buttons().filter(button => button.getAttribute("aria-pressed") === "true");
    try {
      await render();
      expect(activeButtons()).toHaveLength(0);
      await act(async () => buttons()[0].click());
      await render();
      expect(activeButtons()).toEqual([buttons()[0]]);
      expect(buttons()[0].textContent).toBe("Simulated in DGA");
      expect(buttons()[0].classList.contains("windfall-hig-button--primary")).toBe(true);
      expect(buttons()[0].disabled).toBe(false);
      expect(activeSimulationKey).toBe(`${snapshot.id}:portfolio:0`);

      // Returning to the record does not discard the marker.
      await act(async () => root.render(null));
      await render();
      expect(activeButtons()).toEqual([buttons()[0]]);
      await act(async () => buttons()[2].click());
      await render();
      expect(activeButtons()).toEqual([buttons()[2]]);
      expect(buttons()[0].textContent).toBe("Simulate in DGA");
      expect(activeSimulationKey).toBe(`${snapshot.id}:shadow-baseline:0`);

      activeSimulationKey = undefined;
      await render();
      expect(activeButtons()).toHaveLength(0);
      expect(buttons().every(button => button.textContent === "Simulate in DGA")).toBe(true);
      expect(JSON.stringify(snapshot)).toBe(frozen);
    } finally {
      await act(async () => root.unmount());
    }
  });

  it("wires DGA simulation into the live panel and journal without recalculating supplementary roles", () => {
    const app = readFileSync(resolve(process.cwd(), "src/App.tsx"), "utf8");
    const handler = app.slice(app.indexOf("const handleSimulateEvidencePortfolioCandidate ="), app.indexOf("function recordPredictionCaptureOutput"));
    expect(handler).toContain("main: candidate.main.slice(), supp: candidate.supp.slice()");
    expect(handler).toContain("isSimulated: true");
    expect(handler).toContain("unavailable.length === 0");
    expect(handler).toContain("syncUserSelectionForExternalSimulation(numbers)");
    expect(handler).toContain("scrollToDGA()");
    expect(handler).toContain("setDgaSectionOpen(true)");
    expect(handler).toContain("evidencePortfolioSimulationKey: simulationKey");
    expect(handler).not.toContain("buildDgaSuppSuggestion");
    expect(app).toContain("onSimulate={handleSimulateEvidencePortfolioCandidate}");
    expect(app).toContain("onSimulateEvidencePortfolioCandidate={handleSimulateEvidencePortfolioCandidate}");
    expect(app).toContain("activeSimulationKey={simulatedDraw?.evidencePortfolioSimulationKey}");
    expect(app).toContain("activeEvidencePortfolioSimulationKey={simulatedDraw?.evidencePortfolioSimulationKey}");
    const stripHandler = app.slice(app.indexOf("const handleDgaStripChange ="), app.indexOf("// Manual simulation is a prize-worthiness scratchpad"));
    expect(stripHandler).toContain("setSimulatedDraw(buildDgaStripSimulationDraw(simulationNumbers))");
    expect(stripHandler).toContain("setSimulatedDraw(null)");
    expect(stripHandler).not.toContain("evidencePortfolioSimulationKey");
    const journal = readFileSync(resolve(process.cwd(), "src/components/PredictionJournalPanel.tsx"), "utf8");
    expect(journal).toContain("activeSimulationKey={activeEvidencePortfolioSimulationKey}");
  });
});
