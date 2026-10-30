import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SelectionInsightsPredictionPanel } from "../src/components/SelectionInsightsPanel";
import { buildSelectionInsightPredictedCompanions, buildSelectionInsightsAnalytics } from "../src/lib/selectionInsights";
import type { Draw } from "../src/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const history: Draw[] = [
  { date: "2026-06-01", main: [1, 40, 41, 42, 43, 44], supp: [10, 45] },
  { date: "2026-06-03", main: [1, 40, 41, 42, 43, 44], supp: [11, 45] },
  { date: "2026-06-05", main: [1, 40, 41, 42, 43, 44], supp: [12, 45] },
];
const props = (selected: number[], active = history.slice(-2)) => ({
  windowAnalytics: buildSelectionInsightsAnalytics(active, selected),
  allHistoryAnalytics: buildSelectionInsightsAnalytics(history, selected),
});
const lotteryNumbers = (container: HTMLElement) => [...container.querySelectorAll('tbody th[scope="row"]')].map(cell => Number(cell.textContent));

describe("Predicted companion rank display", () => {
  it("shows rank 1 first with distinct rank, number, support and evidence headers", () => {
    const input = props([1]), before = JSON.stringify(input);
    const container = document.createElement("div");
    container.innerHTML = renderToStaticMarkup(React.createElement(SelectionInsightsPredictionPanel, input));
    const ranked = buildSelectionInsightPredictedCompanions(input.windowAnalytics, input.allHistoryAnalytics);
    expect(lotteryNumbers(container)).toEqual(ranked.map(row => row.n));
    expect(lotteryNumbers(container)[0]).toBe(40);
    expect(lotteryNumbers(container).indexOf(11)).toBeGreaterThan(lotteryNumbers(container).indexOf(45));
    expect([...container.querySelectorAll("thead th")].map(cell => cell.textContent)).toEqual(["Rank", "Number", "Support", "W / All"]);
    expect(container.querySelector('th[aria-sort="ascending"]')?.textContent).toBe("Rank");
    expect([...container.querySelectorAll("tbody td:first-child")].map(cell => Number(cell.textContent))).toEqual(ranked.map((_, index) => index + 1));
    expect(container.textContent).toContain("Rank 1 first");
    expect(container.textContent).toContain("Rounded support values may look equal");
    expect(JSON.stringify(input)).toBe(before);
  });

  it("re-ranks when anchors or the history scope changes and keeps all observed rows", async () => {
    const container = document.createElement("div"), root = createRoot(container);
    try {
      await act(async () => root.render(React.createElement(SelectionInsightsPredictionPanel, props([1]))));
      await act(async () => root.render(React.createElement(SelectionInsightsPredictionPanel, props([40], history.slice(0, 1)))));
      const input = props([40], history.slice(0, 1));
      expect(lotteryNumbers(container)).toEqual(buildSelectionInsightPredictedCompanions(input.windowAnalytics, input.allHistoryAnalytics).map(row => row.n));
      expect(lotteryNumbers(container)).not.toContain(40);
      const dates = ["6/1/26", "6/3/26", "6/5/26", "6/8/26", "6/10/26", "6/12/26", "6/15/26"];
      const broad: Draw[] = [2, 9, 16, 23, 30, 37, 39].map((start, index) => ({ date: dates[index], main: [1, start, start + 1, start + 2, start + 3, start + 4], supp: [start + 5, start + 6] }));
      const analytics = buildSelectionInsightsAnalytics(broad, [1]);
      await act(async () => root.render(React.createElement(SelectionInsightsPredictionPanel, { windowAnalytics: analytics, allHistoryAnalytics: analytics })));
      expect(lotteryNumbers(container).length).toBeGreaterThan(12);
      expect(container.querySelector('[data-scrollable="true"]')).not.toBeNull();
      expect(lotteryNumbers(container)).toHaveLength(buildSelectionInsightPredictedCompanions(analytics, analytics).length);
    } finally { await act(async () => root.unmount()); }
  });
});
