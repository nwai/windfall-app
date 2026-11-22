import React, { useMemo, useState } from "react";
import type { Draw } from "../types";
import { downloadCsvFallback } from "../lib/drawHistory";
import { analyzeNeighbourOccurrence, neighbourOccurrenceCsv, type NeighbourOccurrenceRow } from "../lib/previousNeighbourOccurrenceAudit";
import { HigButton, HigField, InfoHelp } from "./shared/HigControls";
import { InlineCollapsibleCard } from "./shared/InlineCollapsibleCard";
import { PreviousNeighbourNumberReplay } from "./PreviousNeighbourNumberReplay";
import "./PreviousNeighbourOccurrenceAudit.css";

const columns = [
  { key: "drawId", label: "Draw ID" },
  { key: "date", label: "Date" },
  { key: "ordinal", label: "Month position" },
  { key: "pm1Hits", label: "±1 hits" },
  { key: "pm1Numbers", label: "±1 matched numbers" },
  { key: "pm2Hits", label: "±2 hits" },
  { key: "pm2Numbers", label: "±2 matched numbers" },
  { key: "bothHits", label: "Both distances" },
  { key: "uniqueHits", label: "Numbers matched" },
  { key: "uniqueNumbers", label: "±1 or ±2 numbers" },
  { key: "cloudSize", label: "Cloud size" },
  { key: "expectedHits", label: "Expected hits" },
] as const;

type SortKey = typeof columns[number]["key"];
type RowFilter = "all" | "neither" | "no-pm1" | "no-pm2";
const showNumbers = (numbers: readonly number[]) => numbers.length ? numbers.join(", ") : "None";
const percent = (rate: number) => `${(100 * rate).toFixed(2)}%`;

function compareNumberLists(left: readonly number[], right: readonly number[]): number {
  for (let i = 0; i < Math.min(left.length, right.length); i += 1) {
    if (left[i] !== right[i]) return left[i] - right[i];
  }
  return left.length - right.length;
}

function OccurrenceTable({ rows }: { rows: NeighbourOccurrenceRow[] }) {
  const [filter, setFilter] = useState<RowFilter>("all");
  const [sort, setSort] = useState<{ key: SortKey; ascending: boolean }>({ key: "drawId", ascending: false });
  const [inspectId, setInspectId] = useState<number | null>(null);
  const shown = useMemo(() => rows.filter(row => {
    if (filter === "neither") return row.uniqueHits === 0;
    if (filter === "no-pm1") return row.pm1Hits === 0;
    if (filter === "no-pm2") return row.pm2Hits === 0;
    return true;
  }).sort((a, b) => {
    const key = sort.key;
    const delta = key === "pm1Numbers" || key === "pm2Numbers" || key === "uniqueNumbers" ? compareNumberLists(a[key], b[key])
      : key === "date" ? a.date.localeCompare(b.date) : a[key] - b[key];
    return (sort.ascending ? delta : -delta) || b.drawId - a.drawId;
  }), [rows, filter, sort]);
  const inspected = shown.find(row => row.drawId === inspectId);
  const averageShown = (key: "pm1Hits" | "pm2Hits" | "bothHits") => shown.length
    ? (shown.reduce((sum, row) => sum + row[key], 0) / shown.length).toFixed(2)
    : "n/a";

  return <>
    <div className="neighbour-occurrence-controls">
      <HigField label="Show draws">
        <select value={filter} onChange={event => { setFilter(event.currentTarget.value as RowFilter); setInspectId(null); }}>
          <option value="all">All tested draws</option>
          <option value="neither">No ±1 or ±2 hits</option>
          <option value="no-pm1">No ±1 hits</option>
          <option value="no-pm2">No ±2 hits</option>
        </select>
      </HigField>
      <HigButton size="compact" disabled={!shown.length} onClick={() =>
        downloadCsvFallback("neighbour-occurrence-audit.csv", neighbourOccurrenceCsv(shown))
      }>Download CSV</HigButton>
      <span role="status">{shown.length} of {rows.length} tested draws shown</span>
    </div>
    <div className="neighbour-occurrence-scroll" tabIndex={0} role="region" aria-label="Draw-by-draw neighbour results, scrollable">
      <table aria-label="Draw-by-draw neighbour results">
        <thead><tr>{columns.map(({ key, label }) => <th key={key} scope="col" data-column={key}
          aria-sort={sort.key === key ? sort.ascending ? "ascending" : "descending" : undefined}>
          <span className="windfall-sortable-header">
            <HigButton size="compact" variant="quiet" className="windfall-table-sort-button"
              aria-label={`Sort by ${label}`} onClick={() => setSort(current => ({
                key, ascending: key === current.key ? !current.ascending : !["drawId", "date"].includes(key),
              }))}>
              {label}<span aria-hidden="true">{sort.key === key ? sort.ascending ? " ↑" : " ↓" : " ↕"}</span>
            </HigButton>
            {key === "uniqueHits" && <InfoHelp label="About Numbers matched">
              Counts each drawn number that was 1 or 2 away from a number in the source draw or draws. A number that qualifies at both distances still counts once.
              For example, 4 ±1 hits and 4 ±2 hits with one number in both groups gives 7 numbers matched.
            </InfoHelp>}
            {key === "expectedHits" && <InfoHelp label="About Expected hits">
              The random baseline for this row: 8 × cloud size ÷ 45. It uses only the source draws, not the actual hits. A cloud of 25 numbers would average 4.44 hits across random draws; that is not a prediction of which numbers will appear.
            </InfoHelp>}
          </span>
        </th>)}</tr>
          <tr className="neighbour-occurrence-averages">
            <th scope="row" colSpan={3}>Averages (shown draws)</th>
            <td data-column="pm1Hits">{averageShown("pm1Hits")}</td>
            <td data-column="pm1Numbers" />
            <td>{averageShown("pm2Hits")}</td>
            <td data-column="pm2Numbers" />
            <td>{averageShown("bothHits")}</td>
            <td />
            <td data-column="uniqueNumbers" />
            <td colSpan={2} />
          </tr>
        </thead>
        <tbody>{shown.map(row => <tr key={row.drawId} className={row.uniqueHits === 0 ? "neighbour-occurrence-zero" : undefined}>
          <th scope="row"><HigButton size="compact" variant={inspectId === row.drawId ? "primary" : "quiet"}
            aria-label={`Inspect draw D${row.drawId}`} aria-pressed={inspectId === row.drawId}
            onClick={() => setInspectId(current => current === row.drawId ? null : row.drawId)}>D{row.drawId}</HigButton></th>
          <td><time dateTime={row.date}>{row.date}</time></td>
          <td>D{row.ordinal}/{row.monthLength}</td>
          <td data-column="pm1Hits">{row.pm1Hits}</td>
          <td data-column="pm1Numbers">{showNumbers(row.pm1Numbers)}</td>
          <td>{row.pm2Hits}</td>
          <td data-column="pm2Numbers">{showNumbers(row.pm2Numbers)}</td>
          <td>{row.bothHits}</td>
          <td><strong>{row.uniqueHits}</strong></td>
          <td data-column="uniqueNumbers">{showNumbers(row.uniqueNumbers)}</td>
          <td>{row.cloudSize} / 45</td><td>{row.expectedHits.toFixed(2)}</td>
        </tr>)}</tbody>
      </table>
      {!shown.length && <p>No tested draws match this filter.</p>}
    </div>
    {inspected && <div className="neighbour-occurrence-detail" aria-label={`Draw D${inspected.drawId} inspection`}>
      <strong>D{inspected.drawId} · {inspected.date}</strong>
      <dl>
        <dt>Previous D{inspected.previousDrawId} ({inspected.previousDate})</dt><dd>{showNumbers(inspected.previousNumbers)}</dd>
        {inspected.earlierSource && <>
          <dt>Earlier source D{inspected.earlierSource.drawId} ({inspected.earlierSource.date})</dt><dd>{showNumbers(inspected.earlierSource.numbers)}</dd>
        </>}
        <dt>Drawn numbers</dt><dd>{showNumbers(inspected.drawnNumbers)}</dd>
        <dt>±1 matches</dt><dd>{showNumbers(inspected.pm1Numbers)}</dd>
        <dt>±2 matches</dt><dd>{showNumbers(inspected.pm2Numbers)}</dd>
        <dt>Random chance of any match for this cloud</dt><dd>{percent(inspected.expectedAnyHitRate)}</dd>
      </dl>
    </div>}
  </>;
}

export function PreviousNeighbourOccurrenceAudit({ history, lookbackDraws = 1 }: { history: readonly Draw[]; lookbackDraws?: 1 | 2 }) {
  const audit = useMemo(() => analyzeNeighbourOccurrence(history, lookbackDraws), [history, lookbackDraws]);
  const count = audit.rows.length;
  const noHits = count - audit.anyDraws;
  const sourceLabel = lookbackDraws === 1 ? "Previous 1 draw" : "Previous 2 draws";
  const summary = count
    ? `${sourceLabel} · ${audit.anyDraws} of ${count} tested draws had a ±1 or ±2 hit · ${noHits} had neither`
    : `${sourceLabel} · No consecutive valid draws to test`;
  return <><InlineCollapsibleCard id="previous-neighbour-occurrence-audit" title="Draw-by-draw neighbour audit"
    subtitle={summary} collapsedLabel="View draws">
    <div className="neighbour-occurrence">
      <p>Full recorded history · all eight numbers · {sourceLabel.toLowerCase()} on the draw schedule. Atlas scope and WFMQYH do not change this audit.</p>
      {count > 0 && <>
        <p className="neighbour-occurrence-summary">
          <span><strong>±1:</strong> {audit.pm1Draws}/{count}</span>
          <span><strong>±2:</strong> {audit.pm2Draws}/{count}</span>
          <span><strong>Either distance:</strong> {percent(audit.anyDraws / count)} observed vs {percent(audit.expectedAnyHitRate!)} random</span>
        </p>
        <p>Average numbers matched: <strong>{audit.averageHits!.toFixed(2)}</strong> observed vs <strong>{audit.averageExpectedHits!.toFixed(2)}</strong> random.
          Occurrence alone does not show prediction value.</p>
        <p className="neighbour-occurrence-summary">
          <span><strong>Average ±1 hits:</strong> {audit.averagePm1Hits!.toFixed(2)} observed vs {audit.averageExpectedPm1Hits!.toFixed(2)} random</span>
          <span><strong>Average ±2 hits:</strong> {audit.averagePm2Hits!.toFixed(2)} observed vs {audit.averageExpectedPm2Hits!.toFixed(2)} random</span>
        </p>
      </>}
      <p>{audit.validDraws} valid draws. {audit.validDraws > 0 && (lookbackDraws === 1
        ? "The first draw has no predecessor in history. " : "The first two draws cannot be tested with this lookback. ")}
        {audit.skippedForGap > 0 && `${audit.skippedForGap} target draw(s) could not be tested because a required scheduled predecessor was unavailable.`}</p>
      {audit.warnings.length > 0 && <p role="status">{audit.warnings.join(" ")}</p>}
      {count > 0 && <OccurrenceTable rows={audit.rows} />}
    </div>
  </InlineCollapsibleCard>
    <PreviousNeighbourNumberReplay rows={audit.rows} />
  </>;
}
