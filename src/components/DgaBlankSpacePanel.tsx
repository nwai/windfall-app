import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import type { Draw } from "../types";
import { portfolioIsoDate } from "../lib/evidencePortfolio";
import {
  MONTH_END_POCKET_HYPOTHESIS_DATE, buildMonthEndPocketCounter, describeMonthEndPocketCounter,
} from "../lib/monthEndPocketTrials";
import { BLANK_SPACE_HORIZONS, summarizeBlankSpaceAudits, type BlankSpaceAnalysis, type BlankSpaceAudit, type BlankSpaceDepth, type BlankSpaceHorizon, type BlankSpacePocket } from "../lib/dgaBlankSpace";
import type { BlankSpaceWorkerRequest, BlankSpaceWorkerResponse } from "../workers/dgaBlankSpaceWorker";
import { HigButton, HigField, InfoHelp } from "./shared/HigControls";
import { InlineCollapsibleCard } from "./shared/InlineCollapsibleCard";
import { PanelHistoryScope } from "./shared/PanelHistoryScope";
import "./DgaBlankSpacePanel.css";

const percent = (value: number | null) => value === null ? "Unavailable" : `${(value * 100).toFixed(1)}%`;
const average = (value: number | null) => value === null ? "Unavailable" : value.toFixed(2);
const bounds = (low: number, high: number) => low === high ? `${low}` : `${low}-${high}`;
const pocketBounds = (pocket: BlankSpacePocket) => {
  const edge = pocket.contour[pocket.contour.length - 1];
  return bounds(edge.low, edge.high);
};
const driftLabel = (drift: number) => drift === 0 ? "Level" : `${drift > 0 ? "+" : ""}${drift} number / draw`;
const stateLabel = (row: BlankSpaceAudit) => row.invalidProjection ? "Leaves number field"
  : row.firstIntrusion ? `Intruded at +${row.firstIntrusion.step}${row.complete ? "" : "; horizon pending"}`
    : row.complete ? `Blank through +${row.horizon}` : `Open through +${row.available}; pending`;

function PocketMap({ analysis, audit, globalIndices }: { analysis: BlankSpaceAnalysis; audit: BlankSpaceAudit; globalIndices: Map<string, number> }) {
  const frame = useRef<HTMLDivElement>(null);
  const pocket = audit.pocket;
  useEffect(() => {
    const container = frame.current;
    const edge = pocket.contour[pocket.contour.length - 1];
    const centre = Math.round((edge.low + edge.high) / 2);
    const row = container?.querySelector<HTMLElement>(`tr[data-number="${centre}"]`);
    if (container && row) container.scrollTop += row.getBoundingClientRect().top - container.getBoundingClientRect().top - container.clientHeight / 2 + row.clientHeight / 2;
  }, [pocket, audit.horizon]);
  const historical = pocket.contour.map(gap => ({ date: gap.date, gap, projected: false }));
  const columns = [...historical, ...audit.projection.map(gap => ({ date: gap.date, gap, projected: true }))];
  const byDate = new Map(analysis.draws.map(draw => [draw.date, draw]));
  return <div ref={frame} className="blank-space__map-frame">
    <table className="blank-space__map windfall-table--custom-layout" aria-label="Blank-space contour and frozen projection">
      <thead><tr><th scope="col">Number</th>{columns.map(col => <th key={col.date} scope="col" data-projection={col.projected}>
        <span>{col.projected ? `+${audit.projection.find(row => row.date === col.date)!.step}` : `D${globalIndices.get(col.date) ?? "?"}`}</span>
        <time dateTime={col.date}>{col.date.slice(5)}</time>
      </th>)}</tr></thead>
      <tbody>{Array.from({ length: 45 }, (_, i) => i + 1).map(number => <tr key={number} data-number={number}>
        <th scope="row">{number}</th>{columns.map(col => {
          const draw = byDate.get(col.date);
          const role = draw?.main.includes(number) ? "main" : draw?.supp.includes(number) ? "supp" : null;
          const inside = number >= col.gap.low && number <= col.gap.high;
          const boundary = !col.projected && (number === col.gap.low - 1 || number === col.gap.high + 1);
          const label = `${col.date}, number ${number}: ${draw ? role ?? "not drawn" : "not yet recorded"}${inside ? col.projected ? "; frozen projection" : "; observed blank contour" : boundary ? "; bounding hit" : ""}`;
          return <td key={col.date} data-inside={inside} data-projection={col.projected} data-edge={inside ? number === col.gap.low ? "top" : number === col.gap.high ? "bottom" : undefined : undefined}
            data-role={role ?? undefined} data-boundary={boundary} aria-label={label} title={label}>
            <span>{role === "main" ? "M" : role === "supp" ? "S" : !draw ? "?" : ""}</span>
          </td>;
        })}
      </tr>)}</tbody>
    </table>
  </div>;
}

function PocketView({ analysis, horizon, globalIndices }: { analysis: BlankSpaceAnalysis; horizon: BlankSpaceHorizon; globalIndices: Map<string, number> }) {
  const [inspected, setInspected] = useState<string | null>(null);
  const [inspectionRequest, setInspectionRequest] = useState(0);
  const inspectionSection = useRef<HTMLElement>(null);
  const inspectionId = useId();
  const [sort, setSort] = useState<{ key: "date" | "width" | "span" | "hits"; descending: boolean }>({ key: "date", descending: true });
  const [limit, setLimit] = useState(30);
  const rows = useMemo(() => analysis.audits.filter(row => row.horizon === horizon), [analysis, horizon]);
  const audit = rows.find(row => row.pocket.id === inspected) ?? rows.find(row => row.pocket.id === analysis.latest[0]?.id) ?? rows[rows.length - 1];
  const sorted = useMemo(() => [...rows].sort((a, b) => {
    const value = (row: BlankSpaceAudit) => sort.key === "width" ? row.pocket.width : sort.key === "span" ? row.pocket.contour.length : sort.key === "hits" ? row.hits : row.pocket.cutoffIndex;
    return (value(a) - value(b)) * (sort.descending ? -1 : 1) || a.pocket.id.localeCompare(b.pocket.id);
  }), [rows, sort]);
  const sortButton = (key: typeof sort.key, label: string) => <button type="button" onClick={() => setSort(current => ({ key, descending: current.key === key ? !current.descending : true }))}>
    {label}{sort.key === key ? sort.descending ? " ↓" : " ↑" : ""}
  </button>;
  const summary = analysis.summary.find(row => row.horizon === horizon)!.result;
  // A standing count, so the trials accumulate without anyone having to remember to look.
  const monthEnd = useMemo(() => buildMonthEndPocketCounter(analysis), [analysis]);
  const groups = useMemo(() => Array.from({ length: 14 }, (_, i) => {
    const ordinal = i + 1;
    return { ordinal, result: summarizeBlankSpaceAudits(rows.filter(row => row.targetOrdinal === ordinal)) };
  }).filter(row => row.result.checks > 0), [rows]);
  const inspect = (pocket: BlankSpacePocket) => {
    setInspected(pocket.id);
    setInspectionRequest(request => request + 1);
  };
  useEffect(() => {
    if (!inspectionRequest || !inspectionSection.current) return;
    inspectionSection.current.focus({ preventScroll: true });
    inspectionSection.current.scrollIntoView({ block: "start", behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [inspectionRequest]);
  return <>
    <p className="blank-space__notice"><strong>Observe-only · {analysis.version}.</strong> No selections, exclusions, scores or generator settings are changed.</p>
    <div className="blank-space__summary" aria-label="Blank-space replay summary">
      <div><span>Fully observed checks</span><strong>{summary.checks}</strong><small>{summary.cutoffs} distinct cutoff draws</small></div>
      <div><span>Stayed blank through +{horizon}</span><strong>{percent(summary.checks ? summary.empty / summary.checks : null)}</strong><small>{summary.empty}/{summary.checks} pocket checks</small></div>
      <div><span>Exact fair-draw reference</span><strong>{percent(summary.expectedEmpty)}</strong><small>Accounts for projected width at each step</small></div>
      <div><span>Drought-matched comparison</span><strong>{summary.matchedChecks ? `${percent(summary.matchedPocketEmpty / summary.matchedChecks)} vs ${percent(summary.matchedControlEmpty / summary.matchedChecks)}` : "Unavailable"}</strong><small>Pockets vs reference · same {summary.matchedChecks} checks</small></div>
    </div>
    <p className="blank-space__note">One check is one frozen pocket. Checks can share cells and future draws; they are not independent evidence. These exploratory rates are not calibrated forecasts. {rows.filter(row => !row.complete).length} checks are pending or leave the number field and are excluded from the summary.
      A longer forward check is not a stronger test: the observed rate and the fair-draw reference both fall towards zero as the horizon grows, because a wider span of draws is nearly certain to intrude somewhere, and more projections drift off the 1-45 field and are discarded. On this history both rates are already at 0.0% by +13. Read each horizon against its own fair reference, never against another horizon's.</p>

    <section className="blank-space__section" aria-label="Month-end pocket hypothesis">
      <h4>Month-end hypothesis · standing count</h4>
      <p>Written down {MONTH_END_POCKET_HYPOTHESIS_DATE}: a pocket still alive at the last draw of a month is terminated at the first draw of the next. One month-end is one trial however many pockets were alive there, because a single draw decides them all.</p>
      <div className="blank-space__summary" aria-label="Month-end hypothesis counts">
        <div><span>Since it was written down</span><strong>{monthEnd.after.allTerminated}/{monthEnd.after.trials}</strong><small>the only trials that can test it</small></div>
        <div><span>Ordinary draw, for comparison</span><strong>{percent(monthEnd.baseline.rate)}</strong><small>{monthEnd.baseline.allTerminated}/{monthEnd.baseline.trials} cutoffs away from a month end</small></div>
        <div><span>Before it was written down</span><strong>{monthEnd.before.allTerminated}/{monthEnd.before.trials}</strong><small>produced the idea, so not evidence for it</small></div>
      </div>
      <p className="blank-space__note">{describeMonthEndPocketCounter(monthEnd)}</p>
      {monthEnd.trials.length ? <div className="blank-space__scroll">
        <table><caption>Every month-end in this source that had a live pocket</caption>
          <thead><tr><th>Month-end</th><th>Decided by</th><th>Pockets</th><th>Outcome</th><th>Counts as</th></tr></thead>
          <tbody>{monthEnd.trials.map(trial => <tr key={trial.cutoff}>
            <th scope="row">{trial.cutoff}</th><td>{trial.nextDraw}</td><td>{trial.pockets}</td>
            <td>{trial.allTerminated ? "all terminated" : "one survived"}</td>
            <td>{trial.era === "after" ? "evidence" : "idea only"}</td>
          </tr>)}</tbody></table>
      </div> : <p>No month-end in this source had a live pocket, so there is nothing to count yet.</p>}
    </section>

    <section className="blank-space__section" aria-label="Current blank pockets">
      <h4>Current pockets · cutoff {analysis.draws[analysis.draws.length - 1]?.date ?? "unavailable"}</h4>
      <div className="blank-space__choices">
        {analysis.latest.map(pocket => {
          const edge = pocket.contour[pocket.contour.length - 1];
          return <HigButton key={pocket.id} size="compact" aria-pressed={audit?.pocket.id === pocket.id} variant={audit?.pocket.id === pocket.id ? "primary" : "secondary"} onClick={() => inspect(pocket)}>
            Numbers {bounds(edge.low, edge.high)} · {pocket.depthLimited ? "≥" : ""}{pocket.contour.length} draws
          </HigButton>;
        })}
      </div>
      {!analysis.latest.length && <p>No bounded empty corridor meets the three-draw, two-number minimum at this cutoff. No replacement region was invented. The most recent pocket from earlier in the history is shown below instead, headed "Historical pocket", so its last D column is older than the latest draw.</p>}
    </section>

    {audit && <section ref={inspectionSection} id={inspectionId} tabIndex={-1} className="blank-space__section blank-space__inspection" aria-label="Inspected blank pocket">
      <h4>{audit.pocket.cutoffIndex === analysis.draws.length - 1 ? "Current pocket" : "Historical pocket"} · {audit.pocket.cutoff} · numbers {pocketBounds(audit.pocket)}</h4>
      <p>Observed span {audit.pocket.depthLimited ? "at least " : ""}{audit.pocket.contour.length} draws · {audit.pocket.area} blank cells · frozen drift {driftLabel(audit.pocket.drift)} · <strong>{stateLabel(audit)}</strong>.</p>
      <p className="blank-space__note">Blue = observed empty contour; outlined M/S = bounding hits. A D column heading is that draw's chronological number in the full loaded real history, not its position in this pocket, the month or the history window, so the last D column is this pocket's own last draw and need not be the newest draw on record. Hatched + columns = frozen projection, not observed emptiness. M = main (red), S = supplementary (green), ? = no result. The width is held constant; drift follows only the last observed midpoint movement, capped at one number per draw. Not every possible irregular pocket is captured.</p>
      <PocketMap analysis={analysis} audit={audit} globalIndices={globalIndices} />
      <div className="blank-space__scroll">
        <table><caption>Frozen projection · target month has {audit.monthLength} scheduled draws; first target D{audit.targetOrdinal}</caption>
          <thead><tr><th>Step</th><th>Target date</th><th>Projected numbers</th><th>Drought-matched reference</th><th>Real result</th></tr></thead>
          <tbody>{audit.projection.map(row => {
            const actual = analysis.draws.find(draw => draw.date === row.date);
            const hits = actual ? [...actual.main.map(number => ({ number, role: "main" })), ...actual.supp.map(number => ({ number, role: "supp" }))].filter(hit => hit.number >= row.low && hit.number <= row.high) : null;
            return <tr key={row.step}><td>+{row.step}</td><td>{row.date}</td><td>{Array.from({ length: row.high - row.low + 1 }, (_, i) => row.low + i).join(", ")}</td>
              <td>{row.control?.join(", ") ?? "No exact drought match"}</td><td>{hits === null ? "Not recorded" : hits.length === 0 ? "Stayed blank" : hits.map((hit, i) => <span key={hit.number} className={`blank-space__hit blank-space__hit--${hit.role}`}>{i ? ", " : ""}{hit.number} {hit.role === "main" ? "M" : "S"}</span>)}</td></tr>;
          })}</tbody>
        </table>
      </div>
      {audit.invalidProjection && <p>The projection leaves 1-45 before the horizon ends; it cannot qualify as a successful blank check.</p>}
    </section>}

    <section className="blank-space__section">
      <h4>Historical projection audit</h4>
      <p className="blank-space__note">Observed intrusions are recorded, not erased by a newly fitted contour. A pending horizon never counts as a successful blank outcome. Inspect opens that pocket's map and projection table above. It changes this view only.</p>
      <div className="blank-space__scroll">
        <table><thead><tr><th aria-sort={sort.key === "date" ? sort.descending ? "descending" : "ascending" : "none"}>{sortButton("date", "Cutoff")}</th><th>First target</th><th>Numbers at cutoff</th><th>{sortButton("width", "Width")}</th><th>{sortButton("span", "Observed span")}</th><th>Drift</th><th>Outcome</th><th>{sortButton("hits", "Real hits")}</th><th>First intrusion</th><th>Inspect</th></tr></thead>
          <tbody>{sorted.slice(0, limit).map(row => <tr key={row.pocket.id} aria-selected={audit?.pocket.id === row.pocket.id}>
            <td>{row.pocket.cutoff}</td><td>D{row.targetOrdinal}/{row.monthLength}</td><td>{pocketBounds(row.pocket)}</td><td>{row.pocket.width}</td>
            <td>{row.pocket.depthLimited ? "≥" : ""}{row.pocket.contour.length}</td><td>{driftLabel(row.pocket.drift)}</td><td>{stateLabel(row)}</td><td>{row.available ? row.hits : "Not recorded"}</td>
            <td>{row.firstIntrusion ? <>{row.firstIntrusion.date}: {row.firstIntrusion.numbers.map((hit, i) => <span key={hit.number} className={`blank-space__hit blank-space__hit--${hit.role}`}>{i ? ", " : ""}{hit.number} {hit.role === "main" ? "M" : "S"}</span>)}</> : row.complete ? "None in horizon" : "Not observed yet"}</td>
            <td><HigButton size="compact" className="blank-space__inspect-button" variant={audit?.pocket.id === row.pocket.id ? "primary" : "secondary"}
              aria-pressed={audit?.pocket.id === row.pocket.id} aria-controls={inspectionId} onClick={() => inspect(row.pocket)}>
              {audit?.pocket.id === row.pocket.id ? "Inspecting" : "Inspect"}
            </HigButton></td>
          </tr>)}</tbody>
        </table>
      </div>
      <p className="blank-space__note">Showing {Math.min(limit, sorted.length)} of {sorted.length} checks. {summary.hitsPerCheck !== null ? `Observed hits/check ${average(summary.hitsPerCheck)} vs fair ${average(summary.expectedHitsPerCheck)}. Fewer hits means better avoidance, not more winning numbers.` : "No fully observed checks yet."}</p>
      {limit < sorted.length && <HigButton size="compact" onClick={() => setLimit(current => current + 50)}>Show more audit rows</HigButton>}
    </section>

    <details className="blank-space__method"><summary>Draw-stage results and fixed methodology</summary>
      <div className="blank-space__scroll"><table><caption>First projected draw ordinal · available month lengths pooled</caption><thead><tr><th>Stage</th><th>Pocket checks</th><th>Cutoff draws</th><th>Stayed blank</th><th>Fair expectation</th></tr></thead><tbody>{groups.map(({ ordinal, result }) => <tr key={ordinal}><th scope="row">D{ordinal}</th><td>{result.checks}</td><td>{result.cutoffs}</td><td>{percent(result.empty / result.checks)}</td><td>{percent(result.expectedEmpty)}</td></tr>)}</tbody></table></div>
      <p>DBSP-1 links bounded gaps backwards using overlap, with each boundary allowed to move at most two numbers per recorded draw. The largest intersection-over-union wins; ties use midpoint distance, then the lower-number gap. Both bounding points are real main/supp hits. At least three linked draws and two current numbers are required. The contour stops at the chosen depth or a schedule gap; an observed span touching that boundary is lower-bounded, not a known lifetime.</p>
      <p>For projection, keep the latest width and round the last midpoint movement away from zero at half a number, capped at ±1. Clip to 1-45 without wrapping. Each future mask is frozen before any target result is checked. The fair empty reference is the product of C(45-w,8)/C(45,8) over the projected widths w. No simulated draws are generated.</p>
      <p>The reference chooses a different number for each projected number, outside that step's projected set, with exactly the same known current drought at the cutoff. Numeric order resolves ties; unknown or insufficient matches make the comparison unavailable, with no fallback. This deterministic reference is not random evidence or a trained predictor. Pockets and references are compared on the same complete checks only.</p>
      <p>Historical checkpoints are reconstructed today using only the rows available at each cutoff; they are not saved pre-draw forecasts. All history includes the opening partial month because this is a consecutive-draw geometry test, not a completed-month model. Local source/depth changes are retrospective experiments. Appending a real result extends the audit; it never changes the detector's rules, learns a winning setting or promotes an exclusion.</p>
    </details>
    {analysis.warnings.length > 0 && <div role="note">{analysis.warnings.map(warning => <p key={warning}>{warning}</p>)}</div>}
  </>;
}

function BlankSpaceLoader({ history, allHistory, asOfDate }: { history: Draw[]; allHistory: Draw[]; asOfDate: string }) {
  const [depth, setDepth] = useState<BlankSpaceDepth>(13);
  const [horizon, setHorizon] = useState<BlankSpaceHorizon>(3);
  const [result, setResult] = useState<BlankSpaceAnalysis | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const globalIndices = useMemo(() => new Map(allHistory.map((draw, index) => [portfolioIsoDate(draw.date), index + 1])), [allHistory]);
  useEffect(() => {
    let active = true, worker: Worker | undefined;
    setResult(null); setError("");
    try {
      worker = new Worker(new URL("../workers/dgaBlankSpaceWorker.ts", import.meta.url), { type: "module" });
      worker.onmessage = ({ data }: MessageEvent<BlankSpaceWorkerResponse>) => {
        if (!active) return;
        if ("result" in data) setResult(data.result); else setError(data.error);
        worker?.terminate();
      };
      worker.onerror = worker.onmessageerror = () => {
        if (active) setError("The blank-space audit could not finish. No result was substituted.");
        worker?.terminate();
      };
      const request: BlankSpaceWorkerRequest = { history, depth, asOfDate };
      worker.postMessage(request);
    } catch {
      worker?.terminate(); setError("This browser could not start the background audit. No result was substituted.");
    }
    return () => { active = false; worker?.terminate(); };
  }, [history, depth, asOfDate, retry]);
  return <div className="blank-space">
    <div className="blank-space__controls">
      <HigField label="Contour depth (local)"><select value={depth} onChange={event => setDepth(Number(event.target.value) as BlankSpaceDepth)}>{[6, 13, 26].map(n => <option key={n} value={n}>{n} draws</option>)}</select></HigField>
      <HigField label="Forward check"><select value={horizon} onChange={event => setHorizon(Number(event.target.value) as BlankSpaceHorizon)}>{BLANK_SPACE_HORIZONS.map(n => <option key={n} value={n}>Next {n} {n === 1 ? "draw" : "draws"}</option>)}</select></HigField>
      <InfoHelp label="About blank-space pockets">This first detector traces bounded, overlapping empty column gaps. It does not force a hexagon or claim to identify every irregular void. The hatched future corridor is a fixed hypothesis, not an observed empty area. Read Draw-stage results and fixed methodology for the exact detector, projection and drought-match rules.</InfoHelp>
    </div>
    {error ? <div role="alert"><p>{error}</p><HigButton onClick={() => setRetry(n => n + 1)}>Retry audit</HigButton></div> : !result ? <p role="status">Reading real history and freezing past-only blank-space checks…</p> : <PocketView key={`${depth}:${history[0]?.date}:${history.length}`} analysis={result} horizon={horizon} globalIndices={globalIndices} />}
  </div>;
}

export function DgaBlankSpacePanel({ history, activeHistory, asOfDate }: { history: Draw[]; activeHistory: Draw[]; asOfDate: string }) {
  return <InlineCollapsibleCard id="dga-blank-space" title="DGA Blank-Space Persistence Lab" subtitle="Observe-only empty-pocket contours and prior-only forward checks"
    collapsedSummary="Inspect blank regions bounded by real drawn points. No OGA replacement, automatic exclusions or generation influence.">
    <PanelHistoryScope history={activeHistory} allHistory={history} panelLabel="Blank-space lab">{({ draws, allDraws }) => <BlankSpaceLoader history={draws} allHistory={allDraws} asOfDate={asOfDate} />}</PanelHistoryScope>
  </InlineCollapsibleCard>;
}
