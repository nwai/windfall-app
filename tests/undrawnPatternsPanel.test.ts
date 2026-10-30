import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { UndrawnPatternsPanel } from "../src/components/UndrawnPatternsPanel";
import { parseCSVorJSON } from "../src/parseCSVorJSON";
import { prepareUndrawnHistory } from "../src/lib/undrawnForecast";
import type { Draw } from "../src/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const recorded = prepareUndrawnHistory(parseCSVorJSON(readFileSync("src/windfall_history_lottolyzer.csv", "utf8")) as Draw[]).draws;
const history = recorded.slice(0, 30);
const markup = (source: Draw[] = history) => renderToStaticMarkup(React.createElement(UndrawnPatternsPanel, { history: source, windowLabel: "Custom (30)", loadedDrawCount: recorded.length }));

describe("UndrawnPatternsPanel real-history audit", () => {
  it("keeps the local 13-draw default but separates descriptive and replay scope", () => {
    const html = markup();
    expect(html).toContain('aria-label="Observed pattern draw count"');
    expect(html).toContain('value="13"');
    expect(html).toContain("Analysing latest 13 of 30 active draws");
    expect(html).toContain("Descriptive cards use the newest <b>13</b> valid real draws");
    expect(html).toContain("Real-history validation");
    expect(html).toContain("17 real targets");
    expect(html).toContain("Insufficient history for an advantage verdict");
  });

  it("removes all simulated outputs and exposes real failures, references and current advice", () => {
    const html = markup();
    expect(html).not.toMatch(/Simulation snapshot|Trials: 2500|simulated support|simulation next-step/i);
    expect(html).toContain("Exact chance reference"); expect(html).toContain("Absence-count reference");
    expect(html).toContain("Drawn despite advice"); expect(html).toContain("Current advice · not a calibrated prediction");
    expect(html).toContain("Past replay:"); expect(html).toContain("No generated outcomes");
    expect(html).not.toContain("Cold numbers dominate");
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect(doc.querySelector('[aria-label="Undrawn real-target replay ledger"][tabindex="0"]')).not.toBeNull();
    expect(doc.querySelector('.windfall-evidence-wall')).not.toBeNull();
    expect(doc.querySelector('details')?.hasAttribute('open')).toBe(false);
  });

  it("updates the local window, use-all option, mode and replay as real history grows", async () => {
    const container = document.createElement("div"); document.body.append(container); const root = createRoot(container);
    const render = async (source: Draw[]) => { await act(async () => root.render(React.createElement(UndrawnPatternsPanel, { history: source, windowLabel: "Custom" }))); };
    try {
      await render(history);
      const input = container.querySelector<HTMLInputElement>('[aria-label="Observed pattern draw count"]')!;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "5");
        input.dispatchEvent(new Event("change", { bubbles: true }));
      });
      expect(container.textContent).toContain("Analysing latest 5 of 30 active draws");
      expect(container.textContent).toContain("25 real targets");
      await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === "Use all active")!.click());
      expect(input.value).toBe("30");
      expect(container.textContent).toContain("17 real targets");
      await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === "Mains + supps")!.click());
      expect(container.textContent).toContain("Undrawn per draw: 37 (mains + supps)");
      expect(container.querySelector('button[aria-pressed="true"]')?.textContent).toBe("Mains + supps");
      await render(recorded.slice(0, 31));
      expect(container.textContent).toContain("18 real targets");
    } finally { await act(async () => root.unmount()); container.remove(); }
  });

  it("uses only supplied WFMQYH rows, rejects bad inputs and shows an honest empty state", () => {
    const html = markup(history.slice(-1));
    expect(html).toContain(`Analysing 1 of ${recorded.length} loaded draws`);
    expect(html).toContain("Not enough adjacent real draws after warm-up");
    expect(html).toContain("Unavailable");
    const empty = markup(history.map(draw => ({ ...draw, isSimulated: true })));
    expect(empty).toContain("Excluded 30 simulated input rows");
    expect(empty).toContain("Load valid real draw history");
    expect(empty).not.toContain("had the most absences");
  });

  it("retains the descriptive month-end study but labels stabilised rates honestly", () => {
    const html = markup(recorded.slice(0, 55));
    expect(html).toContain("Month-end carry-over");
    expect(html).not.toContain("Adjusted probability is shown first");
    expect(html).toContain("Observed range:");
  });
});
