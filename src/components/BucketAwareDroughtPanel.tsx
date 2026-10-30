import React, { useEffect, useState } from "react";
import type { Draw } from "../types";
import { BUCKET_AWARE_DROUGHT_VERSION, type BucketAwareDroughtResult, type BucketDroughtComparison, type BucketDroughtPolicy } from "../lib/bucketAwareDrought";
import type { BucketReachInput, MonthlyBucketReachRow } from "../lib/monthlyBucketReach";
import InlineCollapsibleCard from "./shared/InlineCollapsibleCard";
import { HigButton, HigField, InfoHelp } from "./shared/HigControls";
import "./BucketAwareDroughtPanel.css";

interface Props {
  history: Draw[];
  targetDrawDate: string;
  targetMonthLabel: string;
  targetDrawOrdinal: number;
  targetMonthExpectedDrawCount: number;
  threshold: number;
  topK: number;
  strictNumbers: number[];
  empiricalNumbers: number[];
}

const policyLabels: Record<BucketDroughtPolicy, string> = {
  strict: "Original Strict", strictContext: "Context-ranked Strict", bucketStage: "Bucket / stage only",
  withoutReach: "Joint context without reach memory", withReach: "Joint context with reach memory (all 45)",
};
const fixed = (value: number) => value.toFixed(2);
const percent = (hits: number, trials: number) => trials ? `${(hits / trials * 100).toFixed(1)}%` : "n/a";
const bucketLabel = (value: number) => value >= 8 ? "8x+" : `${value}x`;
const signed = (value: number) => `${value >= 0 ? "+" : ""}${value.toFixed(2)}`;
const numberList = (numbers: number[]) => numbers.length ? numbers.join(", ") : "Unavailable";

function Sources({ strict, empirical, watch }: { strict: boolean; empirical: boolean; watch: boolean }) {
  return <span className="windfall-bucket-drought__sources">
    {strict ? <span className="windfall-bucket-drought__source windfall-bucket-drought__source--strict" aria-label="In current Strict shortlist">S</span> : null}
    {empirical ? <span className="windfall-bucket-drought__source windfall-bucket-drought__source--empirical" aria-label="In current Empirical shortlist">E</span> : null}
    {watch ? <span className="windfall-bucket-drought__source windfall-bucket-drought__source--reach" aria-label="One appearance below the watched bucket">B</span> : null}
    {!strict && !empirical && !watch ? <span className="windfall-bucket-drought__none">None</span> : null}
  </span>;
}

function Comparison({ comparison }: { comparison: BucketDroughtComparison }) {
  const title = comparison.id === "strict" ? "Does contextual ranking improve the same Strict pool?" : "Does bucket-reach memory add anything to joint context?";
  const status = comparison.status === "insufficient" ? "Insufficient evidence" : comparison.status === "retain-reference" ? "Retain reference" : comparison.status === "watch" ? "Watch only" : "Clears retrospective screen only";
  return <section className="windfall-bucket-drought__comparison">
    <h4>{title}</h4>
    <p><strong>{status}</strong> · {signed(comparison.meanDifference)} hits/draw · {comparison.trials} draws across {comparison.months} months.</p>
    <p>Approximate month-clustered 97.5% interval: {comparison.interval ? `${signed(comparison.interval[0])} to ${signed(comparison.interval[1])}` : "Unavailable"}.</p>
  </section>;
}

export function BucketAwareDroughtPanel(props: Props) {
  const [expanded, setExpanded] = useState(false);
  const [result, setResult] = useState<BucketAwareDroughtResult | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [view, setView] = useState<"reach" | "audit">("reach");
  const [inspect, setInspect] = useState(1), [watchBucket, setWatchBucket] = useState(4);
  const [filter, setFilter] = useState<"all" | "step" | "never">("all");
  const { history, targetDrawDate, targetMonthLabel, targetDrawOrdinal, targetMonthExpectedDrawCount, threshold, topK } = props;

  useEffect(() => {
    setResult(null); setError("");
    if (!expanded) return;
    let active = true, worker: Worker | undefined;
    try {
      worker = new Worker(new URL("../workers/bucketAwareDroughtWorker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (event: MessageEvent<{ result?: BucketAwareDroughtResult; error?: string }>) => {
        if (!active) return;
        if (event.data.result) setResult(event.data.result);
        else setError(event.data.error || "The audit returned no result. No substitute data was used.");
      };
      worker.onerror = () => { if (active) setError("The real-history audit could not complete. No result was substituted."); };
      const input: BucketReachInput = { history, targetDrawDate, targetMonthLabel, targetDrawOrdinal, targetMonthExpectedDrawCount, threshold, topK };
      worker.postMessage(input);
    } catch {
      setError("This browser could not start the background audit. No result was substituted.");
    }
    return () => { active = false; worker?.terminate(); };
  }, [expanded, history, targetDrawDate, targetMonthLabel, targetDrawOrdinal, targetMonthExpectedDrawCount, threshold, topK, retry]);

  const profile = result?.profile, months = profile?.source.completedMonths.length ?? 0;
  const row = profile?.rows.find(item => item.number === inspect);
  const cell = row?.cells[watchBucket - 1];
  const score = result?.currentAvailable ? result.currentScores.find(item => item.number === inspect) : undefined;
  const rows = profile?.rows.filter(item => filter === "all" || filter === "step" && item.currentBucket === watchBucket - 1 || filter === "never" && item.cells[watchBucket - 1].monthsReached === 0) ?? [];
  const strict = new Set(props.strictNumbers), empirical = new Set(props.empiricalNumbers);
  const allOrder = result?.currentScores.slice().sort((a, b) => b.withReachScore - a.withReachScore || a.number - b.number) ?? [];
  const strictOrder = allOrder.filter(item => item.strictRank !== null).sort((a, b) => b.withReachScore - a.withReachScore || a.strictRank! - b.strictRank!);
  const pick = (item: MonthlyBucketReachRow, bucket: number) => { setInspect(item.number); setWatchBucket(bucket); };
  const gap = (item: MonthlyBucketReachRow) => {
    const c = item.cells[watchBucket - 1];
    return !months ? "Unavailable" : c.lastReachedMonth === null ? `Never (${months} months)` : `${c.monthsWithoutReach} complete months`;
  };

  return <InlineCollapsibleCard id="bucket-aware-drought" title="Monthly Bucket Reach & Drought Context"
    subtitle="All 45 numbers; real-history reach matrix and observe-only DLA-2 challenger"
    collapsedSummary="Includes numbers outside both drought shortlists. No generation influence or automatic selections."
    expanded={expanded} onExpandedChange={setExpanded} collapsedLabel="Review" expandedLabel="Hide">
    <div className="windfall-bucket-drought">
      <p className="windfall-bucket-drought__notice"><strong>Observe-only.</strong> Local inspection never selects or forces numbers. The original Strict and Empirical lists, their eligibility and all generation weights remain unchanged.</p>
      {error ? <div><p role="alert">{error}</p><HigButton size="compact" onClick={() => setRetry(value => value + 1)}>Retry audit</HigButton></div> : !result || !profile ? <p role="status">Reading real draw history and rebuilding prior-only comparisons...</p> : <>
        <p>{profile.source.realDraws} real draws through {profile.source.latestDate ?? "no recorded date"} · {profile.source.baselineDraws} baseline draws · <strong>{months} complete months</strong> for the matrix.</p>
        <p>Opening months excluded: {profile.source.excludedOpeningMonths.join(", ") || "none"}. Incomplete months excluded from reach totals: {profile.source.incompleteMonths.join(", ") || "none"}. Current target: {targetDrawDate} · {targetMonthExpectedDrawCount}D D{targetDrawOrdinal}.</p>
        {(profile.source.invalidRows + profile.source.duplicateRows + profile.source.simulatedRows + profile.source.futureRows) > 0 ? <p>Excluded: {profile.source.invalidRows} invalid/off-schedule/conflicting rows, {profile.source.duplicateRows} duplicates, {profile.source.simulatedRows} simulated rows, {profile.source.futureRows} rows on/after the target.</p> : null}
        <div className="windfall-bucket-drought__controls" role="group" aria-label="Bucket evidence view">
          <HigButton size="compact" aria-pressed={view === "reach"} onClick={() => setView("reach")}>Bucket reach</HigButton>
          <HigButton size="compact" aria-pressed={view === "audit"} onClick={() => setView("audit")}>Ranking audit</HigButton>
          <InfoHelp label="About bucket reach and drought sources">Matrix cells count completed baseline months in which each number reached at least that bucket, using mains and supps. They are not next-draw chances. S and E identify current live shortlist memberships; E follows WFMQYH, while this audit uses full baseline history. B means one appearance below the watched bucket, not overdue or predicted. Bucket reach gaps count completed months, not missed draws. Never reached is an observation, not an impossible transition. Colours may overlap through separate badges; they are not three independent votes. The DLA-2 model pools similar states, does not hard-code N1, and has no generation influence.</InfoHelp>
        </div>
        {view === "reach" ? <>
          <div className="windfall-bucket-drought__controls">
            <HigField label="Inspect number"><select aria-label="Inspect bucket reach number" value={inspect} onChange={event => setInspect(Number(event.target.value))}>{profile.rows.map(item => <option value={item.number} key={item.number}>{item.number}</option>)}</select></HigField>
            <HigField label="Watch reach bucket"><select aria-label="Watch reach bucket" value={watchBucket} onChange={event => setWatchBucket(Number(event.target.value))}>{Array.from({ length: 8 }, (_, i) => i + 1).map(b => <option value={b} key={b}>{bucketLabel(b)}</option>)}</select></HigField>
            <HigField label="Show numbers"><select aria-label="Filter bucket reach numbers" value={filter} onChange={event => setFilter(event.target.value as typeof filter)}><option value="all">All 45</option><option value="step">One appearance below watched bucket</option><option value="never">Never reached watched bucket</option></select></HigField>
          </div>
          <p className="windfall-bucket-drought__legend"><span className="windfall-bucket-drought__strict">S · Strict shortlist</span><span className="windfall-bucket-drought__empirical">E · Empirical shortlist (WFMQYH)</span><span className="windfall-bucket-drought__reach">B · One appearance below {bucketLabel(watchBucket)}</span></p>
          <p><strong>Cells: months reaching at least the bucket, out of {months} complete months.</strong> Cell shading describes frequency only. Reach gap is the number of completed months since that bucket was last reached.</p>
          <div className="windfall-bucket-drought__scroll windfall-bucket-drought__matrix" tabIndex={0} role="region" aria-label="Monthly bucket reach matrix">
            <table><thead><tr><th scope="col">Number</th><th scope="col">Sources</th>{Array.from({ length: 8 }, (_, i) => <th scope="col" key={i}>{bucketLabel(i + 1)}</th>)}<th scope="col">Current</th><th scope="col">Draw drought</th><th scope="col">Best completed</th><th scope="col">Reach gap to {bucketLabel(watchBucket)}</th></tr></thead>
              <tbody>{rows.map(item => <tr key={item.number} data-number={item.number}>
                <th scope="row"><HigButton size="compact" variant="quiet" aria-label={`Inspect number ${item.number}; does not select or force it`} aria-pressed={inspect === item.number} onClick={() => setInspect(item.number)}>{item.number}</HigButton></th>
                <td><Sources strict={strict.has(item.number)} empirical={empirical.has(item.number)} watch={item.currentBucket === watchBucket - 1} /></td>
                {item.cells.map(c => <td key={c.bucket} style={{ backgroundColor: months ? `rgba(71,85,105,${0.03 + 0.18 * c.monthsReached / months})` : "transparent" }}>
                  <HigButton size="compact" variant="quiet" aria-label={`Inspect number ${item.number}, ${bucketLabel(c.bucket)}: ${months ? `${c.monthsReached} of ${months} complete months` : "no complete months"}`} aria-pressed={inspect === item.number && watchBucket === c.bucket} onClick={() => pick(item, c.bucket)}>{months ? c.monthsReached : "—"}</HigButton>
                </td>)}
                <td>{bucketLabel(item.currentBucket)}</td><td>{item.currentDrought === null ? "Unknown" : `${item.currentDrought} draws`}</td><td>{months ? bucketLabel(item.maximumCompletedBucket) : "Unavailable"}</td><td>{gap(item)}</td>
              </tr>)}{!rows.length ? <tr><td colSpan={14}>No numbers match this local display filter.</td></tr> : null}</tbody>
            </table>
          </div>
          {row && cell ? <section className="windfall-bucket-drought__inspection" aria-label="Bucket reach inspection">
            <h4>Number {row.number} · reaching {bucketLabel(watchBucket)}</h4>
            <p>Current month: <strong>{bucketLabel(row.currentBucket)}</strong> after {profile.currentMonthDraws} recorded draws. Current draw drought: <strong>{row.currentDrought === null ? "unknown" : `${row.currentDrought} draws`}</strong>. Best completed month: <strong>{months ? bucketLabel(row.maximumCompletedBucket) : "unavailable"}</strong>.</p>
            <p><strong>{months ? `${cell.monthsReached}/${months} completed months reached ${bucketLabel(watchBucket)}.` : "No complete baseline months are available."}</strong> Reach gap: {gap(row)}. Last baseline month: {cell.lastReachedMonth ?? "not observed"}. First baseline reach: {cell.firstReachedDate ?? "not observed"}.</p>
            <p>Personal {bucketLabel(watchBucket - 1)} → {bucketLabel(watchBucket)} opportunities: <strong>{cell.advanceHits}/{cell.advanceTrials}</strong> ({percent(cell.advanceHits, cell.advanceTrials)} observed). Each opportunity is a real draw after that number was already in {bucketLabel(watchBucket - 1)}. Zero observed transitions does not mean zero next-draw probability.</p>
            {row.currentBucket >= watchBucket ? <p>The current, unfinished month has already reached this bucket; it will join completed-month totals only when fully recorded.</p> : null}
            {score ? <>
              <p>Current-state appearance audit ({bucketLabel(row.currentBucket)} before the next draw): context factor <strong>{score.contextFactor.toFixed(3)}x</strong> · {score.stateTrials} joint state observations · {score.reachTrials} reach-memory observations. This fixed audit follows the current state, not the watched column. Its factor is not applied to generation and is not an appearance probability.</p>
              <p>{score.reachTrials < result.policy.minimumStateTrials
                ? `Reach-memory adjustment is neutral: ${score.reachTrials} of ${result.policy.minimumStateTrials} required pooled state observations. Any current adjustment comes from broader context, not this number's personal bucket ceiling.`
                : "Reach memory contributes pooled evidence from similar prior states, not a guaranteed personal bucket ceiling."}</p>
            </> : <p>Current-state audit unavailable: insufficient earlier evidence or an incomplete monthly prefix. No replacement factor is shown; current bucket counts describe recorded draws only.</p>}
          </section> : null}
        </> : <>
          <p><strong>{BUCKET_AWARE_DROUGHT_VERSION} · fixed exploratory replay.</strong> Every ranking precedes its target result. The hypothesis was developed after observing history; a retrospective screen is not prospective proof.</p>
          <p>{result.records.length} scored draws after {result.policy.warmupDraws} prior baseline draws. {result.incompleteStageTargets} incomplete-prefix targets skipped. Reach memory requires {result.policy.reachWarmupMonths} prior complete months. Sparse adjustments stay neutral below {result.policy.minimumStateTrials} state observations.</p>
          <div className="windfall-bucket-drought__scroll" tabIndex={0} role="region" aria-label="Bucket-aware drought replay metrics"><table><thead><tr><th>Fixed comparison</th><th>Targets</th><th>Observed hits / draw</th><th>Mathematical random reference</th></tr></thead><tbody>{result.metrics.map(metric => <tr key={metric.policy}><th scope="row">{policyLabels[metric.policy]}</th><td>{metric.draws}</td><td>{metric.draws ? fixed(metric.averageHits) : "n/a"}</td><td>{metric.draws ? fixed(metric.randomExpectedHits) : "n/a"}</td></tr>)}</tbody></table></div>
          <p>Strict comparisons use the same eligible pool and list size before the top-{result.topK} cut. All-45 comparisons can include numbers outside both drought shortlists. Random references are exact expected counts, not simulated winning draws.</p>
          {result.comparisons.map(item => <Comparison key={item.id} comparison={item} />)}
          <p>These two fixed screens use month-clustered approximate intervals and a two-comparison adjustment. They do not correct for repeated future inspections, other model versions or post-hoc hypothesis selection. No screen activates generation.</p>
          <p>All-45 Brier diagnostic (lower is better): bucket/stage {result.records.length ? result.brier.bucketStage.toFixed(4) : "n/a"}; without reach {result.records.length ? result.brier.withoutReach.toFixed(4) : "n/a"}; with reach {result.records.length ? result.brier.withReach.toFixed(4) : "n/a"}; neutral {result.records.length ? result.brier.neutral.toFixed(4) : "n/a"}. Estimates are not empirically calibrated probabilities.</p>
          <h4>Current audit-only comparisons</h4>
          {!result.currentAvailable ? <p role="status">Current ranking is unavailable: insufficient prior evidence or an incomplete monthly prefix. No replacement list was invented.</p> : <div className="windfall-bucket-drought__scroll" tabIndex={0} role="region" aria-label="Current audit-only lists"><table><thead><tr><th>Method</th><th>Numbers</th></tr></thead><tbody>{Object.entries(result.currentLists).map(([policy, numbers]) => <tr key={policy}><th scope="row">{policyLabels[policy as BucketDroughtPolicy]}</th><td>{numberList(numbers)}</td></tr>)}</tbody></table></div>}
          {result.currentAvailable ? <details><summary>Current number scores (all 45)</summary><div className="windfall-bucket-drought__scroll" tabIndex={0} role="region" aria-label="Current context scores"><table><thead><tr><th>All-45 rank</th><th>Number</th><th>Original Strict rank</th><th>Context Strict rank</th><th>Month bucket</th><th>Draw drought</th><th>Prior completed max</th><th>Context factor</th><th>Joint trials</th><th>Reach trials</th></tr></thead><tbody>{allOrder.map((item, index) => <tr key={item.number}><td>{index + 1}</td><th scope="row">{item.number}</th><td>{item.strictRank ?? "Not eligible"}</td><td>{item.strictRank === null ? "Not eligible" : strictOrder.findIndex(candidate => candidate.number === item.number) + 1}</td><td>{bucketLabel(item.bucket)}</td><td>{item.drought === null ? "Unknown" : item.drought}</td><td>{item.priorMaximum === null ? "Insufficient months" : bucketLabel(item.priorMaximum)}</td><td>{item.contextFactor.toFixed(3)}x</td><td>{item.stateTrials}</td><td>{item.reachTrials}</td></tr>)}</tbody></table></div></details> : null}
          <details><summary>Fixed model and scope</summary><p>Training excludes the opening partial month and invalid, simulated, duplicate, conflicting and off-schedule results. Full earlier real history supplies true draw droughts. Exact monthly buckets stay distinct; stages are D1–3, D4–6, D7–9 and D10+. Drought bands are 0–2, 3–5, 6–8, 9–12 and 13+ draws. States back off to broader historical rates using {result.policy.priorStrength} prior observations. Prior monthly maxima and reach gaps update only after a complete month's final draw. N1 has no special rule; number identity is not a model input. Joint factors are bounded to {result.policy.factorMinimum.toFixed(2)}–{result.policy.factorMaximum.toFixed(2)}x relative to bucket/stage support. This is one combined contextual comparison, not independent boosts multiplied together. Live E badges follow WFMQYH; the audit and matrix do not change scope with WFMQYH.</p></details>
          <h4>Latest target audit rows</h4>
          <p>Exact score ties retain original Strict order within its eligible pool. All-45 score ties use number order for reproducibility, not extra evidence.</p>
          <div className="windfall-bucket-drought__scroll" tabIndex={0} role="region" aria-label="Bucket-aware drought target ledger"><table><thead><tr><th>Target</th><th>Month stage</th><th>Strict</th><th>Context Strict</th><th>No reach</th><th>With reach</th><th>With-reach numbers</th></tr></thead><tbody>{result.records.slice(-60).reverse().map(record => <tr key={record.date}><th scope="row">{record.date}</th><td>D{record.ordinal}</td><td>{record.hits.strict}</td><td>{record.hits.strictContext}</td><td>{record.hits.withoutReach}</td><td>{record.hits.withReach}</td><td>{numberList(record.lists.withReach)}</td></tr>)}{!result.records.length ? <tr><td colSpan={7}>Not enough real targets for this fixed replay.</td></tr> : null}</tbody></table></div>
        </>}
      </>}
    </div>
  </InlineCollapsibleCard>;
}
