import React from "react";
import { UNDRAWN_AUDIT_PROTOCOL, type UndrawnHistoryValidation as Validation, type UndrawnNumberEvidence } from "../lib/undrawnForecast";
import { InfoHelp } from "./shared/HigControls";
import { GuardrailNote } from "./shared/GuardrailNote";
import "./UndrawnHistoryValidation.css";

const decimal = (value: number | null) => value === null ? "Unavailable" : value.toFixed(2);
const bounds = (value: [number, number] | null) => value ? `${value[0].toFixed(2)} to ${value[1].toFixed(2)}` : "Unavailable";
const numbers = (values: readonly number[], kind = "neutral") => values.length
  ? values.map(number => <span key={number} className={`undrawn-validation__number undrawn-validation__number--${kind}`}>{number}{" "}</span>) : "None";
const verdicts = {
  insufficient: "Insufficient history for an advantage verdict",
  "no-advantage": "No demonstrated advantage over both references",
  "screen-cleared": "Historical screen cleared; prospective confirmation still needed",
};

export function UndrawnHistoryValidation({ result }: { result: Validation }) {
  const { summary, current } = result;
  const size = UNDRAWN_AUDIT_PROTOCOL.shortlistSize;
  const advice = (row: UndrawnNumberEvidence, lower: boolean) => {
    const audit = result.numberAudit.find(item => item.number === row.number)!;
    const trials = lower ? audit.lowerSupport : audit.advised;
    const correct = lower ? audit.drawn : audit.stayedUndrawn;
    return <li key={row.number}>
      <strong className="undrawn-validation__advice-number">{row.number}</strong>
      <span>{row.latestWasUndrawn ? "Absent in latest source draw" : "Present in latest source draw"}</span>
      <span>Past replay: {trials ? `${correct}/${trials} ${lower ? "drawn" : "stayed undrawn"}` : "not selected yet"}</span>
    </li>;
  };
  return <section className="undrawn-validation" aria-labelledby="undrawn-validation-title">
    <header className="undrawn-validation__heading">
      <h3 id="undrawn-validation-title">Real-history validation</h3>
      <InfoHelp label="How Undrawn real-history validation works">
        Each real target is hidden while Windfall ranks five numbers for staying undrawn using earlier active WFMQYH draws only.
        It then reveals the actual result. The two references are uniform selection of five numbers (exact arithmetic, not sampling)
        and the five most often absent numbers in that same training window. No generated outcomes, seed search, fitted weights or generation changes are used.
      </InfoHelp>
    </header>
    <p>{result.version} · Observe-only historical replay. Results update when real history changes; the method does not retune itself.</p>
    <p>Replay source: <strong>{result.source.draws.length} valid real WFMQYH draws</strong> · maximum prior lookback <strong>{result.lookback}</strong> · warm-up <strong>{result.warmup}</strong>.
      {" "}{result.warmupTargets} warm-up targets and {result.gapTargets} non-adjacent targets not scored. All valid active real draws are eligible, including the opening partial month; no monthly average is used.</p>
    {result.source.warnings.length ? <ul className="undrawn-validation__warnings">{result.source.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul> : null}
    <div className="undrawn-validation__verdict" role="status"><strong>{verdicts[summary.verdict]}</strong>
      <span>{summary.targets} real targets across {summary.months} months. <GuardrailNote>A high absence rate alone is not evidence of skill.</GuardrailNote></span>
    </div>
    {!summary.targets ? <p>Replay scores: <strong>Unavailable</strong>. Not enough adjacent real draws after warm-up. Broaden WFMQYH or use a shorter local window. No zero-valued success rate has been substituted.</p> : <>
      <div className="undrawn-validation__metrics">
        <div><span>Advice stayed undrawn</span><strong>{decimal(summary.meanCorrect)} / {size}</strong><small>mean · median {decimal(summary.medianCorrect)}</small></div>
        <div><span>Drawn despite advice</span><strong>{decimal(summary.meanBlocked)} / {size}</strong><small>mean failures; lower is better</small></div>
        <div><span>Exact chance reference</span><strong>{decimal(summary.randomMean)} / {size}</strong><small>uniform five-number set</small></div>
        <div><span>Absence-count reference</span><strong>{decimal(summary.frequencyMean)} / {size}</strong><small>same prior rows, simpler ranking</small></div>
      </div>
      <p>For example, five numbers chosen without any evidence would already average {decimal(summary.randomMean)} staying undrawn.
        {" "}The lower-absence-support five averaged {decimal(summary.meanLowerSupportHits)} drawn, versus {decimal(summary.randomLowerSupportHits)} by chance. This secondary read is descriptive, not a separately validated predictor.</p>
      <details className="undrawn-validation__details">
        <summary>Method, safeguards and uncertainty</summary>
        <p>The fixed ranking is 50% latest-state transition tendency, 30% absence in the newest up to 13 training draws, and 20% absence over the full training window.
          Rate stabilisation uses prior strengths 2 for overall absence, 2 for recent absence and 3 for transitions. The existing streak adjustment is retained: absent streaks add 3% per extra draw up to 12%; present streaks subtract 2% up to 8%.
          These are ranking rules, not calibrated probabilities. Exact score ties use the lower number first, including at the fifth position.</p>
        <p>Each target uses at least min(13, local window) preceding active rows and at most the local-window count. With Use all active, the historical training prefix expands up to that cap.
          Missing scheduled draws are not bridged as next-draw transitions; streaks also stop at gaps. Training never uses its target or later rows.</p>
        <p>Average advantage bounds, in numbers per draw: versus chance <strong>{bounds(summary.vsRandom)}</strong>; versus absence counts <strong>{bounds(summary.vsFrequency)}</strong>.
          A lower bound above zero is required against both, with at least 60 targets across six months. Until then no advantage is declared.</p>
        <p>Conservative draw-level Hoeffding/Azuma bounds reserve alpha = 0.05 / [2 × n × (n+1)] for each of two comparisons at every look.
          The score-difference ranges are [-chance mean, 5−chance mean] and [-5, 5]. The unit is one target draw, not 45 independent observations.
          These bounds concern average conditional score differences under one fixed method and scope. Searching many windows is exploratory and is not covered by this screen. Historical replay is not an untouched prospective test.</p>
        <p>New official results extend this same audit. Correcting source history rebuilds it; these are reproducible replay rows, not independently timestamped pre-draw receipts. No method promotion, automatic tuning, forced inclusion or exclusion is performed.</p>
      </details>
      <h4>Latest real replay rows</h4>
      <div className="undrawn-validation__scroll" role="region" aria-label="Undrawn real-target replay ledger" tabIndex={0}>
        <table><thead><tr><th>Target</th><th>Prior evidence</th><th>Advised undrawn five</th><th>Stayed undrawn</th><th>Drawn despite advice</th><th>Absence-count correct</th><th>Chance mean</th></tr></thead><tbody>
          {result.records.slice().reverse().map(row => <tr key={row.targetDate}>
            <th scope="row">{row.targetDate}</th><td>{row.trainingDraws} draws<br />{row.trainingStart} to {row.cutoffDate}</td>
            <td>{numbers(row.advisedUndrawn)}</td><td>{row.stayedUndrawn.length}/{size}<br />{numbers(row.stayedUndrawn, "absent")}</td>
            <td>{row.drawnDespiteAdvice.length}/{size}<br />{numbers(row.drawnDespiteAdvice, "drawn")}</td>
            <td>{row.frequencyCorrect}/{size}</td><td>{decimal(row.randomExpected)}</td>
          </tr>)}
        </tbody></table>
      </div>
    </>}
    <h4>Current advice · not a calibrated prediction</h4>
    {current.top.length ? <>
      <p>As of {current.cutoffDate}, using {current.trainingDraws} prior draws. Immediate next scheduled target after this source: <strong>{current.targetDate}</strong>.
        A historical WFMQYH endpoint produces historical-context advice, not a claim about today's next draw.</p>
      <div className="undrawn-validation__advice">
        <section aria-label="Higher absence support"><h4>Higher absence support</h4><p>The five ranked highest for staying undrawn.</p><ol>{current.top.map(row => advice(row, false))}</ol></section>
        <section aria-label="Lower absence support"><h4>Lower absence support</h4><p>The five ranked lowest for staying undrawn.</p><ol>{current.bottom.map(row => advice(row, true))}</ol></section>
      </div>
      {current.cutoffTies > 1 ? <p>{current.cutoffTies} numbers share the fifth-position score. The fixed numeric tie-break is used, not a claim that lower numbers are better.</p> : null}
      <p>Past replay fractions count occasions when this number entered that five-number list. They are descriptive, context-dependent and not next-draw probabilities.</p>
    </> : <p>Load valid real draw history to inspect current advice.</p>}
  </section>;
}
