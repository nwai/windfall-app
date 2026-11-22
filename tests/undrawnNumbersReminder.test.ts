import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { UndrawnNumbersReminder } from "../src/components/candidates/UndrawnNumbersReminder";
import { buildPlanningDrawContext } from "../src/lib/planningDrawContext";
import type { Draw } from "../src/types";

const draw = (date: string, offset = 0): Draw => ({
  date,
  main: [1, 2, 3, 4, 5, 6].map(n => n + offset),
  supp: [7, 8].map(n => n + offset),
});
const throughD5 = ["11/2/26", "2026-11-04", "11/6/26", "11/9/26", "2026-11-11"].map(date => draw(date));
const render = (targetDate: string, history: Draw[] = []) => {
  const { targetDrawDate, targetDrawOrdinal: drawOrdinal } = buildPlanningDrawContext(history, { now: targetDate });
  return renderToStaticMarkup(React.createElement(UndrawnNumbersReminder, {
    history, targetDrawDate, drawOrdinal, selectedNumbers: [], excludedNumbers: [], onAddNumbers: () => {},
  }));
};

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("Undrawn numbers reminder", () => {
  it("appears from D6 through D10 inclusive", () => {
    expect(render("2026-11-11")).toBe("");
    for (const [date, ordinal] of [["2026-11-13", 6], ["2026-11-16", 7], ["2026-11-18", 8], ["2026-11-20", 9], ["2026-11-23", 10]]) {
      expect(render(String(date))).toContain(`D${ordinal} reminder`);
    }
    expect(render("2026-11-25")).toBe("");
    expect(render("2026-12-02")).toBe("");
  });

  it("uses only prior real mains and supplementaries in the planning month", () => {
    const history = [draw("10/30/26", 8), ...throughD5, { ...draw("11/13/26", 8), isSimulated: true }, draw("11/16/26", 8)];
    const d6 = render("2026-11-13", history);
    expect(d6).toContain("37 undrawn this month:</strong> 9, 10, 11");
    expect(d6).toContain("No automatic boost or forced inclusion.");
    const afterRecordingD6 = render("2026-11-13", [...history.slice(0, -1), draw("11/13/26", 8)]);
    expect(afterRecordingD6).toContain("D7 reminder");
    expect(afterRecordingD6).toContain("29 undrawn this month:</strong> 17, 18, 19");
  });

  it("withholds an incomplete pool rather than counting absent results as misses", () => {
    for (const history of [throughD5.slice(1), [...throughD5, draw("11/2/26", 8)]]) {
      const markup = render("2026-11-13", history);
      expect(markup).toContain("Undrawn list unavailable");
      expect(markup).not.toContain("undrawn this month:</strong>");
      expect(markup).not.toContain("Add undrawn numbers");
    }
  });

  it("offers only eligible new numbers and gives feedback when they are selected", async () => {
    const container = document.createElement("div");
    const root = createRoot(container);
    const additions: number[][] = [];
    const onAddNumbers = (numbers: number[]) => { additions.push(numbers); };
    const renderReminder = (selectedNumbers: number[], excludedNumbers: number[]) => act(async () => {
      root.render(React.createElement(UndrawnNumbersReminder, {
        history: throughD5, targetDrawDate: "2026-11-13", drawOrdinal: 6, selectedNumbers, excludedNumbers, onAddNumbers,
      }));
    });
    const status = () => container.querySelector('[role="status"]')?.textContent;
    try {
      await renderReminder([2, 9], [10]);
      const button = container.querySelector("button")!;
      expect(button.disabled).toBe(false);
      expect(status()).toBe("35 available to add to User Selected Numbers. 1 excluded.");
      expect(additions).toEqual([]);
      await act(async () => button.click());
      expect(additions).toEqual([Array.from({ length: 35 }, (_, index) => index + 11)]);
      await renderReminder([2, 9, ...additions[0]], [10]);
      expect(button.disabled).toBe(true);
      expect(status()).toBe("All eligible undrawn numbers are selected. 1 excluded.");
      await renderReminder([], Array.from({ length: 37 }, (_, index) => index + 9));
      expect(button.disabled).toBe(true);
      expect(status()).toBe("All undrawn numbers are excluded.");
    } finally {
      await act(async () => root.unmount());
    }
  });
});
