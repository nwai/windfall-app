import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { DroughtEvidenceGovernorControls } from "../src/components/DroughtEvidenceGovernorControls";
import { buildDroughtEvidenceGovernorProfile, normalizeDroughtEvidenceGovernorSettings, type DroughtEvidenceGovernorMode } from "../src/lib/droughtEvidenceGovernor";
import { buildEmpiricalDroughtQuotaAdvice, buildStrictDroughtQuotaAdvice } from "../src/lib/strictDroughtQuotaAdvice";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Harness() {
  const [mode, setMode] = useState<DroughtEvidenceGovernorMode>("off");
  const [settings, setSettings] = useState(() => normalizeDroughtEvidenceGovernorSettings());
  const profile = buildDroughtEvidenceGovernorProfile({ mode, settings,
    strictAdvice: buildStrictDroughtQuotaAdvice([]), empiricalAdvice: buildEmpiricalDroughtQuotaAdvice([]),
    strictShortlist: { topK: 8, threshold: 6, numbers: [7, 21], rows: [], rankMultipliers: {} },
    empiricalShortlist: { topK: 8, numbers: [21], rows: [], rankMultipliers: {} },
    strictEligibleNumbers: [7, 21], empiricalEligibleNumbers: [21], carryOverNumbers: [7],
    monthlyBuckets: { undrawn: new Set([7, 21]), times1: new Set(), times2: new Set(), times3: new Set(), times4: new Set(), times5: new Set(), times6: new Set(), times7: new Set(), times8: new Set() },
    targetMonthLabel: "2026-09", targetMonthExpectedDrawCount: 13, targetDrawOrdinal: 7,
  });
  return React.createElement(DroughtEvidenceGovernorControls, { profile, onModeChange: setMode, onSettingsChange: setSettings });
}

const advice = (over: Record<string, unknown>) => ({
  shouldApplyQuota: true, recommendedMinCount: 1, confidence: "moderate" as const,
  source: "draw-ordinal" as const, sourceLabel: "All D7 rows", reason: "r", traceLabel: "t",
  trials: 20, averageHits: 1.42, expectedRandomAverageHits: 1.42,
  // Standard errors of a twenty-trial slice against an eight-number shortlist.
  averageHitStandardError: 0.991637 / Math.sqrt(20), oneToThreeStandardError: 0.401985 / Math.sqrt(20),
  oneToThreeHitRate: 0.797, expectedRandomOneToThreeHitRate: 0.797, oneToThreeLift: 0,
  zeroHitRate: 0.1, expectedRandomZeroHitRate: 0.1,
  distribution: { "0": 2, "1": 10, "2": 6, "3": 2, "4+": 0 }, countSummaries: [],
  ...over,
});

// The panel renders a fieldset per family, and the empirical family in this harness
// has no trials, so it always reads "not passed". Scope assertions to the strict
// fieldset or they pass on the other family's label.
const strictText = (host: HTMLElement): string => {
  const fieldset = [...host.querySelectorAll("fieldset")]
    .find((node) => node.querySelector("legend")?.textContent?.startsWith("Strict"));
  if (!fieldset) throw new Error("strict family fieldset not rendered");
  return fieldset.textContent ?? "";
};

function GateHarness({ strict }: { strict: Record<string, unknown> }) {
  const profile = buildDroughtEvidenceGovernorProfile({ mode: "auto",
    settings: normalizeDroughtEvidenceGovernorSettings(),
    strictAdvice: advice(strict) as Parameters<typeof buildDroughtEvidenceGovernorProfile>[0]["strictAdvice"],
    empiricalAdvice: buildEmpiricalDroughtQuotaAdvice([]),
    strictShortlist: { topK: 8, threshold: 6, numbers: [7, 21], rows: [], rankMultipliers: { 7: 1, 21: 1 } },
    empiricalShortlist: { topK: 8, numbers: [21], rows: [], rankMultipliers: {} },
    strictEligibleNumbers: [7, 21], empiricalEligibleNumbers: [21],
    monthlyBuckets: { undrawn: new Set([7, 21]), times1: new Set(), times2: new Set(), times3: new Set(), times4: new Set(), times5: new Set(), times6: new Set(), times7: new Set(), times8: new Set() },
    targetMonthLabel: "2026-09", targetMonthExpectedDrawCount: 13, targetDrawOrdinal: 7,
  });
  return React.createElement(DroughtEvidenceGovernorControls, { profile, onModeChange: () => {}, onSettingsChange: () => {} });
}

describe("Drought Evidence Governor controls", () => {
  // The panel must never print "passed" without saying what carried it, nor a gap
  // without how far from chance it sits. Before the standard-error requirement this
  // slice read "Auto gate: passed" beside a 1-3 hit rate below chance.
  it("names the arm that carried the gate and shows each gap's distance from chance", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    // A wide slice: the average-hit gap is well clear of chance, the 1-3 gap is below it.
    await act(async () => { root.render(React.createElement(GateHarness, { strict: {
      trials: 400, averageHits: 1.72, averageHitStandardError: 0.991637 / Math.sqrt(400),
      oneToThreeStandardError: 0.401985 / Math.sqrt(400),
      oneToThreeHitRate: 0.75, oneToThreeLift: -0.047,
    } })); });
    expect(strictText(host)).toContain("Auto gate: passed on average hits");
    expect(strictText(host)).toContain("1-3 hits -2.3sd");
    expect(strictText(host)).toContain("average +6.1sd");
    expect(strictText(host)).toContain("gate needs +2.0sd");

    // The same gaps on a twenty-trial slice are inside the noise, so the gate holds.
    await act(async () => { root.render(React.createElement(GateHarness, { strict: {
      trials: 20, averageHits: 1.72, oneToThreeHitRate: 0.75, oneToThreeLift: -0.047,
    } })); });
    expect(strictText(host)).toContain("Auto gate: not passed");
    expect(strictText(host)).not.toContain("Auto gate: passed");
    expect(strictText(host)).toContain("average +1.4sd");

    await act(async () => { root.unmount(); });
    host.remove();
  });

  it("switches modes exclusively and updates applied weights, masks and carry-over state", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      await act(async () => root.render(React.createElement(Harness)));
      const [off, auto, manual] = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
      const carryOver = container.querySelector<HTMLInputElement>('input[role="switch"]')!;
      expect(off.checked).toBe(true);
      expect(auto.checked).toBe(false);
      expect(manual.checked).toBe(false);
      expect(new Set([off.name, auto.name, manual.name]).size).toBe(1);
      expect(off.closest("fieldset")?.querySelector("legend")?.textContent).toBe("Mode");
      expect(carryOver.disabled).toBe(true);
      expect(container.textContent).toContain("2026-09 13D D7");
      await act(async () => auto.click());
      expect(off.checked).toBe(false);
      expect(auto.checked).toBe(true);
      expect(container.textContent).toContain("Auto · no boost applied");
      await act(async () => manual.click());
      expect(auto.checked).toBe(false);
      expect(manual.checked).toBe(true);
      await act(async () => manual.click());
      expect(manual.checked).toBe(true);

      const select = container.querySelector<HTMLSelectElement>('[aria-label="Strict soft weight"]')!;
      await act(async () => { select.value = "1.20"; select.dispatchEvent(new Event("change", { bubbles: true })); });
      const row = () => Array.from(container.querySelectorAll("tbody tr")).find((item) => item.querySelector("th")?.textContent === "7")!;
      expect(row().textContent).toContain("1.20x");
      const override = row().querySelector<HTMLSelectElement>("select")!;
      await act(async () => { override.value = "1.17"; override.dispatchEvent(new Event("change", { bubbles: true })); });
      expect(row().textContent).toContain("1.17x");
      await act(async () => carryOver.click());
      expect(row().querySelector("strong")?.textContent).toBe("1.00x");
      expect(override.disabled).toBe(true);
      expect(container.textContent).toContain("Count 1");
      await act(async () => carryOver.click());
      expect(row().querySelector("strong")?.textContent).toBe("1.17x");
      await act(async () => container.querySelector<HTMLInputElement>('[aria-label="Strict bucket 0x"]')!.click());
      expect(row().querySelector("strong")?.textContent).toBe("1.00x");
      await act(async () => off.click());
      expect(off.checked).toBe(true);
      expect(auto.checked).toBe(false);
      expect(manual.checked).toBe(false);
      expect(container.querySelector('[role="status"]')?.textContent).toContain("Off");
      expect(carryOver.disabled).toBe(true);
      expect(row().querySelector("strong")?.textContent).toBe("1.00x");
      await act(async () => manual.click());
      expect(container.querySelector<HTMLSelectElement>('[aria-label="Strict soft weight"]')?.value).toBe("1.20");
      expect(row().querySelector<HTMLSelectElement>("select")?.value).toBe("1.17");
      expect(container.querySelector<HTMLInputElement>('[aria-label="Strict bucket 0x"]')?.checked).toBe(false);
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });

  it("keeps radio groups independent across mounted control instances", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      await act(async () => root.render(React.createElement(React.Fragment, null,
        React.createElement(Harness), React.createElement(Harness))));
      const panels = container.querySelectorAll("section");
      const first = panels[0].querySelector<HTMLInputElement>('input[value="auto"]')!;
      const second = panels[1].querySelector<HTMLInputElement>('input[value="off"]')!;
      expect(first.name).not.toBe(second.name);
      await act(async () => first.click());
      expect(first.checked).toBe(true);
      expect(second.checked).toBe(true);
      expect(panels[1].querySelector('[role="status"]')?.textContent).toContain("Off");
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });
});
