import React from "react";
import { act } from "react-dom/test-utils";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { DGAMonthlyBucketStateGrid } from "../src/components/DGAMonthlyBucketStateGrid";
import { createEmptyMonthlyBucketSets } from "../src/lib/monthlyDrawSummary";

const entry = (monthLabel: string, undrawn: number[], drawCount: number, totalDrawCount: number) => {
  const bucketSets = createEmptyMonthlyBucketSets();
  undrawn.forEach((n) => bucketSets.undrawn.add(n));
  return { monthLabel, bucketSets, drawCount, totalDrawCount, drawStates: [] };
};

const FOURTEEN = [1, 3, 4, 5, 8, 9, 14, 19, 25, 28, 33, 38, 42, 45];

const mount = async (timeline: ReturnType<typeof entry>[], currentMonthLabel: string) => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(React.createElement(DGAMonthlyBucketStateGrid, { timeline, currentMonthLabel }));
  });
  return { container, root };
};

describe("the undrawn outlook readout", () => {
  it("shows the likely finishing range without the grid being expanded", async () => {
    // December's real position: 14 undrawn after 8 of 13 draws.
    const { container, root } = await mount([entry("2026-12", FOURTEEN, 8, 13)], "2026-12");
    const summary = container.querySelector('[data-testid="undrawn-outlook-summary"]');
    expect(summary).toBeTruthy();
    expect(summary!.textContent).toContain("14 undrawn");
    expect(summary!.textContent).toContain("5 draws left");
    // (37/45)^5 = 0.3758, so 14 x 0.3758 = 5.26 and the 80% run is 3-7.
    expect(summary!.textContent).toMatch(/likely 3[–-]7 still undrawn/);
    // The detail only appears once expanded, but the headline figure does not need it.
    expect(container.querySelector('[data-testid="undrawn-outlook-detail"]')).toBeNull();
    await act(async () => { root.unmount(); });
    container.remove();
  });

  it("states the arithmetic, and that it names no numbers, once expanded", async () => {
    const { container, root } = await mount([entry("2026-12", FOURTEEN, 8, 13)], "2026-12");
    const toggle = [...container.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => button.getAttribute("aria-expanded") === "false");
    await act(async () => { toggle!.click(); });
    const detail = container.querySelector('[data-testid="undrawn-outlook-detail"]');
    expect(detail).toBeTruthy();
    expect(detail!.textContent).toContain("37.6%");
    expect(detail!.textContent).toContain("5.3");
    expect(detail!.textContent).toContain("not a simulation and not fitted to past months");
    const guardrail = detail!.querySelector("[data-guardrail-note]");
    expect(guardrail).toBeTruthy();
    expect(guardrail!.textContent).toContain("names no numbers");
    expect(guardrail!.textContent).toContain("no advantage in choosing a set");
    await act(async () => { root.unmount(); });
    container.remove();
  });

  it("says nothing once the month has no draws left to come", async () => {
    // A finished month has no forecast to make, so the readout must not appear at all.
    const { container, root } = await mount([entry("2026-11", [7, 20], 13, 13)], "2026-11");
    expect(container.querySelector('[data-testid="undrawn-outlook-summary"]')).toBeNull();
    await act(async () => { root.unmount(); });
    container.remove();
  });

  it("narrows to a certainty when a single draw remains", async () => {
    const { container, root } = await mount([entry("2026-12", [1, 2], 12, 13)], "2026-12");
    const summary = container.querySelector('[data-testid="undrawn-outlook-summary"]');
    expect(summary!.textContent).toContain("1 draw left");
    expect(summary!.textContent).not.toContain("1 draws left");
    await act(async () => { root.unmount(); });
    container.remove();
  });
});
