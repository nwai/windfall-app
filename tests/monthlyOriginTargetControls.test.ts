import React, { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import MonthlyBucketOriginProfile from "../src/components/MonthlyBucketOriginProfile";
import MonthlyOriginTargetControls from "../src/components/MonthlyOriginTargetControls";
import { analyzeMonthlyBucketOriginProfile, monthlyOriginGenerationError, resolveMonthlyOriginPlanning, type MonthlyOriginTargetMode } from "../src/lib/monthlyBucketOriginProfile";
import { parseCSVorJSON } from "../src/parseCSVorJSON";
import type { Draw } from "../src/types";
import { datePartsToIso, parseDrawDateParts } from "../src/lib/planningDrawContext";

const history = (parseCSVorJSON(readFileSync("src/windfall_history_lottolyzer.csv", "utf8")) as Draw[])
  .filter(draw => datePartsToIso(parseDrawDateParts(draw.date)!) < "2026-10-28");
const calendar = { targetDrawDate: "2026-10-30", targetMonthLabel: "2026-10", targetDrawOrdinal: 13, targetMonthExpectedDrawCount: 13 };
let root: Root | undefined, container: HTMLDivElement;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; container?.remove(); });

function Harness() {
  const [mode, setMode] = useState<MonthlyOriginTargetMode>("calendar");
  const [enabled, setEnabled] = useState(true);
  const planning = resolveMonthlyOriginPlanning(history, calendar, mode);
  const profile = analyzeMonthlyBucketOriginProfile(history, planning.target);
  const error = enabled ? monthlyOriginGenerationError(profile, planning) : undefined;
  return React.createElement(React.Fragment, null,
    React.createElement(MonthlyBucketOriginProfile, { profile, planning, enabled, onTargetModeChange: setMode,
      onEnabledChange: setEnabled, onScopeChange: () => {}, generationError: error }),
    React.createElement(MonthlyOriginTargetControls, { planning, onChange: setMode }),
    React.createElement("button", { disabled: !!error, "data-testid": "generate" }, "Generate"),
  );
}

async function mount(element: React.ReactElement) {
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
  await act(async () => root!.render(element));
}

describe("Monthly origin profile target choice", () => {
  it("mirrors both controls, clears only the calendar gap and retains the enabled profile", async () => {
    await mount(React.createElement(Harness));
    const inputs = () => [...container.querySelectorAll<HTMLSelectElement>('select[aria-label="Monthly origin profile target mode"]')];
    expect(inputs().map(input => input.value)).toEqual(["calendar", "calendar"]);
    expect(container.querySelector<HTMLButtonElement>('[data-testid="generate"]')!.disabled).toBe(true);
    expect(container.textContent).toContain("Missing: 2026-10-28");
    await act(async () => { inputs()[1].value = "afterHistory"; inputs()[1].dispatchEvent(new Event("change", { bubbles: true })); });
    expect(inputs().map(input => input.value)).toEqual(["afterHistory", "afterHistory"]);
    expect(container.querySelector<HTMLButtonElement>('[data-testid="generate"]')!.disabled).toBe(false);
    expect(container.textContent).toContain("2026-10-28 · D12/13");
    expect(container.textContent).toContain("Calendar target: 2026-10-30");
    expect(container.textContent).toContain("On · exact 8-number bucket constraint");
    expect(container.textContent).toContain("retrospective testing");
    await act(async () => { inputs()[0].value = "calendar"; inputs()[0].dispatchEvent(new Event("change", { bubbles: true })); });
    expect(inputs().map(input => input.value)).toEqual(["calendar", "calendar"]);
    expect(container.querySelector<HTMLButtonElement>('[data-testid="generate"]')!.disabled).toBe(true);
  });

  it("locks target changes while busy and discloses a missing experiment anchor", async () => {
    const onChange = vi.fn();
    await mount(React.createElement(MonthlyOriginTargetControls, {
      planning: resolveMonthlyOriginPlanning([], calendar, "afterHistory"), onChange, busy: true,
    }));
    expect(container.querySelector<HTMLSelectElement>("select")!.disabled).toBe(true);
    expect(container.querySelector('[role="alert"]')!.textContent).toContain("Calendar target is shown for reference only");
    expect(container.textContent).not.toContain("2026-10-30 · D13/13");
    expect(onChange).not.toHaveBeenCalled();
  });
});
