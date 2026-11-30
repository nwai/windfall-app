import React, { useMemo } from "react";
import { HigButton, InfoHelp } from "./shared/HigControls";
import { terminalCompositionPreview } from "../lib/terminalCompositionPlanner";
import { terminalRunAvailabilityError } from "../lib/terminalDigitRuns";
import type { TerminalRunRuleOptions } from "../lib/terminalDigitRuns";
import type { TerminalShapeQuotaOptions } from "../lib/terminalShapeQuotas";
import type { GenerationPreflightIssue } from "../lib/generationPreflight";
import type { MonthlyBucketSets, MonthlyFrequencyConstraints } from "../lib/monthlyDrawSummary";
import type { TerminalSimpleSetupControls } from "../hooks/useTerminalSimpleSetup";
import "./TerminalCompositionPlanner.css";

export type TerminalPlanIntent = "history" | "alternatives" | "together";
export type TerminalPlanShapeMode = "any" | "independent" | "linked";
interface Props {
  runs: TerminalRunRuleOptions; shapes: TerminalShapeQuotaOptions; linked: boolean; bypassed: boolean;
  available: number[]; forced: number[]; selectedRatios: string[]; observedRatios: string[];
  monthly: { counts: MonthlyFrequencyConstraints; buckets: MonthlyBucketSets | null };
  blockers: GenerationPreflightIssue[];
  preview?: ReturnType<typeof terminalCompositionPreview> | null;
  busy?: boolean;
  simpleSetup?: TerminalSimpleSetupControls;
  onEnabledChange: (enabled: boolean) => void;
  onIntentChange: (intent: TerminalPlanIntent) => void;
  onShapeModeChange: (mode: TerminalPlanShapeMode) => void;
  onRunsChange: (runs: string[]) => void;
  onRatiosChange: (ratios: string[]) => void;
}

export default function TerminalCompositionPlanner(props: Props) {
  const { runs, shapes, linked, available, forced, monthly, selectedRatios, observedRatios, bypassed } = props;
  const preview = useMemo(() => props.preview !== undefined ? props.preview : runs.enabled && runs.selectedRuns.length && !bypassed
    ? terminalCompositionPreview(runs, available, forced, monthly) : null, [props.preview, runs, available, forced, monthly, bypassed]);
  const intent: TerminalPlanIntent = runs.mode === "requireAll" ? "together" : runs.allocationBasis === "equal" ? "alternatives" : "history";
  const shapeMode: TerminalPlanShapeMode = linked ? "linked" : shapes.enabled ? "independent" : "any";
  const compatibleObservedRatios = preview?.ratios.filter(ratio => observedRatios.includes(ratio)) ?? [];
  const shapesForSelectedRatios = preview ? [...new Set(preview.cells.filter(cell => !selectedRatios.length || selectedRatios.includes(cell.ratio)).map(cell => cell.shape))] : [];
  const incompatibleRatios = preview && !preview.error ? selectedRatios.filter(ratio => !preview.ratios.includes(ratio)) : [];
  const terminalIssues = props.blockers.filter(issue => ["terminalRuns", "terminalShapes", "ratios", "stageIdm"].includes(issue.target));
  const canMerge = intent === "together" && preview?.mergedRuns.length && preview.mergedRuns.every(run => runs.runOptions.some(row => row.run === run))
    && [...preview.mergedRuns].sort().join("|") !== [...new Set(runs.selectedRuns)].sort().join("|");
  const unavailableRuns = runs.selectedRuns.filter(run => terminalRunAvailabilityError({ ...runs, selectedRuns: [run] }, available, forced));
  return <section className="terminal-composition-planner" aria-labelledby="terminal-composition-plan-heading">
    <div className="terminal-composition-planner__heading">
      <h3 id="terminal-composition-plan-heading">Terminal Composition Plan</h3>
      <InfoHelp label="About the terminal composition plan">
        Spread runs evenly across games gives each chosen run an equal manual share, including runs not seen in WFMQYH. Spread runs using history uses their measured counts. Require every run in each game requires separate exact runs with a missing terminal digit between them. These are construction choices, not win probabilities.
        Shape matching uses either no shape quota, independent shape choices, or historical associations. Missing observations do not mean a structure is impossible; historical shares need evidence, while manual equal shares do not invent evidence.
        Preview checks exact run structure, number availability, forced inclusions and monthly bucket minimums. It is not a complete proof that all generator filters can be satisfied. Repair actions change only the named settings when pressed.
      </InfoHelp>
      <label><input type="checkbox" checked={runs.enabled} disabled={props.busy} onChange={event => props.onEnabledChange(event.target.checked)} />Use terminal run rules</label>
    </div>
    {props.simpleSetup && <div className="terminal-composition-planner__simple">
      <HigButton size="compact" disabled={props.busy || props.simpleSetup.active}
        title={props.simpleSetup.active
          ? "Already set up this way, so there is nothing to apply. It becomes available once you change \u201cUse chosen runs\u201d, \u201cShape matching\u201d or \u201cUse all observed runs\u201d below."
          : undefined}
        onClick={props.simpleSetup.onApply}>Apply simple setup</HigButton>
      {props.simpleSetup.canUndo && <HigButton size="compact" disabled={props.busy} onClick={props.simpleSetup.onUndo}>Undo simple setup</HigButton>}
      <InfoHelp label="About applying and undoing simple setup">
        Apply changes only terminal run allocation, all-observed mode and shape-rule switches. It keeps run choices, odd/even ratios,
        inclusions, exclusions and the run-rule On/Off switch. Undo restores the terminal settings from immediately before Apply,
        including saved manual run choices and paused shape linking. It does not undo other app settings.
        Undo is available until a run/shape quota or linking setting is edited, another setup is loaded, or the page is refreshed.
        Closing this panel does not clear Undo. This is a settings shortcut, not a generator mode or evidence of predictive benefit.
      </InfoHelp>
      {(props.simpleSetup.status || props.simpleSetup.active) && <strong role="status" className="terminal-composition-planner__simple-status">
        {props.simpleSetup.status === "restored" ? "Previous terminal setup restored."
          : props.simpleSetup.status === "invalidated" ? "Undo cleared after further terminal changes."
          : props.simpleSetup.status === "applied" ? "Simple setup applied."
          : "Simple setup is already the current configuration, so Apply has nothing to change."}
      </strong>}
      <span className="terminal-composition-planner__simple-note">Equal run shares across games; any compatible shape. Keeps your run choices, odd/even ratios, inclusions, exclusions and the On/Off switch unchanged.</span>
    </div>}
    <div className="terminal-composition-planner__controls">
      <label>Use chosen runs <select aria-label="Terminal composition plan" value={intent} disabled={props.busy || !!runs.useAllObservedRuns} onChange={event => props.onIntentChange(event.target.value as TerminalPlanIntent)}>
        <option value="alternatives">Spread runs evenly across games</option><option value="history">Spread runs using history</option><option value="together">Require every run in each game</option>
      </select></label>
      <label>Repetition shapes <select aria-label="Terminal plan shapes" value={shapeMode} disabled={props.busy} onChange={event => props.onShapeModeChange(event.target.value as TerminalPlanShapeMode)}>
        <option value="any">Any compatible shape (simplest)</option><option value="independent">Choose shapes myself</option>{linked && <option value="linked">Historical associations (advanced)</option>}
      </select></label>
    </div>
    <p>{bypassed ? "Bypassed by RwR45 / PNUaRW45."
      : !runs.enabled ? "Run rules are off. Independent shape and odd/even settings remain separate."
      : intent === "history" ? "Selected runs receive their relative historical shares. A zero-observed run has no historical share."
      : intent === "alternatives" ? "Selected runs receive equal manual shares. Zero-observed rows keep their genuine zero history counts."
      : "Each candidate must contain every selected separate run. Overlapping or touching runs must be one maximal run."}</p>
    <details className="terminal-composition-planner__advanced">
      <summary><span className="windfall-section__disclosure-button" aria-hidden="true"><span className="windfall-section__disclosure-icon">{"\u25b8"}</span></span>Advanced: historical shape linking{linked ? " (On)" : " (Off)"}</summary>
      <label><input type="checkbox" checked={linked} disabled={props.busy}
        onChange={event => props.onShapeModeChange(event.target.checked ? "linked" : "any")} />Use historical run / shape associations</label>
      <p>Uses only shapes observed with the selected runs in real WFMQYH draws. No matching history blocks this option, even when a combination is structurally possible. Turning it off selects Any compatible shape.</p>
    </details>
    {preview && !preview.error && <div className="terminal-composition-planner__preview" role="status">
      <strong>{shapesForSelectedRatios.length} shapes fit the current runs{selectedRatios.length ? " and selected odd/even ratios" : ""}.</strong>
      <details><summary><span className="windfall-section__disclosure-button" aria-hidden="true"><span className="windfall-section__disclosure-icon">{"\u25b8"}</span></span>View compatible choices</summary>
      <div><strong>Compatible shapes:</strong> {shapesForSelectedRatios.join("; ") || "None under the checked rules"}</div>
      <div><strong>Available odd/even ratios:</strong> {preview.ratios.join(", ") || "None under the checked rules"}</div>
      </details>
      <small>Availability, forced inclusions and current monthly minimums checked. Other hard filters and integer quota shares can still conflict.</small>
    </div>}
    {!bypassed && runs.enabled && terminalIssues.length > 0 && <div className="terminal-composition-planner__attention" role="alert">
      <strong>Plan needs attention</strong>
      <ul>{[...new Set(terminalIssues.map(issue => issue.message))].map(message => <li key={message}>{message}</li>)}</ul>
    </div>}
    <div className="terminal-composition-planner__actions">
      {!!canMerge && <HigButton size="compact" disabled={props.busy} onClick={() => props.onRunsChange(preview!.mergedRuns)}>Merge to {preview!.mergedRuns.join(" + ")}</HigButton>}
      {runs.enabled && unavailableRuns.length > 0 && <HigButton size="compact" disabled={props.busy} onClick={() => props.onRunsChange(runs.selectedRuns.filter(run => !unavailableRuns.includes(run)))}>Remove runs blocked by number rules: {unavailableRuns.join("; ")}</HigButton>}
      {!!incompatibleRatios.length && compatibleObservedRatios.length > 0 && <HigButton size="compact" disabled={props.busy} onClick={() => props.onRatiosChange(compatibleObservedRatios)}>
        Use compatible observed ratios: {compatibleObservedRatios.join(", ")}
      </HigButton>}
      {runs.enabled && linked && !!shapes.sourceError && <HigButton size="compact" disabled={props.busy} onClick={() => props.onShapeModeChange("any")}>Use any compatible shape</HigButton>}
      {runs.enabled && intent === "history" && !!preview?.error && <HigButton size="compact" disabled={props.busy} onClick={() => props.onIntentChange("alternatives")}>Spread runs evenly instead</HigButton>}
    </div>
  </section>;
}
