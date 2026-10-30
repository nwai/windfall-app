import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DGAVisualizer, type DGAVisualizerProps } from "../src/components/DGAVisualizer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined, container: HTMLDivElement;
const props: DGAVisualizerProps = {
  grid: [[1, 1, 0, 0, 0], [0, 0, 0, 2, 2]], diamonds: [], predictions: [],
  drawLabels: ["1", "2", "3", "4"], drawDates: ["6/1/26", "6/3/26", "6/5/26", "6/8/26"], numberLabels: ["1", "2"],
  activeDrawIndices: [1, 2], highlights: [], setHighlights: vi.fn(), cellSize: 23,
};
async function mount(overrides: Partial<DGAVisualizerProps> = {}) {
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
  await act(async () => root!.render(React.createElement(DGAVisualizer, { ...props, ...overrides })));
}
async function select(label: string, value: string) {
  await act(async () => {
    const input = container.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;
    input.value = value; input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
const cells = (row: number) => [...container.querySelectorAll<HTMLTableCellElement>(`tbody tr:nth-child(${row}) td`)];
const previewCheckbox = () => container.querySelector<HTMLInputElement>('.windfall-dga-row-shading__preview-control input')!;
afterEach(async () => { await act(async () => root?.unmount()); container?.remove(); vi.restoreAllMocks(); vi.clearAllMocks(); });

describe("DGA row shading", () => {
  it("defaults to the exact WFMQYH range and keeps both older and later context neutral", async () => {
    await mount();
    const row = cells(1);
    expect(row[1].style.backgroundColor).toBe("rgb(255, 255, 255)");
    expect(row[2].style.backgroundColor).toBe("rgba(255, 50, 0, 0.2)");
    expect(row[4].style.backgroundColor).toBe("rgb(255, 255, 255)");
    expect(row[2].style.position).toBe("sticky"); expect(row[4].style.position).toBe("relative");
    expect(row[2].style.right).toBe("59px"); expect(row[3].style.right).toBe("36px");
    expect(row[1].style.opacity).toBe("0.35"); expect(row[2].style.opacity).toBe("1");
    expect(row[1].title).toContain("neutral outside WFMQYH");
    expect(row[1].title).toContain("WFMQYH 1/2; all real history 2/4");
    expect(row[1].title).not.toContain("Hot/Cold:");
    expect(container.textContent).toContain("D2–D3 (6/3/26 to 6/5/26)");
    expect(container.textContent).toContain("Lower count 0"); expect(container.textContent).toContain("Higher count 1");
    expect(previewCheckbox().checked).toBe(false);
  });

  it("switches all-history/off colouring without changing symbols, pitch, scroll position or source", async () => {
    const original = JSON.stringify(props.grid); await mount();
    const shell = container.querySelector('table')!.parentElement!; shell.scrollLeft = 80;
    await select("DGA row shading", "all-history");
    expect(cells(1)[1].style.backgroundColor).toBe("rgba(255, 50, 0, 0.2)");
    expect(cells(2)[4].style.backgroundColor).toBe("rgba(0, 220, 255, 0.2)");
    expect(cells(1)[1].title).toContain("all-history summary");
    await select("DGA row shading", "off");
    expect(cells(1).every(cell => cell.style.backgroundColor === "rgb(255, 255, 255)")).toBe(true);
    expect(cells(1)[1].textContent).toContain("⬢");
    expect(cells(2)[4].textContent).toContain("◯"); expect(cells(2)[5].textContent).toContain("◯");
    expect(cells(2)[5].title).toContain("Next is not counted");
    expect(cells(2)[5].title).toContain("all real history 1/4");
    expect(cells(1)[0].style.height).toBe("23px"); expect(cells(1)[1].style.height).toBe("23px");
    expect(container.querySelector('table')!.parentElement).toBe(shell); expect(shell.scrollLeft).toBe(80);
    expect(JSON.stringify(props.grid)).toBe(original); expect(props.setHighlights).not.toHaveBeenCalled();
  });

  it("provides accessible per-row comparisons and preserves geometry overlays when shading is off", async () => {
    await mount({ highlights: [{ row: 1, col: 2, radius: 0, color: "rgba(100,20,120,0.3)" }] });
    await select("Inspect DGA frequency row", "1");
    expect(container.querySelector('.windfall-dga-row-shading__inspection')?.textContent).toContain("Number 2 · WFMQYH 0/2 · All history 1/4");
    await select("DGA row shading", "off");
    expect(cells(1)[2].style.backgroundColor).toBe("rgba(100, 20, 120, 0.3)");
    expect(container.querySelector('button[aria-label="About DGA appearance-frequency shading"]')).not.toBeNull();
    expect(container.querySelector('button[aria-label="About DGA appearance-frequency shading"]')?.getAttribute('aria-expanded')).toBe("false");
  });

  it("keeps an empty active selection unavailable rather than substituting latest-N counts", async () => {
    await mount({ activeDrawIndices: [] });
    expect(cells(1).every(cell => cell.style.backgroundColor === "rgb(255, 255, 255)")).toBe(true);
    expect(container.textContent).toContain("No matching historical columns; no colour assigned");
    expect(container.querySelector('.windfall-dga-row-shading__inspection')?.textContent).toContain("WFMQYH Unavailable");
    await select("DGA row shading", "all-history");
    expect(cells(1)[1].style.backgroundColor).toBe("rgba(255, 50, 0, 0.2)");
  });

  it("retains hatch overlays without background-property warnings when changing frequency modes", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await mount({ highlights: [{ row: 1, col: 2, radius: 0, color: "rgba(100,20,120,0.3)", renderStyle: "hatch" }] });
    const hatch = cells(1)[2].style.backgroundImage;
    expect(hatch).toContain("repeating-linear-gradient");
    for (const mode of ["all-history", "off", "wfmqyh"]) {
      await select("DGA row shading", mode);
      expect(cells(1)[2].style.backgroundImage).toBe(hatch);
    }
    expect(errors).not.toHaveBeenCalled();
  });

  it("round-trips the display choice and accepts legacy configurations without resetting it", async () => {
    await mount();
    const button = (text: string) => [...container.querySelectorAll("button")].find(item => item.textContent === text)!;
    await act(async () => [...container.querySelectorAll("button")].find(item => item.textContent?.includes("Show tools"))!.click());
    await select("DGA row shading", "all-history");
    await act(async () => previewCheckbox().click());
    await act(async () => button("Export (copy JSON)").click());
    const exported = container.querySelector<HTMLTextAreaElement>("textarea[readonly]")!.value;
    expect(JSON.parse(exported).settings.rowShadingMode).toBe("all-history");
    expect(JSON.parse(exported).settings.previewSelectedNumbers).toBe(true);
    await act(async () => previewCheckbox().click());
    await select("DGA row shading", "off");
    const importConfig = async (json: string) => {
      await act(async () => {
        const input = container.querySelector<HTMLTextAreaElement>('textarea[placeholder="Paste exported JSON here to import..."]')!;
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(input, json);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await act(async () => button("Load Import JSON").click());
    };
    await importConfig(exported);
    const mode = () => container.querySelector<HTMLSelectElement>('select[aria-label="DGA row shading"]')!.value;
    expect(mode()).toBe("all-history");
    expect(previewCheckbox().checked).toBe(true);
    await importConfig(JSON.stringify({ version: 1, settings: { includeNextCol: true } }));
    expect(mode()).toBe("all-history");
    expect(container.textContent).toContain("Import successful.");
  });

  it("updates the what-if colour dynamically while keeping recorded scope counts and context unchanged", async () => {
    const overrides = { grid: [[1, 1, 1, 0, 0], [0, 0, 0, 2, 1], [0, 0, 0, 0, 0]], numberLabels: ["1", "2", "3"] };
    const before = JSON.stringify(overrides.grid);
    await mount(overrides);
    await select("Inspect DGA frequency row", "1");
    const recorded = container.querySelector('.windfall-dga-row-shading__inspection')!.textContent;
    const originalColour = cells(2)[2].style.backgroundColor;
    const shell = container.querySelector('table')!.parentElement!; shell.scrollLeft = 80;
    await act(async () => previewCheckbox().click());
    expect(cells(2)[2].style.backgroundColor).not.toBe(originalColour);
    expect(cells(2)[1].style.backgroundColor).toBe("rgb(255, 255, 255)");
    expect(cells(2)[4].style.backgroundColor).toBe("rgb(255, 255, 255)");
    expect(container.querySelector('.windfall-dga-row-shading__inspection')!.textContent).toBe(recorded);
    expect(container.querySelector('.windfall-dga-row-shading__preview-inspection')!.textContent).toContain("0 recorded + 1 selected = 1/3");
    expect(cells(2)[5].title).toContain("Unsaved what-if colour preview");
    expect(container.textContent).toContain("2 real draws + 1 hypothetical draw");
    expect(container.textContent).toContain("What-if colour scale");
    expect(container.textContent).not.toMatch(/\bmock\b/i);
    expect(container.querySelector('table')!.parentElement).toBe(shell); expect(shell.scrollLeft).toBe(80);
    expect(cells(2)[0].style.height).toBe("23px");
    await select("DGA row shading", "all-history");
    expect(container.querySelector('.windfall-dga-row-shading__preview-inspection')!.textContent).toContain("1 recorded + 1 selected = 2/5");
    await select("DGA row shading", "wfmqyh");
    const cleared = overrides.grid.map(row => [...row.slice(0, 4), 0]);
    await act(async () => root!.render(React.createElement(DGAVisualizer, { ...props, ...overrides, grid: cleared })));
    expect(cells(2)[2].style.backgroundColor).toBe(originalColour);
    expect(container.querySelector('table')!.parentElement).toBe(shell); expect(shell.scrollLeft).toBe(80);
    expect(container.querySelector('.windfall-dga-row-shading__preview-inspection')).toBeNull();
    expect(container.textContent).toContain("Select numbers in the DGA simulation strip");
    expect(JSON.stringify(overrides.grid)).toBe(before);
    expect(props.setHighlights).not.toHaveBeenCalled();
  });

  it("pauses colour preview with shading Off or no real active scope, without disturbing overlays", async () => {
    await mount({ highlights: [{ row: 1, col: 2, radius: 0, color: "rgba(100,20,120,0.3)", renderStyle: "hatch" }] });
    const hatch = cells(1)[2].style.backgroundImage;
    await act(async () => previewCheckbox().click());
    await select("DGA row shading", "off");
    expect(previewCheckbox().checked).toBe(true); expect(previewCheckbox().disabled).toBe(true);
    expect(cells(1)[2].style.backgroundImage).toBe(hatch);
    expect(container.textContent).toContain("What-if colour preview paused");
    expect(container.querySelector('.windfall-dga-row-shading__preview-inspection')).toBeNull();
    await select("DGA row shading", "wfmqyh");
    expect(previewCheckbox().disabled).toBe(false);
    expect(container.querySelector('.windfall-dga-row-shading__preview-inspection')).not.toBeNull();
    await act(async () => [...container.querySelectorAll("button")].find(item => item.textContent?.includes("Show tools"))!.click());
    const nextControl = [...container.querySelectorAll("label")].find(item => item.textContent?.includes("Include Next column"))!.querySelector<HTMLInputElement>("input")!;
    await act(async () => nextControl.click());
    expect(previewCheckbox().disabled).toBe(true);
    expect(container.querySelector('.windfall-dga-row-shading__preview-inspection')).toBeNull();
    await act(async () => nextControl.click());
    expect(previewCheckbox().disabled).toBe(false);
    await act(async () => root!.render(React.createElement(DGAVisualizer, { ...props, activeDrawIndices: [] })));
    expect(previewCheckbox().disabled).toBe(true);
    expect(container.textContent).toContain("WFMQYH Unavailable");
    expect(container.querySelector('.windfall-dga-row-shading__preview-inspection')).toBeNull();
  });
});
