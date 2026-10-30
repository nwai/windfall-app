import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SupplementaryRoleAudit from "../src/components/SupplementaryRoleAudit";
import * as auditModel from "../src/lib/supplementaryRoleAudit";
import { parseCSVorJSON } from "../src/parseCSVorJSON";
import type { Draw } from "../src/types";
import { getPanelOwnership, panelCanProvideIndependentPortfolioEvidence } from "../src/lib/evidenceFamilyRegistry";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const history = parseCSVorJSON(readFileSync("src/windfall_history_lottolyzer.csv", "utf8")) as Draw[];
let root: Root, container: HTMLDivElement;
const render = (source = history, window = history.slice(0, 13), month = "2026-09") => act(async () => root.render(React.createElement(SupplementaryRoleAudit, { history: source, windowHistory: window, windowLabel: "Custom 13", month })));
const click = (element: HTMLElement) => act(async () => element.click());
beforeEach(() => { container = document.createElement("div"); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });

describe("Supplementary full-field audit UI", () => {
  it("honours explicit navigation even when first mounted lazily, without reopening after an ordinary refresh", async () => {
    const props = { history, windowHistory: history.slice(0, 13), windowLabel: "Custom 13", month: "2026-10", reviewRequest: 1 };
    await act(async () => root.render(React.createElement(SupplementaryRoleAudit, props)));
    expect(container.querySelector(".windfall-inline-card__button")?.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector('[aria-label="Full-field supplementary probe results"]')).not.toBeNull();
    await click(container.querySelector<HTMLButtonElement>(".windfall-inline-card__button")!);
    await act(async () => root.render(React.createElement(SupplementaryRoleAudit, { ...props, windowLabel: "Updated label" })));
    expect(container.querySelector(".windfall-inline-card__button")?.getAttribute("aria-expanded")).toBe("false");
    await act(async () => root.render(React.createElement(SupplementaryRoleAudit, { ...props, reviewRequest: 2 })));
    expect(container.querySelector(".windfall-inline-card__button")?.getAttribute("aria-expanded")).toBe("true");
  });
  it("starts closed, runs only on Review and separates full-field probes from the known-eight task", async () => {
    const spy = vi.spyOn(auditModel, "buildSupplementaryRoleAudit");
    await render(); expect(spy).not.toHaveBeenCalled();
    expect(container.querySelectorAll("table")).toHaveLength(0);
    await click(container.querySelector<HTMLButtonElement>(".windfall-inline-card__button")!);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain("This is not the known-eight Auto supp test");
    expect(container.textContent).toContain("1/990"); expect(container.textContent).toContain("1/28");
    expect(container.textContent).toContain("combinatorial expectations, not simulated results");
    expect(container.textContent).toContain("Nothing here excludes a number");
    expect(container.querySelectorAll('[aria-label="Full-field supplementary probe results"] tbody tr')).toHaveLength(6);
    expect(container.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);
  });

  it("filters actual target scopes without rerunning the history protocol or optimising a lookback", async () => {
    const spy = vi.spyOn(auditModel, "buildSupplementaryRoleAudit");
    await render(); await click(container.querySelector<HTMLButtonElement>(".windfall-inline-card__button")!);
    const select = container.querySelector<HTMLSelectElement>("select")!;
    await act(async () => { select.value = "window"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(container.textContent).toContain("Actual WFMQYH targets: Custom 13");
    expect(container.textContent).toContain("Exploratory scope only"); expect(spy).toHaveBeenCalledTimes(1);
    await act(async () => { select.value = "month"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(container.textContent).toContain("Target month 2026-09");
    await render(history, history.slice(0, 13), "2026-10");
    expect(container.textContent).toContain("Target month 2026-10"); expect(spy).toHaveBeenCalledTimes(1);
    await render(history, [], "2026-10");
    await act(async () => { select.value = "window"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(container.textContent).toContain("No eligible real targets in this scope");
  });

  it("shows unavailable values for missing history instead of dummy observations or pairs", async () => {
    await render([], [], ""); await click(container.querySelector<HTMLButtonElement>(".windfall-inline-card__button")!);
    expect(container.textContent).toContain("No eligible real targets");
    expect(container.textContent).toContain("no pair was substituted");
    expect(container.querySelectorAll(".supp-role-current li")).toHaveLength(0);
    const row = container.querySelector('[aria-label="Full-field supplementary probe results"] tbody tr')!;
    expect(row.textContent).toContain("Insufficient evidence");
    expect(row.querySelectorAll("td")[1].textContent).toContain("-");
  });

  it("has one observe-only owner, accessible help and a separate shortcut from the DGA audit", () => {
    expect(getPanelOwnership("supplementary-role-audit")).toMatchObject({ currentHome: "signals", primaryFamily: "frequency-recency", role: "consumer", allowedUse: "observe-only" });
    expect(panelCanProvideIndependentPortfolioEvidence("supplementary-role-audit")).toBe(false);
    const app = readFileSync("src/App.tsx", "utf8");
    expect(app).toContain("onReviewFullFieldAudit={handleViewSupplementaryRoleAudit}");
    expect(readFileSync("src/components/SupplementaryAppearancePanel.tsx", "utf8")).toContain("<SupplementaryRoleAudit");
    expect(readFileSync("public/user-manual.html", "utf8")).toContain('id="supplementary-role-audit"');
  });
});
