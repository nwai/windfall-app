import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DGAVisualizer } from "../src/components/DGAVisualizer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("hiding the diamonds the detector found on its own", () => {
  let root: Root, container: HTMLDivElement;
  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });
  afterEach(async () => { await act(async () => root.unmount()); container.remove(); });

  // Every cell filled, so a radius-1 diamond at the centre is drawn wherever the component is
  // willing to draw one.
  const grid = Array.from({ length: 5 }, () => [1, 1, 1, 1, 1]);
  const open = async (extra: Record<string, unknown> = {}) => {
    await act(async () => root.render(React.createElement(DGAVisualizer, {
      grid, diamonds: [{ centerRow: 2, centerCol: 2, radius: 1 }], predictions: [3],
      drawLabels: ["1", "2", "3", "4", "5"], numberLabels: ["1", "2", "3", "4", "5"],
      highlights: [], setHighlights: vi.fn(), cellSize: 20, ...extra,
    })));
    // The diamond controls live inside the collapsed DGA tools card.
    const expand = [...container.querySelectorAll<HTMLButtonElement>("button")]
      .find(node => node.textContent?.includes("Show tools"))!;
    expect(expand, "DGA tools card").toBeTruthy();
    await act(async () => expand.click());
  };
  const toggle = (label: string) => [...container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
    .find(input => input.closest("label")?.textContent?.trim().startsWith(label))!;
  const titles = () => [...container.querySelectorAll<HTMLElement>("td")].map(cell => cell.title).join("\n");

  it("draws no found diamond until it is asked for", async () => {
    await open();

    const control = toggle("Include auto-found diamonds");
    expect(control).toBeTruthy();
    expect(control.checked).toBe(false);
    expect(titles()).not.toContain("Diamonds: center=");
  });

  it("draws it once the toggle is ticked, and takes it away again", async () => {
    await open();
    const control = toggle("Include auto-found diamonds");

    await act(async () => control.click());
    expect(control.checked).toBe(true);
    expect(titles()).toContain("Diamonds: center=(3,3), r=1");

    await act(async () => control.click());
    expect(titles()).not.toContain("Diamonds: center=");
  });

  it("keeps Show diamonds as the master switch over the found ones", async () => {
    await open();
    await act(async () => toggle("Include auto-found diamonds").click());
    expect(titles()).toContain("Diamonds: center=");

    await act(async () => toggle("Show diamonds").click());
    expect(titles()).not.toContain("Diamonds: center=");
    // With the master off there is nothing for the found switch to do, so it is disabled
    // rather than silently inert.
    expect(toggle("Include auto-found diamonds").disabled).toBe(true);
  });

  it("holds back the predicted-number marks too, since they come only from found diamonds", async () => {
    await open();

    // A prediction is read off a found diamond's edge. Leaving the mark on the grid while the
    // diamond that produced it is hidden would label a cell with nothing to account for it.
    expect(titles()).not.toContain("Type: Prediction");

    await act(async () => toggle("Include auto-found diamonds").click());
    expect(titles()).toContain("Type: Prediction");
  });
});
