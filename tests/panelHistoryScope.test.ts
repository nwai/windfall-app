import React, { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PanelHistoryScope } from "../src/components/shared/PanelHistoryScope";
import { NumberFrequencyPanel } from "../src/components/candidates/NumberFrequencyPanel";
import { PatternStatsPanel } from "../src/components/candidates/PatternStatsPanel";
import { OddEvenRatioCadencePanel } from "../src/components/OddEvenRatioCadencePanel";
import { WindowStatsPanel } from "../src/components/WindowStatsPanel";
import { MultiStateChurnPanel } from "../src/components/MultiStateChurnPanel";
import { SurvivalFrailtyPanel } from "../src/components/SurvivalFrailtyPanel";
import { PANEL_HELP } from "../src/lib/panelHelp";
import { jsxOpeningTagText } from "./helpers/jsxSource";
import type { Draw } from "../src/types";

const all: Draw[] = [
  { date: "5/24/24", main: [1, 2, 3, 4, 5, 6], supp: [7, 8] },
  { date: "5/27/24", main: [1, 9, 10, 11, 12, 13], supp: [14, 15] },
  { date: "6/3/24", main: [2, 16, 17, 18, 19, 20], supp: [21, 22] },
  { date: "6/5/24", main: [3, 23, 24, 25, 26, 27], supp: [28, 29] },
];
type Props = React.ComponentProps<typeof PanelHistoryScope>;
const probe: Props["children"] = ({ draws, sourceLabel }) => React.createElement("output", null, `${sourceLabel}: ${draws.map(draw => draw.date).join(", ")}`);

describe("panel-local history comparison", () => {
  let container: HTMLDivElement, root: Root, previousActEnvironment: unknown;
  const render = async (overrides: Partial<Props> = {}) => {
    await act(async () => root.render(React.createElement(PanelHistoryScope, {
      history: all.slice(2), allHistory: all, panelLabel: "Example", children: probe, ...overrides,
    })));
  };
  const source = async (which: "window" | "all", within: ParentNode = container) => {
    const radios = within.querySelectorAll<HTMLInputElement>(".panel-history-scope__bar input[type=radio]");
    await act(async () => radios[which === "all" ? 1 : 0].click());
  };
  beforeEach(() => {
    previousActEnvironment = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  });
  afterEach(async () => {
    await act(async () => root.unmount()); container.remove();
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = previousActEnvironment;
  });

  it("starts at WFMQYH, reports dates and includes the partial opening month in All history", async () => {
    await render();
    expect(container.querySelector<HTMLInputElement>('input[type=radio]')?.checked).toBe(true);
    expect(container.textContent).toContain("WFMQYH · 2 eligible real draws");
    expect(container.textContent).toContain("6/3/24 to 6/5/24");
    await source("all");
    expect(container.textContent).toContain("All history · 4 eligible real draws");
    expect(container.textContent).toContain("5/24/24 to 6/5/24");
    expect(container.querySelector("output")?.textContent).toContain("5/24/24");
    await source("window");
    expect(container.querySelector("output")?.textContent).not.toContain("5/24/24");
  });

  it("qualifies real scheduled 6+2 rows, deduplicates and never rehabilitates a full-history conflict", async () => {
    const conflict = { ...all[0], main: [9, 10, 11, 12, 13, 14], supp: [15, 16] };
    const dirty = [all[3], { ...all[2], isSimulated: true }, all[1], all[0], conflict,
      { ...all[2], date: "6/4/24" }, { ...all[2], main: [1] }, all[3]];
    const before = JSON.stringify(dirty);
    await render({ history: [all[0], all[3]], allHistory: dirty });
    expect(container.textContent).toContain("WFMQYH · 1 eligible real draw");
    expect(container.querySelector("output")?.textContent).not.toContain("5/24/24");
    await source("all");
    expect(container.textContent).toContain("All history · 2 eligible real draws");
    expect(container.textContent).toContain("6 input rows omitted");
    expect(container.querySelector("output")?.textContent).toBe("All history: 5/27/24, 6/5/24");
    expect(JSON.stringify(dirty)).toBe(before);
  });

  it("does not substitute evidence for an empty source", async () => {
    await render({ history: [] });
    expect(container.textContent).toContain("No eligible real draws in this source. No other history was substituted.");
    expect(container.querySelector("output")?.parentElement?.hidden).toBe(true);
    await source("all");
    expect(container.querySelector("output")?.parentElement?.hidden).toBe(false);
    await render({ history: all, allHistory: [] });
    expect(container.textContent).toContain("All history · 0 eligible real draws");
    expect(container.querySelector("output")?.parentElement?.hidden).toBe(true);
  });

  it("retains local child choices across source switches, including an empty source", async () => {
    function Child() {
      const [checked, setChecked] = useState(false);
      return React.createElement("input", { type: "checkbox", checked, onChange: event => setChecked(event.target.checked) });
    }
    const children = () => React.createElement(Child);
    await render({ children });
    await act(async () => container.querySelector<HTMLInputElement>('input[type=checkbox]')!.click());
    await source("all");
    await render({ children, allHistory: [] });
    await render({ children });
    await source("window");
    expect(container.querySelector<HTMLInputElement>('input[type=checkbox]')?.checked).toBe(true);
  });

  it("keeps different panels independent and refreshes All history without resetting the source", async () => {
    const props = { history: all.slice(2), allHistory: all, children: probe };
    await act(async () => root.render(React.createElement(React.Fragment, null,
      React.createElement(PanelHistoryScope, { ...props, panelLabel: "One" }),
      React.createElement(PanelHistoryScope, { ...props, panelLabel: "Two" }))));
    const groups = container.querySelectorAll(".panel-history-scope");
    const names = [...container.querySelectorAll<HTMLInputElement>('input[type=radio]')].map(input => input.name);
    expect(names[0]).not.toBe(names[2]);
    await source("all", groups[0]);
    expect(groups[0].textContent).toContain("All history · 4");
    expect(groups[1].textContent).toContain("WFMQYH · 2");
    await render(); await source("all");
    await render({ allHistory: [...all, { ...all[0], date: "6/7/24" }] });
    expect(container.textContent).toContain("All history · 5 eligible real draws");
    expect(container.textContent).toContain("5/24/24 to 6/7/24");
  });

  it("explains local-only scope, qualification and baseline differences accessibly", async () => {
    await render();
    const button = container.querySelector<HTMLButtonElement>('button[aria-label="About Example history source"]')!;
    await act(async () => button.click());
    const help = document.querySelector('[role="tooltip"]')?.textContent;
    expect(help).toContain("does not change global WFMQYH");
    expect(help).toContain("partial opening month");
    expect(help).toContain("not new independent evidence");
    expect(container.querySelector("fieldset")?.getAttribute("aria-describedby")).toBeTruthy();
  });

  it("recomputes frequency counts and selected-source gaps while preserving the full-history reference", async () => {
    await render({ children: ({ draws, allDraws, sourceLabel }) => React.createElement(NumberFrequencyPanel, { draws, allDraws, historyScopeLabel: sourceLabel }) });
    const numberOne = () => [...container.querySelectorAll("tbody tr")].find(row => row.firstElementChild?.textContent === "1")!;
    expect(numberOne().children[1].textContent).toBe("0");
    const reference = numberOne().children[3].textContent;
    expect(container.textContent).toContain("Gap (WFMQYH)");
    await source("all");
    expect(numberOne().children[1].textContent).toBe("2");
    expect(numberOne().children[3].textContent).toBe(reference);
    expect(numberOne().children[4].textContent).toBe(reference);
    expect(container.textContent).toContain("Gap (All history)");
  });

  it("updates composition and cadence denominators and source labels", async () => {
    await render({ children: ({ draws, sourceLabel }) => React.createElement(React.Fragment, null,
      React.createElement(PatternStatsPanel, { draws, historyScopeLabel: sourceLabel }),
      React.createElement(OddEvenRatioCadencePanel, { draws, historyScopeLabel: sourceLabel })) });
    expect(container.querySelector(".historical-composition")?.textContent).toContain("2 eligible real draws");
    await source("all");
    expect(container.querySelector(".historical-composition")?.textContent).toContain("4 eligible real draws");
    expect(container.textContent).toContain("All history evidence");
    expect(container.textContent).toContain("cadence across All history");
  });

  it("does not apply or clear sum/pattern settings when the source changes", async () => {
    const apply = vi.fn(), toggle = vi.fn(), enabled = vi.fn();
    await render({ children: ({ draws }) => React.createElement(WindowStatsPanel, {
      draws, sumMin: 100, sumMax: 150, sumFilterEnabled: true,
      patternsSelected: [{ low: 6, high: 0, odd: 3, even: 3, sum: 21, size: 6 }],
      onSumFilterChange: apply, onTogglePattern: toggle, onSumFilterEnabledChange: enabled,
    }) });
    const minInput = container.querySelector<HTMLInputElement>('input[type=number]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(minInput, "110");
      minInput.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await source("all"); await source("window");
    expect(container.querySelector<HTMLInputElement>('input[type=number]')?.value).toBe("110");
    expect(apply).not.toHaveBeenCalled(); expect(toggle).not.toHaveBeenCalled(); expect(enabled).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Applied sum filter: 100-150");
    await act(async () => [...container.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent === "Apply to generation")!.click());
    expect(apply).toHaveBeenCalledWith({ min: 110, max: 150, includeSupp: true });
  });

  it("uses the same local slice for both Advanced Survival diagnostics and retains exclusions", async () => {
    const excludedNumbers = [45];
    await render({ children: ({ draws }) => React.createElement(React.Fragment, null,
      React.createElement(MultiStateChurnPanel, { history: draws, excludedNumbers }),
      React.createElement(SurvivalFrailtyPanel, { history: draws, excludedNumbers })) });
    expect(container.textContent).toContain("Active slice shared by both tables: 2 real draws");
    expect(container.textContent).toContain("across 2 real draws");
    await source("all");
    expect(container.textContent).toContain("Active slice shared by both tables: 4 real draws");
    expect(container.textContent).toContain("across 4 real draws");
    expect(container.textContent).toContain("1 excluded");
    expect(excludedNumbers).toEqual([45]);
    expect(container.querySelector('select[aria-label="Select month to compare"]')?.textContent).toContain("2024-05");
  });

  it("wires exactly the five chosen areas without changing formal learners", () => {
    const app = readFileSync("src/App.tsx", "utf8");
    expect(app.match(/<PanelHistoryScope\s/g)).toHaveLength(5);
    for (const tag of ["OddEvenRatioCadencePanel", "PatternStatsPanel", "NumberFrequencyPanel", "WindowStatsPanel"]) {
      expect(jsxOpeningTagText(app, tag)).toContain("draws={draws}");
    }
    for (const tag of ["MultiStateChurnPanel", "SurvivalFrailtyPanel"]) {
      expect(jsxOpeningTagText(app, tag)).toContain("history={draws}");
      expect(jsxOpeningTagText(app, tag)).toContain("excludedNumbers={allExclusions}");
    }
    for (const panel of ["odd-even-ratio-cadence", "pattern-stats", "number-frequency", "window-stats", "survival-churn-diagnostic-models"]) {
      expect(PANEL_HELP[panel].scope).toContain("Switching changes only this panel");
    }
    expect(readFileSync("public/user-manual.html", "utf8")).toContain('id="local-history-comparisons"');
  });
});
