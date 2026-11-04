import React, { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTerminalSimpleSetup, type TerminalSimpleSetupState } from "../src/hooks/useTerminalSimpleSetup";
import TerminalCompositionPlanner from "../src/components/TerminalCompositionPlanner";
import { renderToStaticMarkup } from "react-dom/server";

const initial: TerminalSimpleSetupState = {
  manualRunMode: "requireAll", manualSelectedRuns: ["1-2-3", "6-7"], useAllObservedRuns: true,
  manualAllocationBasis: "history", shapeLinkEnabled: true, independentShapesEnabled: true,
  runRulesEnabled: false, selectedShapes: ["2+2+1+1+1+1"], shapeSelectionMode: "custom", shapeAllocationBasis: "equal",
};

describe("safe terminal simple-setup undo", () => {
  let container: HTMLDivElement, root: Root, previousAct: unknown;
  let setup: ReturnType<typeof useTerminalSimpleSetup>;
  let state: TerminalSimpleSetupState;
  let change: React.Dispatch<React.SetStateAction<TerminalSimpleSetupState>>;
  let changeUnrelated: React.Dispatch<React.SetStateAction<number>>;
  let unrelated: number;
  const commit = vi.fn();

  async function mount(value = initial) {
    function Harness() {
      [state, change] = useState(value);
      [unrelated, changeUnrelated] = useState(1);
      setup = useTerminalSimpleSetup(state, settings => { commit(settings); change(old => ({ ...old, ...settings })); });
      return React.createElement("output", null, JSON.stringify({ state, unrelated, canUndo: setup.canUndo }));
    }
    await act(async () => root.render(React.createElement(Harness)));
  }
  beforeEach(() => {
    previousAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div"); document.body.append(container); root = createRoot(container); commit.mockClear();
  });
  afterEach(async () => {
    await act(async () => root.unmount()); container.remove();
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = previousAct;
  });

  it("freezes visible all-observed runs and restores the underlying manual choices and paused link exactly", async () => {
    const before = JSON.stringify(initial), visible = ["2-3-4", "7-8-9"];
    await mount();
    await act(async () => setup.apply(visible));
    expect(state.manualSelectedRuns).toEqual(visible);
    expect(state.useAllObservedRuns).toBe(false); expect(state.runRulesEnabled).toBe(false);
    expect(state.independentShapesEnabled).toBe(false); expect(state.shapeLinkEnabled).toBe(false);
    expect(state.selectedShapes).toEqual(initial.selectedShapes);
    expect(setup.canUndo).toBe(true); expect(setup.active).toBe(true);
    await act(async () => setup.undo());
    expect(state).toEqual(initial);
    expect(state.manualSelectedRuns).not.toBe(initial.manualSelectedRuns);
    expect(setup.canUndo).toBe(false); expect(setup.status).toBe("restored");
    expect(JSON.stringify(initial)).toBe(before);
    expect(Object.keys(commit.mock.calls[1][0]).sort()).toEqual([
      "manualRunMode", "manualSelectedRuns", "useAllObservedRuns", "manualAllocationBasis", "shapeLinkEnabled", "independentShapesEnabled",
    ].sort());
  });

  it.each<[keyof TerminalSimpleSetupState, unknown]>([
    ["manualRunMode", "requireAll"], ["manualSelectedRuns", ["4-5-6"]], ["useAllObservedRuns", true],
    ["manualAllocationBasis", "history"], ["shapeLinkEnabled", true], ["independentShapesEnabled", true],
    ["runRulesEnabled", true], ["selectedShapes", ["3+3+1+1"]], ["shapeSelectionMode", "unseen"], ["shapeAllocationBasis", "history"],
  ])("invalidates Undo after a later edit to %s", async (key, value) => {
    await mount(); await act(async () => setup.apply(["2-3-4"]));
    const calls = commit.mock.calls.length;
    await act(async () => change(old => ({ ...old, [key]: value })));
    expect(setup.canUndo).toBe(false); expect(setup.status).toBe("invalidated");
    await act(async () => setup.undo());
    expect(state[key]).toEqual(value); expect(commit).toHaveBeenCalledTimes(calls);
  });

  it("does not revive an old undo when manually returning to simple settings", async () => {
    await mount(); await act(async () => setup.apply(["2-3-4"]));
    await act(async () => change(old => ({ ...old, manualRunMode: "requireAll" })));
    await act(async () => change(old => ({ ...old, manualRunMode: "allocation" })));
    expect(setup.active).toBe(true); expect(setup.canUndo).toBe(false);
  });

  it("leaves unrelated changes intact, and permits a fresh Apply/Undo cycle", async () => {
    await mount(); await act(async () => setup.apply(["2-3-4"]));
    await act(async () => changeUnrelated(8));
    expect(setup.canUndo).toBe(true);
    await act(async () => setup.undo());
    expect(state).toEqual(initial); expect(unrelated).toBe(8);
    await act(async () => setup.apply(["7-8-9"]));
    await act(async () => setup.undo());
    expect(state).toEqual(initial); expect(unrelated).toBe(8);
  });

  it("does not invent a previous setup for an already-simple initial state", async () => {
    await mount({ ...initial, manualRunMode: "allocation", useAllObservedRuns: false, manualAllocationBasis: "equal",
      independentShapesEnabled: false, shapeLinkEnabled: false });
    expect(setup.active).toBe(true); expect(setup.canUndo).toBe(false);
    await act(async () => setup.apply(["2-3-4"]));
    expect(commit).not.toHaveBeenCalled(); expect(setup.canUndo).toBe(false);
  });

  it("permits Apply when historical shape linking is configured but paused", async () => {
    await mount({ ...initial, manualRunMode: "allocation", useAllObservedRuns: false, manualAllocationBasis: "equal",
      independentShapesEnabled: false, shapeLinkEnabled: true, runRulesEnabled: false });
    expect(setup.active).toBe(false);
    await act(async () => setup.apply(["2-3-4"]));
    expect(setup.canUndo).toBe(true); expect(state.runRulesEnabled).toBe(false);
    await act(async () => setup.undo());
    expect(state.shapeLinkEnabled).toBe(true); expect(state.runRulesEnabled).toBe(false);
  });

  it("can clear a pending undo when another preset is loaded, even if the loaded values match", async () => {
    await mount(); await act(async () => setup.apply(["2-3-4"]));
    await act(async () => setup.clear());
    expect(setup.canUndo).toBe(false); expect(setup.status).toBe(null);
    const calls = commit.mock.calls.length;
    await act(async () => setup.undo());
    expect(commit).toHaveBeenCalledTimes(calls);
  });

  it("disables Apply and Undo during generation and wires preset invalidation in App", () => {
    const noop = () => {};
    const markup = renderToStaticMarkup(React.createElement(TerminalCompositionPlanner, {
      runs: { enabled: false, mode: "allocation", allocationBasis: "equal", selectedRuns: [], runOptions: [] },
      shapes: { enabled: false, selectedShapes: [], shapeOptions: [] }, linked: false, bypassed: false, busy: true,
      available: [], forced: [], selectedRatios: [], observedRatios: [], blockers: [],
      monthly: { buckets: null, counts: { undrawn: 0, times1: 0, times2: 0, times3: 0, times4: 0, times5: 0, times6: 0, times7: 0, times8: 0 } },
      simpleSetup: { active: true, canUndo: true, status: "applied", onApply: noop, onUndo: noop },
      onEnabledChange: noop, onIntentChange: noop, onShapeModeChange: noop, onRunsChange: noop, onRatiosChange: noop,
    }));
    const doc = new DOMParser().parseFromString(markup, "text/html");
    expect([...doc.querySelectorAll<HTMLButtonElement>('.terminal-composition-planner__simple button')]
      .filter(button => /^(Apply|Undo) simple setup$/.test(button.textContent!)).every(button => button.disabled)).toBe(true);
    const app = readFileSync("src/App.tsx", "utf8");
    expect(app).toContain("onApply: () => terminalSimpleSetup.apply(selectedTerminalRuns), onUndo: terminalSimpleSetup.undo");
    expect(app).toContain("function applySnapshot(s: AppPresetSnapshot) {\n    terminalSimpleSetup.clear();");
  });
});
