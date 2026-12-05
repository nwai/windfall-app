import React from "react";
import { buildOddEvenRatioActiveShares } from "../lib/oddEvenRatios";
import { terminalShapeShares } from "../lib/terminalShapeQuotas";
import { terminalRunShares } from "../lib/terminalDigitRuns";
import { describePredictorCompositionSelections, type PredictorCompositionInput, type PredictorCompositionPreview, type PredictorCompositionTargets } from "../lib/predictorComposition";
import { InfoHelp } from "./shared/HigControls";

interface Props {
  enabled: boolean; available: boolean; plan: PredictorCompositionPreview | null; error: string | null;
  count: number; running: boolean; onEnabled: (enabled: boolean) => void;
  /** The live selections, so what the checkbox would apply is readable before it is switched on. */
  selections?: PredictorCompositionInput;
}
export function PredictorCompositionControls({ enabled, available, plan, error, count, running, onEnabled, selections }: Props) {
  // Shown whether or not the checkbox is on: the plan only exists once it is, and this is the
  // list the user would otherwise have to remember.
  const constraintRows = describePredictorCompositionSelections(selections);
  const activeFamilies = constraintRows.filter(row => row.applies);
  const shares: PredictorCompositionTargets | null = plan ? { ratios: buildOddEvenRatioActiveShares(plan.settings.ratios, plan.settings.ratioOptions),
    shapes: terminalShapeShares(plan.settings.shapes), runs: terminalRunShares(plan.settings.runs) } : null;
  const groupNames = { ratios: "Odd/even", shapes: "Terminal shape", runs: "Terminal run" };
  const hasTargets = plan && Object.values(plan.four.targets).some(quotas => Object.keys(quotas).length > 0);
  return <fieldset className="windfall-predictor__composition" disabled={running}>
    <legend>Composition constraints</legend>
    <div className="windfall-predictor__composition-heading"><label><input type="checkbox" checked={enabled} disabled={!available} onChange={event => onEnabled(event.target.checked)} />Use current composition constraints</label>
    <InfoHelp label="About Predictor composition and game count">
      Opt-in only: selected odd/even ratios, terminal repetition shapes and exact terminal runs. Shares come from the real WFMQYH composition source, or your explicit equal manual plan. Predictor learning still uses its own current-month context and completed prior months.
      The suggested count is the smallest verified count from 4 to 40 that gives every selected allocation category at least one game. Joint quotas, forced numbers and exclusions are checked together. Percentages use largest-remainder rounding, not exact fractional games. This is a representation check, not an optimal playing count or a predictive advantage.
      A structural check cannot guarantee distinct six-main rows; bounded construction can still fail. No settings are silently relaxed. Suggestions and unplayed controls share the same count and quotas. More games mean broader coverage, not stronger evidence.
    </InfoHelp></div>
    {constraintRows.length ? <div className="windfall-predictor__composition-selections" aria-label="Composition constraints currently selected">
      <p className="windfall-predictor__composition-selections-lead">
        {activeFamilies.length
          ? `This checkbox would apply ${activeFamilies.length} of 3 constraint families: ${activeFamilies.map(row => row.family).join(", ")}.`
          : "No composition constraint is currently selected, so this checkbox would restrict nothing."}
      </p>
      <dl>
        {constraintRows.map(row => <React.Fragment key={row.family}>
          <dt data-applies={row.applies}>{row.family}</dt>
          <dd>{row.detail}</dd>
        </React.Fragment>)}
      </dl>
      <p className="windfall-predictor__fine">These three families are all this checkbox applies. Other generator controls are not used by the Predictor, so their absence here is not an omission.</p>
    </div> : null}
    {!enabled ? <p>Off · four games without composition quotas.</p> : error ? <p role="alert">{error}</p> : !plan ? <p role="status">Checking joint allocations...</p> : <>
      <p>{plan.settings.sourceDates.length} valid real WFMQYH composition draws{plan.settings.sourceDates.length ? ` · ${plan.settings.sourceDates[0]} to ${plan.settings.sourceDates[plan.settings.sourceDates.length - 1]}` : ""}.
        {plan.settings.linked ? " Shape shares use the matching selected-run history." : " Shape choices remain independent."}</p>
      <p>{plan.suggested
        ? plan.suggested.count === 4 ? "Four games cover every selected allocation category." : `Suggested ${plan.suggested.count}: every selected allocation category receives at least one game after rounding.`
        : "No verified count up to 40 represents every selected category. Narrow the selections, or keep four and review omitted categories."}</p>
      {count === 4 && !plan.four.feasible ? <p role="alert">{plan.four.error}</p> : null}
      {count === 4 && plan.four.omitted.length ? <p className="windfall-predictor__notice">Zero-game allocations with four: {plan.four.omitted.join("; ")}. These selections remain recorded; no observations were invented.</p> : null}
      {plan.settings.runs.enabled && plan.settings.runs.mode === "requireAll" ? <p>Require together: {plan.settings.runs.selectedRuns.join("; ")} in every game, not a percentage split.</p> : null}
      {hasTargets ? <div className="windfall-predictor__table" role="region" aria-label="Predictor composition allocation preview" tabIndex={0}>
        <table><thead><tr><th>Constraint</th><th>Selected value</th><th>Active share</th><th>Four-game target</th>{plan.suggested && plan.suggested.count > 4 ? <th>{plan.suggested.count}-game target</th> : null}</tr></thead>
          <tbody>{Object.entries(plan.four.targets).flatMap(([group, quotas]) => Object.entries(quotas).map(([key, target]) => <tr key={`${group}:${key}`}>
            <th scope="row">{groupNames[group as keyof typeof groupNames]}</th><td>{key}</td><td>{(shares![group as keyof PredictorCompositionTargets][key] ?? 0).toFixed(1)}%</td>
            <td>{Number(target)}</td>{plan.suggested && plan.suggested.count > 4 ? <td>{plan.suggested.targets[group as keyof PredictorCompositionTargets][key] ?? 0}</td> : null}
          </tr>))}</tbody></table>
      </div> : !plan.settings.runs.enabled ? <p>No odd/even, shape or run constraints are active.</p> : null}
    </>}
  </fieldset>;
}

export function PredictorGameCountControls({ enabled, plan, error, count, running, onCount }: {
  enabled: boolean; plan: PredictorCompositionPreview | null; error: string | null;
  count: number; running: boolean; onCount: (count: number) => void;
}) {
  const coverageCount = enabled ? plan?.suggested?.count : undefined;
  return <fieldset className="windfall-predictor__game-count" disabled={running}>
    <legend>Games to create</legend>
    <div className="windfall-predictor__count-choices" role="radiogroup" aria-label="Predictor game count">
      <label><input type="radio" name="predictor-game-count" checked={count === 4} onChange={() => onCount(4)} />4 games (default)</label>
      {coverageCount && coverageCount > 4 ? <label><input type="radio" name="predictor-game-count" checked={count === coverageCount} onChange={() => onCount(coverageCount)} />{coverageCount} games (composition coverage)</label> : null}
    </div>
    <p><strong>{count} games + {count} unplayed controls</strong></p>
    <p className="windfall-predictor__fine">{!enabled ? "Composition off; default count retained."
      : error ? "Resolve the composition error above before creating games."
      : !plan ? "Checking the composition coverage count..."
      : coverageCount ? `Composition coverage count: ${coverageCount}. ${count < coverageCount ? "Larger count not selected." : "Selected categories receive at least one allocation credit."}`
      : "No verified composition coverage count within 40; review the omitted categories above."}</p>
  </fieldset>;
}
