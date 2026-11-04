import { useEffect, useState } from "react";
import type { TerminalRunRuleOptions } from "../lib/terminalDigitRuns";
import type { TerminalShapeSelectionMode } from "../lib/terminalShapeQuotas";

export interface TerminalSimpleSetupSettings {
  manualRunMode: TerminalRunRuleOptions["mode"];
  manualSelectedRuns: string[];
  useAllObservedRuns: boolean;
  manualAllocationBasis: "history" | "equal";
  shapeLinkEnabled: boolean;
  independentShapesEnabled: boolean;
}

export interface TerminalSimpleSetupState extends TerminalSimpleSetupSettings {
  runRulesEnabled: boolean;
  selectedShapes: string[];
  shapeSelectionMode: TerminalShapeSelectionMode;
  shapeAllocationBasis: "history" | "equal";
}

export type TerminalSimpleSetupStatus = "applied" | "restored" | "invalidated" | null;

export interface TerminalSimpleSetupControls {
  active: boolean;
  canUndo: boolean;
  status: TerminalSimpleSetupStatus;
  onApply: () => void;
  onUndo: () => void;
}

const settingsFromState = (state: TerminalSimpleSetupState): TerminalSimpleSetupSettings => ({
  manualRunMode: state.manualRunMode,
  manualSelectedRuns: [...state.manualSelectedRuns],
  useAllObservedRuns: state.useAllObservedRuns,
  manualAllocationBasis: state.manualAllocationBasis,
  shapeLinkEnabled: state.shapeLinkEnabled,
  independentShapesEnabled: state.independentShapesEnabled,
});

const stateKey = (state: TerminalSimpleSetupState) => JSON.stringify([
  state.manualRunMode, state.manualSelectedRuns, state.useAllObservedRuns, state.manualAllocationBasis,
  state.shapeLinkEnabled, state.independentShapesEnabled, state.runRulesEnabled,
  state.selectedShapes, state.shapeSelectionMode, state.shapeAllocationBasis,
]);

export function useTerminalSimpleSetup(state: TerminalSimpleSetupState, commit: (settings: TerminalSimpleSetupSettings) => void) {
  const [record, setRecord] = useState<{ before: TerminalSimpleSetupSettings; appliedKey: string } | null>(null);
  const [status, setStatus] = useState<TerminalSimpleSetupStatus>(null);
  const currentKey = stateKey(state);
  const active = !state.useAllObservedRuns && state.manualRunMode === "allocation"
    && state.manualAllocationBasis === "equal" && !state.shapeLinkEnabled && !state.independentShapesEnabled;
  const canUndo = record !== null && record.appliedKey === currentKey;

  useEffect(() => {
    if (record && record.appliedKey !== currentKey) {
      setRecord(null);
      setStatus("invalidated");
    }
  }, [currentKey, record]);

  const apply = (visibleRuns: readonly string[]) => {
    if (active) return;
    const next: TerminalSimpleSetupSettings = {
      manualRunMode: "allocation", manualSelectedRuns: [...visibleRuns], useAllObservedRuns: false,
      manualAllocationBasis: "equal", shapeLinkEnabled: false, independentShapesEnabled: false,
    };
    setRecord({ before: settingsFromState(state), appliedKey: stateKey({ ...state, ...next }) });
    setStatus("applied");
    commit(next);
  };
  const undo = () => {
    // Validate again at action time, not only when rendering the button.
    if (!record || record.appliedKey !== currentKey) return;
    const before = { ...record.before, manualSelectedRuns: [...record.before.manualSelectedRuns] };
    setRecord(null);
    setStatus("restored");
    commit(before);
  };
  const clear = () => { setRecord(null); setStatus(null); };

  return { active, canUndo, status, apply, undo, clear };
}
