import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import MonthlyBucketOriginProfile from "../src/components/MonthlyBucketOriginProfile";
import { analyzeMonthlyBucketOriginProfile, matchesMonthlyOriginMix, originCountsToConstraints } from "../src/lib/monthlyBucketOriginProfile";
import { parseCSVorJSON } from "../src/parseCSVorJSON";
import { generateCandidates } from "../src/generateCandidates";
import { seededRandom } from "../src/lib/settingsTransparency";
import type { Draw, Knobs } from "../src/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const history = parseCSVorJSON(readFileSync("src/windfall_history_lottolyzer.csv", "utf8")) as Draw[];
const profile = analyzeMonthlyBucketOriginProfile(history, { targetDrawDate: "2026-10-05", targetMonthLabel: "2026-10", targetDrawOrdinal: 2, targetMonthExpectedDrawCount: 13 });
let root: Root | undefined, container: HTMLDivElement;
afterEach(async () => { await act(async () => root?.unmount()); container?.remove(); vi.restoreAllMocks(); });
const change = async (select: HTMLSelectElement, value: string) => act(async () => { select.value = value; select.dispatchEvent(new Event("change", { bubbles: true })); });

describe("Monthly Bucket Origin Profile controls", () => {
  it("keeps inspection independent from its explicit default-off generation control", async () => {
    const enable = vi.fn(), scope = vi.fn();
    container = document.createElement("div"); document.body.append(container); root = createRoot(container);
    await act(async () => root!.render(React.createElement(MonthlyBucketOriginProfile, { profile, enabled: false, onEnabledChange: enable, onScopeChange: scope })));
    const select = [...container.querySelectorAll("select")];
    const boxes = [...container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
    expect(boxes[1].checked).toBe(false);
    expect(container.textContent).toContain("Off · inspection only");
    expect(container.textContent).toContain("Undrawn 6 · 1x 2");
    expect(container.querySelectorAll("tbody tr")).toHaveLength(13);
    await change(select[1], "after");
    expect(container.querySelector("tbody tr")?.textContent).toContain("37");
    await act(async () => boxes[0].click());
    expect(container.querySelectorAll("tbody tr")).toHaveLength(27);
    expect(container.textContent).toContain("5 · thin");
    expect(enable).not.toHaveBeenCalled(); expect(scope).not.toHaveBeenCalled();
    await change(select[0], "14"); expect(scope).toHaveBeenCalledWith(14);
    await act(async () => boxes[1].click()); expect(enable).toHaveBeenCalledWith(true);
  });

  it("reports an enabled conflict without replacing the selected recipe", async () => {
    container = document.createElement("div"); document.body.append(container); root = createRoot(container);
    await act(async () => root!.render(React.createElement(MonthlyBucketOriginProfile, {
      profile, enabled: true, onEnabledChange: vi.fn(), onScopeChange: vi.fn(), generationError: "Forced numbers exceed bucket slots", busy: true,
    })));
    expect(container.querySelector('[role="alert"]')?.textContent).toBe("Forced numbers exceed bucket slots");
    expect(container.textContent).toContain("Undrawn 6 · 1x 2");
    expect(container.textContent).toContain("On · exact 8-number bucket constraint");
    expect(container.querySelector<HTMLSelectElement>("select")!.disabled).toBe(true);
    expect(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[1].disabled).toBe(true);
  });

  it("passes the exact historical whole mix through the existing standard generation engine", () => {
    const knobs: Knobs = { enableSDE1: false, enableHC3: false, enableOGA: false, enableGPWF: false, enableEntropy: false, enableHamming: false, enableJaccard: false,
      F: 0, M: 0, Q: 0, Y: 0, Historical_Weight: 0, gpwf_window_size: 0, gpwf_bias_factor: 0, gpwf_floor: 0, gpwf_scale_multiplier: 0, lambda: 0, octagonal_top: 9, exact_set_override: false, hamming_relax: false, gpwf_targeted_mode: false };
    const args: Parameters<typeof generateCandidates> = [12, [], knobs, () => undefined, [], [], false, 0, [], [], [], undefined, 0, 0, 1, 0];
    // Monthly Origin replays a whole eight-number historical mix, so it fills all eight slots.
    args[38] = { fillScope: "draw" as const, constraints: originCountsToConstraints(profile.targetRow!.recipe.counts), buckets: profile.currentBuckets!, allowShortfall: false };
    args[39] = 1000; args[54] = seededRandom(101);
    const generated = generateCandidates(...args);
    expect(generated.candidates).toHaveLength(12);
    expect(generated.candidates.every(row => matchesMonthlyOriginMix(profile, [...row.main, ...row.supp]))).toBe(true);
    const app = readFileSync("src/App.tsx", "utf8");
    expect(app).toContain("const [monthlyOriginEnabled, setMonthlyOriginEnabled] = useState(false)");
    expect(app).toContain("monthlyOriginControls: { enabled: monthlyOriginEnabled, scope: monthlyOriginScope, targetMode: monthlyOriginTargetMode }");
    expect(app).toContain("monthlyOriginProfile: monthlyOriginRecord");
    expect(app.match(/if \(monthlyConstraintPayload \|\| monthlyOriginEnabled\)/g)).toHaveLength(2);
    // Monthly Origin keeps draw scope while everything else describes the six played numbers.
    expect(app).toContain('fillScope: (monthlyOriginEnabled ? "draw" : "entry") as "draw" | "entry"');
    expect(app).toContain("processedCandidates.filter(candidate => matchesMonthlyOriginMix");
  });
});
