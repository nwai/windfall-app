import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import React, { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import TerminalCompositionPlanner, { type TerminalPlanIntent, type TerminalPlanShapeMode } from "../src/components/TerminalCompositionPlanner";
import TerminalRunQuotaControls from "../src/components/TerminalRunQuotaControls";
import TerminalShapeQuotaControls from "../src/components/TerminalShapeQuotaControls";
import { terminalCompositionPreview } from "../src/lib/terminalCompositionPlanner";
import { linkedTerminalShapeEvidence, terminalRunEvidence, type TerminalRunRuleOptions } from "../src/lib/terminalDigitRuns";
import { buildTerminalShapeOptions, type TerminalShapeQuotaOptions } from "../src/lib/terminalShapeQuotas";
import { analyzeGenerationPreflight } from "../src/lib/generationPreflight";
import { useTerminalSimpleSetup } from "../src/hooks/useTerminalSimpleSetup";

const all = Array.from({ length: 45 }, (_, i) => i + 1);
const excluded = all.filter(n => n % 10 === 2 || n % 10 === 3);
const context = { available: all.filter(n => !excluded.includes(n)), forced: [] };
const monthly = { buckets: null, counts: { undrawn: 0, times1: 0, times2: 0, times3: 0, times4: 0, times5: 0, times6: 0, times7: 0, times8: 0 } };
const runOptions = terminalRunEvidence([]).options;
let container: HTMLDivElement, root: Root | undefined;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; container?.remove(); });

function Harness() {
  const [runs, setRuns] = useState<TerminalRunRuleOptions>({ enabled: true, mode: "requireAll", selectedRuns: ["1-2-3", "4-5", "6-7"], runOptions });
  const [linked, setLinked] = useState(true);
  const [shapeEnabled, setShapeEnabled] = useState(false);
  const [selectedShapes, setSelectedShapes] = useState<string[]>([]);
  const ratios = ["4:4", "3:5"];
  const link = linked && runs.enabled ? linkedTerminalShapeEvidence([], runs) : undefined;
  const shapes: TerminalShapeQuotaOptions = { enabled: !!link || shapeEnabled, selectedShapes: link?.selectedShapes ?? selectedShapes,
    shapeOptions: link?.shapeOptions ?? buildTerminalShapeOptions([]), sourceError: link?.error, allocationBasis: link ? "history" : "equal" };
  const simpleSetup = useTerminalSimpleSetup({
    manualRunMode: runs.mode, manualSelectedRuns: runs.selectedRuns, useAllObservedRuns: !!runs.useAllObservedRuns,
    manualAllocationBasis: runs.allocationBasis ?? "history", shapeLinkEnabled: linked, independentShapesEnabled: shapeEnabled,
    runRulesEnabled: runs.enabled, selectedShapes, shapeSelectionMode: "custom", shapeAllocationBasis: "equal",
  }, settings => {
    setRuns(old => ({ ...old, mode: settings.manualRunMode, selectedRuns: settings.manualSelectedRuns,
      useAllObservedRuns: settings.useAllObservedRuns, allocationBasis: settings.manualAllocationBasis }));
    setLinked(settings.shapeLinkEnabled); setShapeEnabled(settings.independentShapesEnabled);
  });
  const preview = runs.enabled && runs.selectedRuns.length ? terminalCompositionPreview(runs, context.available, context.forced, monthly) : null;
  const compatibleShapes = preview && !preview.error ? [...new Set(preview.cells.filter(cell => ratios.includes(cell.ratio)).map(cell => cell.shape))] : undefined;
  const preflight = analyzeGenerationPreflight({ mode: "standard", requested: 6, forcedNumbers: [], excludedNumbers: excluded,
    ratios, ratioOptions: ratios.map(ratio => ({ ratio, count: 1 })), shapes, runs });
  const changeShapes = (mode: TerminalPlanShapeMode) => { setLinked(mode === "linked"); setShapeEnabled(mode === "independent"); };
  return React.createElement(React.Fragment, null,
    React.createElement(TerminalCompositionPlanner, { runs, shapes, linked, bypassed: false, ...context, monthly, selectedRatios: ratios, observedRatios: ratios,
      preview, blockers: preflight.blockers,
      onEnabledChange: enabled => setRuns(old => ({ ...old, enabled })),
      onIntentChange: (intent: TerminalPlanIntent) => setRuns(old => ({ ...old, mode: intent === "together" ? "requireAll" : "allocation", allocationBasis: intent === "history" ? "history" : "equal" })),
      onShapeModeChange: changeShapes, onRunsChange: selectedRuns => setRuns(old => ({ ...old, selectedRuns })), onRatiosChange: () => {},
      simpleSetup: { active: simpleSetup.active, canUndo: simpleSetup.canUndo, status: simpleSetup.status,
        onApply: () => simpleSetup.apply(runs.selectedRuns), onUndo: simpleSetup.undo },
    }),
    React.createElement(TerminalRunQuotaControls, { options: runs, sourceDraws: 0, requested: 6, bypassed: false, plannerManaged: true,
      choiceContext: context, onAllObservedChange: () => {}, onChange: next => setRuns(old => ({ ...old, ...next })),
    }),
    React.createElement(TerminalShapeQuotaControls, { options: shapes, requested: 6, bypassed: false, compatibleShapes, linkedEvidence: link,
      onEnabledChange: setShapeEnabled, onSelectionChange: setSelectedShapes, onEditIndependently: () => setLinked(false),
    }),
    React.createElement("button", { disabled: !!preflight.blockers.length, "data-testid": "generate" }, "Generate"),
    React.createElement("output", { "data-testid": "exclusions" }, excluded.join(",")),
  );
}

async function mount() {
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
  await act(async () => root!.render(React.createElement(Harness)));
}
const button = (label: string) => [...container.querySelectorAll("button")].find(n => n.textContent?.startsWith(label))!;
const run = (key: string) => container.querySelector<HTMLInputElement>(`input[aria-label="${key} exact terminal run"]`)!;

describe("simple terminal composition flow", () => {
  it("repairs only the named terminal choices, preserves exclusions, and reports the remaining cause", async () => {
    await mount();
    expect(container.querySelector<HTMLButtonElement>('[data-testid="generate"]')!.disabled).toBe(true);
    expect(container.textContent).toContain("Historical associations not evaluated");
    expect(container.querySelector('#windfall-terminal-shape-quotas tbody tr')!.textContent).not.toContain("Not observed in linked sample");
    expect(container.querySelectorAll('#windfall-terminal-shape-quotas tbody tr:first-child td')[1].textContent).toBe("\u2014");
    await act(async () => button("Apply simple setup").click());
    expect(container.querySelector<HTMLSelectElement>('[aria-label="Terminal composition plan"]')!.value).toBe("alternatives");
    expect(container.querySelector<HTMLSelectElement>('[aria-label="Terminal plan shapes"]')!.value).toBe("any");
    expect(run("1-2-3").checked).toBe(true);
    expect(container.querySelector<HTMLButtonElement>('[data-testid="generate"]')!.disabled).toBe(true);
    await act(async () => button("Remove runs blocked by number rules:").click());
    expect(run("1-2-3").checked).toBe(false); expect(run("1-2-3").disabled).toBe(true);
    expect(run("4-5").checked).toBe(true); expect(run("6-7").checked).toBe(true);
    expect(container.querySelector<HTMLButtonElement>('[data-testid="generate"]')!.disabled).toBe(false);
    expect(container.querySelector('[data-testid="exclusions"]')!.textContent).toBe(excluded.join(","));
    expect(run("6-7").closest("tr")?.textContent).toContain("Not observed");
    expect(run("6-7").closest("tr")?.textContent).toContain("3/6");
  });

  it("prevents a new touching run in together mode, but keeps saved conflicting choices removable", async () => {
    await mount();
    expect(run("7-8").disabled).toBe(true);
    expect(run("4-5").disabled).toBe(false);
    await act(async () => run("4-5").click());
    expect(run("4-5").checked).toBe(false);
    await act(async () => button("Apply simple setup").click());
    expect(run("7-8").disabled).toBe(false);
    expect(run("4-5").disabled).toBe(false);
  });

  it("offers compatible manual shapes without manufacturing observations", async () => {
    await mount();
    await act(async () => button("Apply simple setup").click());
    await act(async () => button("Remove runs blocked by number rules:").click());
    await act(async () => button("Select compatible shapes").click());
    const chosen = [...container.querySelectorAll<HTMLInputElement>('#windfall-terminal-shape-quotas tbody input:checked')];
    expect(chosen.length).toBeGreaterThan(0);
    expect(chosen.every(input => input.closest("tr")!.textContent!.includes("Not observed in WFMQYH"))).toBe(true);
    expect(container.querySelector<HTMLInputElement>('input[aria-label="1+1+1+1+1+1+1+1 terminal shape"]')!.disabled).toBe(true);
    const shapePanel = container.querySelector('#windfall-terminal-shape-quotas')!;
    await act(async () => [...shapePanel.querySelectorAll("button")].find(n => n.textContent === "Clear")!.click());
    await act(async () => container.querySelector<HTMLInputElement>('input[aria-label="2+2+1+1+1+1 terminal shape"]')!.click());
    await act(async () => shapePanel.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
    expect(shapePanel.textContent).toContain("Equal manual shape shares");
    expect(container.querySelector<HTMLButtonElement>('[data-testid="generate"]')!.disabled).toBe(false);
  });

  it("offers a real undo while Apply is disabled, restoring the previous terminal plan", async () => {
    await mount();
    expect(container.textContent).not.toContain("Undo simple setup");
    await act(async () => button("Apply simple setup").click());
    expect(button("Apply simple setup").disabled).toBe(true);
    expect(button("Undo simple setup").disabled).toBe(false);
    expect(container.textContent).toContain("Simple setup applied.");
    await act(async () => button("Undo simple setup").click());
    expect(container.querySelector<HTMLSelectElement>('[aria-label="Terminal composition plan"]')!.value).toBe("together");
    expect(container.querySelector<HTMLSelectElement>('[aria-label="Terminal plan shapes"]')!.value).toBe("linked");
    expect(run("1-2-3").checked).toBe(true); expect(run("4-5").checked).toBe(true); expect(run("6-7").checked).toBe(true);
    expect(button("Apply simple setup").disabled).toBe(false);
    expect(container.textContent).not.toContain("Undo simple setup");
    expect(container.textContent).toContain("Previous terminal setup restored.");
    expect(container.querySelector('[data-testid="exclusions"]')!.textContent).toBe(excluded.join(","));
  });

  it("clears Undo after another terminal edit rather than overwriting that edit", async () => {
    await mount();
    await act(async () => button("Apply simple setup").click());
    const plan = container.querySelector<HTMLSelectElement>('[aria-label="Terminal composition plan"]')!;
    await act(async () => { plan.value = "history"; plan.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(plan.value).toBe("history");
    expect(container.textContent).not.toContain("Undo simple setup");
    expect(container.textContent).toContain("Undo cleared after further terminal changes.");
    expect(button("Apply simple setup").disabled).toBe(false);
  });
});

function DefaultsHarness() {
  // Mirrors the app's startup state for this panel: allocation plan, equal shares,
  // no all-observed mode, and both shape rules off.
  const [runs, setRuns] = useState<TerminalRunRuleOptions>({ enabled: false, mode: "allocation", allocationBasis: "equal", selectedRuns: [], runOptions });
  const [linked, setLinked] = useState(false);
  const [shapeEnabled, setShapeEnabled] = useState(false);
  const shapes: TerminalShapeQuotaOptions = { enabled: shapeEnabled, selectedShapes: [], shapeOptions: buildTerminalShapeOptions([]), allocationBasis: "equal" };
  const simpleSetup = useTerminalSimpleSetup({
    manualRunMode: runs.mode, manualSelectedRuns: runs.selectedRuns, useAllObservedRuns: !!runs.useAllObservedRuns,
    manualAllocationBasis: runs.allocationBasis ?? "equal", shapeLinkEnabled: linked, independentShapesEnabled: shapeEnabled,
    runRulesEnabled: runs.enabled, selectedShapes: [], shapeSelectionMode: "custom", shapeAllocationBasis: "equal",
  }, settings => {
    setRuns(old => ({ ...old, mode: settings.manualRunMode, selectedRuns: settings.manualSelectedRuns,
      useAllObservedRuns: settings.useAllObservedRuns, allocationBasis: settings.manualAllocationBasis }));
    setLinked(settings.shapeLinkEnabled); setShapeEnabled(settings.independentShapesEnabled);
  });
  return React.createElement(TerminalCompositionPlanner, { runs, shapes, linked, bypassed: false, ...context, monthly,
    selectedRatios: [], observedRatios: [], preview: null, blockers: [],
    onEnabledChange: enabled => setRuns(old => ({ ...old, enabled })),
    onIntentChange: (intent: TerminalPlanIntent) => setRuns(old => ({ ...old, mode: intent === "together" ? "requireAll" : "allocation", allocationBasis: intent === "history" ? "history" : "equal" })),
    onShapeModeChange: (mode: TerminalPlanShapeMode) => { setLinked(mode === "linked"); setShapeEnabled(mode === "independent"); },
    onRunsChange: selectedRuns => setRuns(old => ({ ...old, selectedRuns })), onRatiosChange: () => {},
    simpleSetup: { active: simpleSetup.active, canUndo: simpleSetup.canUndo, status: simpleSetup.status,
      onApply: () => simpleSetup.apply(runs.selectedRuns), onUndo: simpleSetup.undo },
  });
}

describe("simple setup at the app's startup settings", () => {
  it("explains why Apply is inert instead of leaving a dead button", async () => {
    container = document.createElement("div"); document.body.append(container); root = createRoot(container);
    await act(async () => root!.render(React.createElement(DefaultsHarness)));
    const apply = button("Apply simple setup");
    // Inert is correct here: the five settings Apply would write are already in place.
    expect(apply.disabled).toBe(true);
    const reason = apply.getAttribute("title") ?? "";
    expect(reason).toContain("nothing to apply");
    expect(reason).toContain("Use chosen runs");
    expect(reason).toContain("Shape matching");
    expect(reason).toContain("Use all observed runs");
    expect(container.querySelector('[role="status"]')!.textContent).toContain("Apply has nothing to change");
    // Changing one of the named settings is what releases it.
    const plan = container.querySelector<HTMLSelectElement>('[aria-label="Terminal composition plan"]')!;
    await act(async () => { plan.value = "history"; plan.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(button("Apply simple setup").disabled).toBe(false);
    expect(button("Apply simple setup").getAttribute("title")).toBe(null);
  });

  it("keeps the help badge out of the row's flexible-text rule so it stays circular", async () => {
    const css = readFileSync(resolve(process.cwd(), "src/components/TerminalCompositionPlanner.css"), "utf8");
    // A bare `span` selector here outranks .windfall-help-mark's own `flex: none`,
    // which stretched the 24px round badge into an oval.
    expect(css).not.toMatch(/\.terminal-composition-planner__simple\s+span\s*\{/);
    expect(css).toContain(".terminal-composition-planner__simple-note { flex: 1 1 280px; }");
    container = document.createElement("div"); document.body.append(container); root = createRoot(container);
    await act(async () => root!.render(React.createElement(DefaultsHarness)));
    const row = container.querySelector(".terminal-composition-planner__simple")!;
    expect(row.querySelector(".terminal-composition-planner__simple-note")).not.toBe(null);
    const marks = [...row.querySelectorAll(".windfall-help-mark")];
    expect(marks.length).toBeGreaterThan(0);
    expect(marks.every(mark => !mark.classList.contains("terminal-composition-planner__simple-note"))).toBe(true);
  });
});
