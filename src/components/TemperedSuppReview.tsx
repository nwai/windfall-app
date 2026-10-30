import React, { useMemo } from "react";
import type { Draw } from "../types";
import type { DgaAutoSuppLearningAuditResult, buildDgaAutoSuppCurrentComparison } from "../lib/dgaAutoSuppLearningAudit";
import { analyzeTemperedSuppReview } from "../lib/temperedSuppAudit";
import { rankTemperedSuppPairs, TEMPERED_SUPP_POLICY, TEMPERED_SUPP_VERSION } from "../lib/temperedSuppPairs";
import "./TemperedSuppReview.css";

interface Props {
  history: Draw[];
  legacy: DgaAutoSuppLearningAuditResult;
  comparison: ReturnType<typeof buildDgaAutoSuppCurrentComparison>;
}
const fixed = (value: number | null) => value === null ? "Unavailable" : value.toFixed(3);
const interval = (value: [number, number] | null) => value ? `${fixed(value[0])} to ${fixed(value[1])}` : "Unavailable";

export function TemperedSuppReview({ history, legacy, comparison }: Props) {
  const audit = useMemo(() => {
    try { return { result: analyzeTemperedSuppReview(history, legacy), error: "" }; }
    catch (error) { return { result: null, error: error instanceof Error ? error.message : "Review unavailable. No result was substituted." }; }
  }, [history, legacy]);
  const current = useMemo(() => comparison.scopeValid
    ? rankTemperedSuppPairs(comparison.selectedNumbers, comparison.activeHistory, comparison.fullHistory) : null, [comparison]);
  const result = audit.result;
  return <section className="windfall-tempered-supp-review" aria-labelledby="tempered-supp-review-title">
    <h4 id="tempered-supp-review-title">Tempered recency review · {TEMPERED_SUPP_VERSION}</h4>
    <p><strong>Separate observe-only experiment.</strong> Windowed observations can adjust reference support, but cannot take absolute priority. Auto and both existing challengers remain unchanged. No result here activates a method or influences generation.</p>
    {audit.error ? <p role="alert">{audit.error}</p> : result ? <>
      <p><strong>{result.status}</strong> · {result.records.length} common real targets across {result.months} months · {result.skipped} additional targets omitted for unavailable tempered evidence.</p>
      <p>Uses this audit&apos;s existing {legacy.minHistory}-draw warm-up and fixed newest-{legacy.activeWindowSize} replay. All four rows below use exactly the same targets. The opening partial month is included, as in the original role audit.</p>
      <div className="windfall-tempered-supp-review__table" tabIndex={0} role="region" aria-label="Tempered recency common-target results"><table><thead><tr><th>Method</th><th>Targets</th><th>Mean supp hits</th><th>0 hits</th><th>1 hit</th><th>2 hits / exact</th><th>Exact rate</th></tr></thead><tbody>
        {result.summaries.map(row => <tr key={row.method}><th scope="row">{row.label}</th><td>{row.trials}</td><td>{fixed(row.meanHits)}</td><td>{row.zeroHits}</td><td>{row.oneHit}</td><td>{row.twoHits}</td><td>{row.exactRate === null ? "Unavailable" : `${(row.exactRate * 100).toFixed(1)}%`}</td></tr>)}
        <tr><th scope="row">Exact neutral reference</th><td>Arithmetic, not sampled draws</td><td>0.500</td><td>15/28</td><td>12/28</td><td>1/28</td><td>{(100 / 28).toFixed(2)}%</td></tr>
      </tbody></table></div>
      <p>Tempered minus Auto: <strong>{fixed(result.meanDifference)}</strong> hits/target; repeated-look score bounds {interval(result.versusCurrent)}. Tempered minus neutral: <strong>{fixed(result.meanDifferenceFromNeutral)}</strong>; bounds {interval(result.versusNeutral)}. Exact-pair preservation: {result.records.length ? result.exactPreserved ? "met descriptively" : "not met" : "unavailable"}.</p>
      <details><summary>Short-window dominance check</summary>
        <p>Counts earlier supplementary appearances among the target&apos;s known eight, not the number of winning hits. These fixed inspection groups do not tune weights or decide adoption.</p>
        <div className="windfall-tempered-supp-review__table" tabIndex={0} role="region" aria-label="Recent supplementary observation groups"><table><thead><tr><th>Prior recent evidence</th><th>Targets</th><th>Auto mean hits</th><th>Tempered mean hits</th></tr></thead><tbody>{result.strata.map(row => <tr key={row.label}><th scope="row">{row.label}</th><td>{row.trials}</td><td>{fixed(row.currentMean)}</td><td>{fixed(row.temperedMean)}</td></tr>)}</tbody></table></div>
      </details>
      <details><summary>Latest tempered target rows</summary><div className="windfall-tempered-supp-review__table" tabIndex={0} role="region" aria-label="Tempered supplementary target ledger"><table><thead><tr><th>Target</th><th>Evidence through</th><th>Actual supps</th><th>Auto pair / hits</th><th>Tempered pair / hits</th><th>Recent supp observations</th></tr></thead><tbody>{result.records.slice(-40).reverse().map(row => <tr key={row.targetDate}><th scope="row">{row.targetDate}</th><td>{row.cutoffDate}</td><td>{row.actualSupp.join(", ")}</td><td>{row.champion.pair.join(", ")} · {row.champion.hits}/2</td><td>{row.tempered.pair.join(", ")} · {row.tempered.hits}/2</td><td>{row.recentSuppObservations}</td></tr>)}</tbody></table></div></details>
    </> : null}
    <div className="windfall-tempered-supp-review__current">
      <h5>Current tempered pair · audit only</h5>
      <p><strong>{current?.pair ? current.pair.join(" + ") : "No recommendation"}</strong>{current?.pair && current.rows[0].ties > 1 ? ` · ${current.rows[0].ties} tied pairs; numerical example only` : ""}. This does not replace the live Auto pair.</p>
      {current?.pair ? <>
        <p>{current.recentContrastAvailable ? `${current.recentDraws} exact live WFMQYH rows; ${current.backgroundDraws} disjoint outside-window reference rows. With a custom historical range, reference rows need not be older than the window.` : "No disjoint window/reference comparison: uses the unchanged full-history pair-blend recipe with a neutral recent adjustment."} Current source rows can differ from the historical newest-N replay.</p>
        <details><summary>Number-by-number evidence and recent adjustment</summary><div className="windfall-tempered-supp-review__table" tabIndex={0} role="region" aria-label="Tempered supplementary current number evidence"><table><thead><tr><th>Number</th><th>Reference supp / appearances</th><th>Recent supp / appearances</th><th>Recent evidence share</th><th>Recent multiplier</th></tr></thead><tbody>{current.numbers.map(row => <tr key={row.number}><th scope="row">{row.number}</th><td>{row.backgroundSupps} / {row.backgroundAppearances}</td><td>{row.recentSupps} / {row.recentAppearances}</td><td>{(row.recentEvidenceShare * 100).toFixed(1)}%</td><td>{row.recentLift.toFixed(3)}x</td></tr>)}</tbody></table></div></details>
      </> : <p>Select eight eligible numbers with valid, matching real history to inspect this challenger.</p>}
    </div>
    <details><summary>Fixed recipe and integrity limits</summary>
      <p>{TEMPERED_SUPP_VERSION} was specified after inspecting earlier results. It is exploratory, not a pre-registered historical discovery. We do not search strengths or choose settings to recover a known pair.</p>
      <p>With a genuine window/reference contrast, the reference role estimate is (reference supp count + {TEMPERED_SUPP_POLICY.backgroundPriorAppearances} × 0.25) / (reference appearances + {TEMPERED_SUPP_POLICY.backgroundPriorAppearances}). Windowed support is (window supp count + {TEMPERED_SUPP_POLICY.recentPriorAppearances} × reference estimate) / (window appearances + {TEMPERED_SUPP_POLICY.recentPriorAppearances}). Its ratio to reference support is bounded to {TEMPERED_SUPP_POLICY.minimumRecentLift.toFixed(2)}–{TEMPERED_SUPP_POLICY.maximumRecentLift.toFixed(2)}x. One windowed appearance therefore supplies 1/17 of its number&apos;s update, not absolute precedence. Replay windows are newest-N, so their reference really is older; custom live ranges retain their exact dates.</p>
      <p>Pairs use the mean log role support plus the existing quarter-weight exact-pair term, stabilised with {TEMPERED_SUPP_POLICY.pairPriorCoDraws} co-draw exposures at 1/28. These are disclosed prior assumptions, not invented historical observations. Role support is not a calibrated next-draw probability. Older and recent individual evidence do not double-count the same draw. Full-history pair evidence is part of one combined heuristic, not an independent vote.</p>
      <p>The separate TSR-1 screen needs 60 targets across six months, positive lower score bounds against both Auto and the exact neutral reference, and no observed exact-pair sacrifice. Its own 5% budget is split across two comparisons and repeated looks as 0.05 / [2 × n × (n+1)]. This does not provide a joint guarantee across the original five-comparison audit, different scopes or versions, or cure post-hoc hypothesis choice. Passing never activates a method. New reviewed forward snapshots can record TSR-1; legacy snapshots are never backfilled.</p>
    </details>
  </section>;
}
