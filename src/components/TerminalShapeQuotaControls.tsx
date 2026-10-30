import React from "react";
import type { GeneratedCompositionSnapshot } from "../lib/generatedComposition";
import { HigButton, HigField, InfoHelp } from "./shared/HigControls";
import { buildTerminalShapeQuotas, terminalShapeSelectionError, terminalShapeShares, terminalShapeSelectionModeLabel, type TerminalShapeSelectionMode, type TerminalShapeQuotaOptions } from "../lib/terminalShapeQuotas";
import "./TerminalShapeQuotaControls.css";

interface Props {
  options: TerminalShapeQuotaOptions;
  requested: number;
  bypassed: boolean;
  outputSnapshot?: GeneratedCompositionSnapshot | null;
  onEnabledChange: (enabled: boolean) => void;
  onSelectionChange: (shapes: string[]) => void;
  onAllocationBasisChange?: (basis: "history" | "equal") => void;
  onSelectionModeChange?: (mode: TerminalShapeSelectionMode) => void;
  onEditIndependently?: () => void;
  busy?: boolean;
  compatibleShapes?: string[];
  linkedEvidence?: { sourceDraws: number; matchingDraws: number; selectionError?: string | null };
}

export default function TerminalShapeQuotaControls({ options, requested, bypassed, onEnabledChange, onSelectionChange, onAllocationBasisChange, onSelectionModeChange, onEditIndependently, busy = false, compatibleShapes, linkedEvidence, outputSnapshot }: Props) {
  const observed = options.shapeOptions.filter((item) => item.count > 0).map((item) => item.shape);
  const unseen = options.shapeOptions.filter(item => item.count === 0).map(item => item.shape);
  const mode = options.selectionMode ?? "custom";
  const includesUnseen = options.selectedShapes.some(shape => unseen.includes(shape));
  const readOnly = !!linkedEvidence || busy;
  const sourceDraws = options.shapeOptions.reduce((sum, item) => sum + item.count, 0);
  const quotas = buildTerminalShapeQuotas(requested, options), shares = terminalShapeShares(options);
  const zeroTargets = Object.values(quotas).filter(count => count === 0).length;
  const error = options.enabled ? terminalShapeSelectionError(options) : null;
  const rows = [...options.shapeOptions].sort((a, b) => b.count - a.count);
  const incompatible = compatibleShapes ? options.selectedShapes.filter(shape => !compatibleShapes.includes(shape)) : [];
  const toggle = (shape: string) => onSelectionChange(options.selectedShapes.includes(shape)
    ? options.selectedShapes.filter((item) => item !== shape) : [...options.selectedShapes, shape]);
  return <section id="windfall-terminal-shape-quotas" className="terminal-shape-quotas" aria-labelledby="terminal-shape-quota-heading" tabIndex={-1}>
    <div className="terminal-shape-quotas__heading">
      <h3 id="terminal-shape-quota-heading">Terminal Repetition Shapes</h3>
      <InfoHelp label="About terminal repetition shapes">
        <span>A shape counts how often each terminal digit appears across all six mains and two supplementary numbers.</span>
        <span className="terminal-shape-quotas__help-example">
          <strong>Example: 2+2+1+1+1+1</strong><br />
          Numbers: <strong>2, 12, 7, 17, 21, 33, 34, 40</strong>.<br />
          2 and 12 both end in 2; 7 and 17 both end in 7. These make the two 2s in the shape.<br />
          21, 33, 34 and 40 end in 1, 3, 4 and 0, each appearing once. These make the four 1s.<br />
          Example only, not a recorded draw.
        </span>
        <span>The shape does not specify which digits to use or require consecutive numbers. Selected observed shapes share 100% of candidates using real WFMQYH counts, not winning probabilities.</span>
        <span>All observed and All not seen track the active valid real WFMQYH window. Not seen does not mean impossible or absent from all history. All not seen uses equal manual shares. Custom accepts any mix of the 18 shapes; if any selected shape has zero source observations, every selected shape receives an equal manual share. Historical counts and Source % never change to justify a choice.</span>
        <span>Editing a row or pressing Clear switches to Custom. Custom choices are retained while switching between the two automatic groups. Choosing a group does not enable generation by itself; Use terminal shape quotas remains the On/Off control.</span>
        <span>When linked to exact runs, the counts and shares use only matching real draws. Allocate mode matches any selected run; Require all matches every selected run. Each draw is counted once. Unlink in the Terminal Composition Plan to restore your independent shape settings.</span>
      </InfoHelp>
    </div>
    <div className="terminal-shape-quotas__toolbar">
      <label className="terminal-shape-quotas__toggle"><input type="checkbox" checked={options.enabled}
        disabled={readOnly}
        onChange={(event) => onEnabledChange(event.target.checked)} />Use terminal shape quotas</label>
      <HigField label="Shape selection"><select aria-label="Terminal shape selection" value={linkedEvidence ? "linked" : mode} disabled={readOnly || !onSelectionModeChange}
        onChange={event => onSelectionModeChange?.(event.target.value as TerminalShapeSelectionMode)}>
        {linkedEvidence ? <option value="linked">Linked to selected runs</option> : <>
          <option value="observed">All observed ({observed.length})</option>
          <option value="unseen">All not seen ({unseen.length})</option>
          <option value="custom">Custom</option>
        </>}
      </select></HigField>
      {onAllocationBasisChange && !linkedEvidence && mode === "custom" && <HigField label="Shape shares"><select aria-label="Terminal shape allocation shares" value={options.allocationBasis ?? "history"} disabled={busy}
        onChange={event => onAllocationBasisChange(event.target.value as "history" | "equal")}>
        <option value="history" disabled={includesUnseen}>WFMQYH counts</option><option value="equal">Equal manual shares</option>
      </select></HigField>}
      <HigButton size="compact" disabled={readOnly || !options.selectedShapes.length} onClick={() => onSelectionChange([])}>Clear</HigButton>
      {linkedEvidence && onEditIndependently && <HigButton size="compact" disabled={busy} onClick={onEditIndependently}>Edit shapes independently</HigButton>}
      {compatibleShapes && !linkedEvidence && <HigButton size="compact" disabled={busy || !compatibleShapes.length} onClick={() => onSelectionChange(compatibleShapes)}>Select compatible shapes</HigButton>}
    </div>
    <div className="terminal-shape-quotas__scope">{linkedEvidence
      ? linkedEvidence.selectionError ? `Historical associations not evaluated: correct the run selection first. Source contains ${linkedEvidence.sourceDraws} valid real WFMQYH draws.`
        : `Linked to selected runs · ${observed.length} shapes observed across ${linkedEvidence.matchingDraws} matching draws (${linkedEvidence.sourceDraws} valid real WFMQYH draws inspected). Turn off linking in the Terminal Composition Plan to edit shapes independently.`
      : `${sourceDraws} valid eight-number real WFMQYH draws · ${observed.length}/18 shapes observed · ${terminalShapeSelectionModeLabel(mode)}`}</div>
    {!linkedEvidence && mode !== "custom" && <div className="terminal-shape-quotas__scope">{mode === "observed"
      ? "All shapes with positive source counts; allocation follows their measured WFMQYH counts. This group updates when history or WFMQYH changes."
      : "All shapes with zero source counts in this WFMQYH window; allocation is equal and user-defined, not historical support. This group updates when history or WFMQYH changes."}</div>}
    {!linkedEvidence && mode === "custom" && includesUnseen && <div className="terminal-shape-quotas__scope">Custom includes shapes not seen in WFMQYH. Equal manual shares apply to every selected shape; historical count shares are unavailable for this mix.</div>}
    {compatibleShapes && <div className="terminal-shape-quotas__scope">{compatibleShapes.length} shapes fit the selected runs, odd/even choices, eligible numbers, forced inclusions and monthly minimums. This checks structural fit, not the full quota allocation or every generator filter.</div>}
    {options.enabled && !linkedEvidence && incompatible.length > 0 && <div className="terminal-shape-quotas__status" role="alert">Selected shapes cannot fit those composition rules: {incompatible.join("; ")}. Remove them, select compatible shapes, or choose Any compatible shape in the plan.</div>}
    <div className="terminal-shape-quotas__scroll" tabIndex={0} role="region" aria-label="Terminal repetition shape quotas">
      <table>
        <thead><tr><th scope="col">Use</th><th scope="col">Shape</th><th scope="col">Draws</th><th scope="col">Source %</th><th scope="col">Active %</th><th scope="col">Target</th>{compatibleShapes && <th scope="col">Choice check</th>}{outputSnapshot && <th scope="col">Last RwR45 rows</th>}</tr></thead>
        <tbody>{rows.map((item) => <tr key={item.shape} data-selected={options.selectedShapes.includes(item.shape)}>
          <td><label className="terminal-shape-quotas__selection"><input type="checkbox" aria-label={`${item.shape} terminal shape`}
            checked={options.selectedShapes.includes(item.shape)} disabled={readOnly || (!!compatibleShapes && !compatibleShapes.includes(item.shape) && !options.selectedShapes.includes(item.shape))}
            aria-describedby={compatibleShapes ? `terminal-shape-choice-${item.shape}` : undefined}
            onChange={() => toggle(item.shape)} /></label></td>
          <th scope="row">{item.shape}{!item.count && !linkedEvidence?.selectionError && <small>{linkedEvidence ? "Not observed in linked sample" : "Not observed in WFMQYH"}</small>}</th>
          <td>{linkedEvidence?.selectionError ? "\u2014" : item.count}</td><td>{linkedEvidence?.selectionError ? "\u2014" : `${item.percent.toFixed(1)}%`}</td>
          <td>{!bypassed && options.enabled && item.shape in shares ? `${shares[item.shape].toFixed(1)}%` : "—"}</td>
          <td>{!bypassed && options.enabled && item.shape in quotas ? `${quotas[item.shape]}/${requested}` : "—"}</td>
          {compatibleShapes && <td id={`terminal-shape-choice-${item.shape}`} className="terminal-shape-quotas__choice">{compatibleShapes.includes(item.shape) ? "Fits composition checks" : "Cannot fit current runs / ratios / number rules"}</td>}
          {outputSnapshot && <td>{outputSnapshot.rows.length ? `${outputSnapshot.shapeCounts[item.shape] ?? 0}/${outputSnapshot.rows.length}` : "—"}</td>}
        </tr>)}</tbody>
      </table>
    </div>
    {outputSnapshot && <div className="terminal-shape-quotas__scope">Last RwR45 rows have each shape. {outputSnapshot.context}. Observed output only; selections unchanged.</div>}
    <div className="terminal-shape-quotas__status" aria-live="polite">
      {bypassed ? "RwR45 / PNUaRW45 bypasses terminal shape quotas."
        : error ? <span role="alert">{error}. {linkedEvidence
          ? "Turn off historical shape linking in the Terminal Composition Plan, or choose Edit shapes independently to use your own shape selections."
          : "Choose All observed, All not seen, or select your own shapes in Custom."}</span>
        : options.enabled ? "ON · Selected shapes rebalance to 100%. Odd/even and terminal quotas are allocated jointly; shortfalls are reported, never relaxed."
        : "OFF · No terminal shape quota affects generation."}
    </div>
    {options.allocationBasis === "equal" && <div className="terminal-shape-quotas__scope">Equal manual shape shares are a testing plan, not historical support. Draws and Source % remain measured history.</div>}
    {!bypassed && options.enabled && !error && zeroTargets > 0 && <div className="terminal-shape-quotas__scope">{zeroTargets} selected shapes have a zero-row target at Count {requested}. Targets use whole candidates; increase Count for broader coverage.</div>}
  </section>;
}
