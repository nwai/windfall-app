import React, { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DGAVisualizer } from "../src/components/DGAVisualizer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined, container: HTMLDivElement;
const clicked = vi.fn();
function Harness() {
  const [focusedCol, setFocusedCol] = useState<number | null>(null);
  return React.createElement(DGAVisualizer, {
    grid: [[1, 0, 1, 0, 0], [0, 2, 0, 2, 1]], diamonds: [], predictions: [],
    drawLabels: ["999", "1000", "1001", "1002"], drawDates: ["9/28/26", "9/30/26", "10/2/26", "10/5/26"], numberLabels: ["1", "2"],
    activeDrawIndices: [2, 3], highlights: [], setHighlights: vi.fn(), cellSize: 23, focusedCol,
    onColumnClick: (column: number) => { clicked(column); setFocusedCol(previous => previous === column ? null : column); },
  });
}
async function mount() {
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
  await act(async () => root!.render(React.createElement(Harness)));
}
const cells = () => [...container.querySelectorAll<HTMLTableCellElement>("tbody tr:first-child td")];
const header = (label: string) => container.querySelector<HTMLButtonElement>(`button[aria-label^="Isolate Draw D${label} "]`)!;
afterEach(async () => { await act(async () => root?.unmount()); container?.remove(); vi.clearAllMocks(); });

describe("DGA monthly header interaction", () => {
  it("shows compact monthly labels and grouped months without widening four-digit identities", async () => {
    await mount();
    expect([...container.querySelectorAll(".windfall-dga-position-headers button")].map(button => button.textContent)).toEqual(["1", "2", "1", "2", "Next"]);
    expect([...container.querySelectorAll(".windfall-dga-month-header-label")].map(label => label.textContent)).toEqual(["2026-09", "2026-10"]);
    expect(header("1000").title).toContain("30 Sept 2026");
    expect(header("1000").getAttribute("aria-pressed")).toBe("false");
    expect(container.querySelector("table")!.style.tableLayout).toBe("fixed");
    expect(cells()[1].style.width).toBe("23px"); expect(cells()[1].style.height).toBe("23px");
    expect(container.querySelector(".windfall-dga-row-shading__latest strong")?.textContent).toBe("D1002");
  });

  it("adds inspection to the existing isolate/toggle-off action without changing column indices", async () => {
    await mount();
    expect(cells()[1].style.opacity).toBe("0.35");
    await act(async () => header("1000").click());
    expect(clicked).toHaveBeenLastCalledWith(1);
    expect(header("1000").getAttribute("aria-pressed")).toBe("true");
    expect(header("1001").style.opacity).toBe("0.3");
    expect(header("1001").parentElement!.style.opacity).toBe("");
    expect(header("1001").parentElement!.style.background).toBe("rgb(249, 249, 249)");
    expect(cells()[2].style.opacity).toBe("1");
    expect(cells()[1].style.opacity).toBe("0.3"); expect(cells()[3].style.opacity).toBe("0.3");
    expect(container.querySelector(".windfall-dga-column-inspection")?.textContent).toContain("Draw D1000");
    expect(container.querySelector(".windfall-dga-column-inspection")?.textContent).toContain("2026-09, recorded monthly position 2");
    await act(async () => header("1000").click());
    expect(clicked).toHaveBeenCalledTimes(2);
    expect(cells()[1].style.opacity).toBe("0.35"); expect(cells()[3].style.opacity).toBe("1");
    expect(container.querySelector(".windfall-dga-column-inspection")?.textContent).toContain("None selected");
  });

  it("retains Next isolation and keeps the true latest recorded label available with shading Off", async () => {
    await mount();
    const next = container.querySelector<HTMLButtonElement>('button[aria-label="Isolate Next draw column"]')!;
    await act(async () => next.click());
    expect(clicked).toHaveBeenLastCalledWith(4);
    expect(cells()[5].style.opacity).toBe("1"); expect(cells()[4].style.opacity).toBe("0.3");
    expect(container.querySelector(".windfall-dga-column-inspection")?.textContent).toContain("no recorded draw number or date");
    await act(async () => {
      const select = container.querySelector<HTMLSelectElement>('select[aria-label="DGA row shading"]')!;
      select.value = "off"; select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(container.querySelector(".windfall-dga-row-shading__latest")?.textContent).toContain("Latest recorded draw: D1002");
    expect(next.getAttribute("aria-pressed")).toBe("true");
  });
});
