import React, { useMemo, useState } from "react";
import { NEIGHBOUR_RANK_METHODS, NEIGHBOUR_NUMBER_REPLAY, replayNeighbourNumbers, type NeighbourReplayCloud } from "../lib/previousNeighbourNumberReplay";
import type { NeighbourOccurrenceRow } from "../lib/previousNeighbourOccurrenceAudit";
import { HigField, InfoHelp } from "./shared/HigControls";
import { InlineCollapsibleCard } from "./shared/InlineCollapsibleCard";

const methodLabels = { numberHistory: "Number history", droughtLength: "Drought length" } as const;
const formatHits = (hits: number | null) => hits === null ? "—" : hits.toFixed(2);
const formatDifference = (delta: number | null) => {
  if (delta === null) return "—";
  return Math.abs(delta) < 0.005 ? "0.00" : `${delta > 0 ? "+" : ""}${delta.toFixed(2)}`;
};

function ReplayResults({ rows, cloud }: { rows: readonly NeighbourOccurrenceRow[]; cloud: NeighbourReplayCloud }) {
  const replay = useMemo(() => replayNeighbourNumbers(rows, cloud), [rows, cloud]);
  const latest = replay.trials[replay.trials.length - 1];
  if (!latest) return <p role="status">{rows.length <= NEIGHBOUR_NUMBER_REPLAY.warmup
    ? `${rows.length} eligible historical transitions. The replay needs ${NEIGHBOUR_NUMBER_REPLAY.warmup} to train and at least one later draw to test.`
    : "No test draw had more than eight eligible numbers in this cloud."}</p>;

  return <>
    <p role="status">{replay.trials.length} real test draws · {replay.trials[0].date} to {latest.date}
      {replay.noChoiceDraws > 0 && ` · ${replay.noChoiceDraws} skipped with eight or fewer eligible numbers`}</p>
    <div className="neighbour-occurrence-scroll neighbour-replay-scroll" tabIndex={0} role="region" aria-label="Neighbour ranking replay results, scrollable">
      <table aria-label="Neighbour ranking replay comparison">
        <thead><tr>
          <th scope="col">Method</th><th scope="col">Hits per draw</th>
          <th scope="col">vs equal choice</th><th scope="col">95% range</th>
          <th scope="col">Earlier half</th><th scope="col">Later half</th>
        </tr></thead>
        <tbody>
          <tr><th scope="row">Equal choice</th><td>{formatHits(replay.equalChoiceMean)}</td>
            <td>Reference</td><td>—</td><td>—</td><td>—</td></tr>
          {replay.summaries.map(({ method, comparison, meanHits }) => <tr key={method}>
            <th scope="row">{methodLabels[method]}</th><td>{formatHits(meanHits)}</td>
            <td>{formatDifference(comparison.mean)}</td>
            <td>{comparison.interval95 ? comparison.interval95.map(formatDifference).join(" to ") : "Thin sample"}</td>
            <td>{formatDifference(comparison.earlierMean)}</td><td>{formatDifference(comparison.laterMean)}</td>
          </tr>)}
        </tbody>
      </table>
    </div>
    <p className="neighbour-replay-note">Both halves show hits per draw above or below equal choice. A 95% range that includes zero leaves the difference unresolved.</p>
    <div className="neighbour-replay-latest" aria-label="Latest scored neighbour replay draw">
      <strong>Latest scored draw: D{latest.drawId} · {latest.date}</strong>
      <p>{latest.actualCloudHits} actual hits in a {latest.cloudSize}-number cloud · {formatHits(latest.equalChoiceHits)} equal-choice hits · {latest.knownDroughts}/{latest.cloudSize} known drought lengths</p>
      <dl>
        {NEIGHBOUR_RANK_METHODS.map(method => {
          const result = latest.methods[method];
          return <React.Fragment key={method}>
            <dt>{methodLabels[method]} · {formatHits(result.hits)} hits</dt>
            <dd>{result.included.length ? result.included.join(", ") : "None above the tie"}
              {result.tied.length > 0 && <span> · {result.tieSlots} of {result.tied.length} tied: {result.tied.join(", ")}</span>}
            </dd>
          </React.Fragment>;
        })}
      </dl>
    </div>
  </>;
}

export function PreviousNeighbourNumberReplay({ rows }: { rows: readonly NeighbourOccurrenceRow[] }) {
  const [cloud, setCloud] = useState<NeighbourReplayCloud>("either");
  return <InlineCollapsibleCard id="previous-neighbour-number-replay" title="Neighbour Number Ranking Replay"
    subtitle="Top eight vs equal choice · observe-only" collapsedLabel="View replay">
    <div className="neighbour-occurrence">
      <div className="neighbour-occurrence-controls">
        <HigField label="Replay cloud">
          <select value={cloud} onChange={event => setCloud(event.currentTarget.value as NeighbourReplayCloud)}>
            <option value="either">Either distance</option>
            <option value="pm1">±1 targets</option>
            <option value="pm2">±2 targets</option>
          </select>
        </HigField>
        <InfoHelp label="About the equal-choice replay">
          Both rankings use only earlier draws to choose eight numbers from the same eligible cloud. Equal choice is the exact average over all eight-number selections from that cloud, scored against the same real draw. Ties share credit at the cutoff. No simulated draw or future result is used for ranking.
        </InfoHelp>
      </div>
      <p>{NEIGHBOUR_NUMBER_REPLAY.version} · {NEIGHBOUR_NUMBER_REPLAY.warmup} training transitions before scoring · No generation influence</p>
      <ReplayResults rows={rows} cloud={cloud} />
    </div>
  </InlineCollapsibleCard>;
}
