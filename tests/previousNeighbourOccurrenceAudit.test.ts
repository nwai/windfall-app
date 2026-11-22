import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { PreviousNeighbourOccurrenceAudit } from "../src/components/PreviousNeighbourOccurrenceAudit";
import { downloadCsvFallback } from "../src/lib/drawHistory";
import type { Draw } from "../src/types";

vi.mock("../src/lib/drawHistory", () => ({ downloadCsvFallback: vi.fn() }));

describe("draw-by-draw neighbour table", () => {
  it("opens on demand, sorts, isolates counterexamples, inspects, and exports shown rows", async () => {
    const history: Draw[] = [
      { date: "10/30/26", main: [3, 45, 33, 9, 20, 34], supp: [2, 31] },
      { date: "11/2/26", main: [15, 9, 24, 16, 39, 26], supp: [12, 27] },
      { date: "11/4/26", main: [14, 44, 21, 38, 2, 36], supp: [20, 15] },
      { date: "11/6/26", main: [43, 16, 34, 24, 42, 40], supp: [20, 35] },
    ];
    const container = document.createElement("div");
    const root = createRoot(container);
    const oldAct = globalThis.IS_REACT_ACT_ENVIRONMENT;
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    const click = async (selector: string) => act(async () => container.querySelector<HTMLButtonElement>(selector)!.click());
    const rowIds = () => Array.from(container.querySelectorAll("tbody th"), node => node.textContent);
    const averages = () => Array.from(container.querySelectorAll("thead tr:nth-child(2) > *"), node => node.textContent).filter(Boolean);
    try {
      await act(async () => root.render(React.createElement(PreviousNeighbourOccurrenceAudit, { history })));
      expect(container.textContent).toContain("2 of 3 tested draws");
      expect(container.querySelector("table")).toBeNull();
      expect(container.querySelector('#previous-neighbour-number-replay button')?.getAttribute("aria-expanded")).toBe("false");
      await click(".windfall-inline-card__button");
      expect(rowIds()).toEqual(["D4", "D3", "D2"]);
      expect(averages()).toEqual(["Averages (shown draws)", "2.33", "1.67", "0.67"]);
      expect(Array.from(container.querySelectorAll("thead th"), node => node.textContent?.trim()).slice(3, 7)).toEqual([
        "±1 hits ↕", "±1 matched numbers ↕", "±2 hits ↕", "±2 matched numbers ↕",
      ]);
      expect(Array.from(container.querySelectorAll("tbody tr"), row =>
        Array.from(row.children, cell => cell.textContent).slice(3, 7),
      )).toEqual([
        ["4", "16, 20, 35, 43", "4", "16, 34, 40, 42"],
        ["3", "14, 15, 38", "1", "14"],
        ["0", "None", "0", "None"],
      ]);
      expect(container.querySelector('th[data-column="uniqueHits"] + th')?.textContent).toBe("±1 or ±2 numbers ↕");
      expect(Array.from(container.querySelectorAll("tbody tr"), row =>
        Array.from(row.children, cell => cell.textContent).slice(8, 10),
      )).toEqual([
        ["7", "16, 20, 34, 35, 40, 42, 43"],
        ["3", "14, 15, 38"],
        ["0", "None"],
      ]);
      await click('[aria-label="About Numbers matched"]');
      expect(document.body.querySelector('[role="tooltip"]')?.textContent).toContain("7 numbers matched");
      expect(container.querySelector('[aria-sort="descending"]')?.textContent).toContain("Draw ID");
      expect(rowIds()).toEqual(["D4", "D3", "D2"]);
      await click('[aria-label="About Numbers matched"]');
      expect(document.body.querySelector('[role="tooltip"]')).toBeNull();
      await click('[aria-label="Sort by Numbers matched"]');
      expect(rowIds()).toEqual(["D2", "D3", "D4"]);
      await click('[aria-label="Sort by ±1 hits"]');
      expect(rowIds()).toEqual(["D2", "D3", "D4"]);
      expect(container.querySelector('[aria-sort="ascending"]')?.textContent).toContain("±1 hits");
      await click('[aria-label="Sort by ±2 hits"]');
      expect(rowIds()).toEqual(["D2", "D3", "D4"]);
      await click('[aria-label="Sort by ±2 hits"]');
      expect(rowIds()).toEqual(["D4", "D3", "D2"]);
      await click('[aria-label="Sort by ±1 matched numbers"]');
      expect(rowIds()).toEqual(["D2", "D3", "D4"]);
      await click('[aria-label="Sort by ±2 matched numbers"]');
      expect(container.querySelector('[aria-sort="ascending"]')?.textContent).toContain("±2 matched numbers");
      await click('[aria-label="Sort by ±2 matched numbers"]');
      expect(rowIds()).toEqual(["D4", "D3", "D2"]);
      await click('[aria-label="Sort by ±1 or ±2 numbers"]');
      expect(rowIds()).toEqual(["D2", "D3", "D4"]);
      await click('[aria-label="Sort by ±1 or ±2 numbers"]');
      expect(rowIds()).toEqual(["D4", "D3", "D2"]);
      const filter = container.querySelector("select")!;
      await act(async () => {
        filter.value = "neither";
        filter.dispatchEvent(new Event("change", { bubbles: true }));
      });
      expect(rowIds()).toEqual(["D2"]);
      expect(averages()).toEqual(["Averages (shown draws)", "0.00", "0.00", "0.00"]);
      await click('[aria-label="Inspect draw D2"]');
      expect(container.querySelector(".neighbour-occurrence-detail")?.textContent).toContain("Previous D1 (2026-10-30)");
      const download = [...container.querySelectorAll("button")].find(button => button.textContent === "Download CSV")!;
      await act(async () => download.click());
      expect(downloadCsvFallback).toHaveBeenCalledWith("neighbour-occurrence-audit.csv", expect.stringContaining("2,2026-11-02,1,2026-10-30,1,13,0,0,0,0,"));
      expect(vi.mocked(downloadCsvFallback).mock.calls[0][1].trim().split("\n")).toHaveLength(2);
      await click("#previous-neighbour-number-replay .windfall-inline-card__button");
      expect(container.querySelector("#previous-neighbour-number-replay")?.textContent).toContain("3 eligible historical transitions");
      await act(async () => root.render(React.createElement(PreviousNeighbourOccurrenceAudit, { history, lookbackDraws: 2 })));
      expect(rowIds()).toEqual([]);
      expect(averages()).toEqual(["Averages (shown draws)", "n/a", "n/a", "n/a"]);
    } finally {
      await act(async () => root.unmount());
      globalThis.IS_REACT_ACT_ENVIRONMENT = oldAct;
    }
  });
});
