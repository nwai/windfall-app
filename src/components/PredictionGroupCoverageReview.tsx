import React from "react";
import type { PredictionCaptureBatch, PredictionCaptureBatchScore } from "../lib/predictionCapture";
import { AutomaticSetupReceipt } from "./AutomaticSetupReceipt";
import { JournalNumberGroup } from "./JournalNumberGroup";
import "./PredictionGroupCoverageReview.css";

export function PredictionGroupCoverageReview({ batch, score }: { batch: PredictionCaptureBatch; score: PredictionCaptureBatchScore }) {
  if (score.distinctGameCount < 2) return null;

  const { bestMainHits, expectedHits, worthReviewing, drawnNumbers } = score.groupCoverage;
  const contributingIds = new Set(drawnNumbers.flatMap(row => row.gameIds));
  const games = batch.games.map((game, index) => ({ game, label: `Game ${index + 1}` }));
  const contributors = games.filter(({ game }) => contributingIds.has(game.id));
  const runLinks = batch.runSnapshots.flatMap(run => {
    const labels = contributors.flatMap(({ game, label }) => game.provenance?.status === "matched"
      && game.provenance.runIds.includes(run.id) && run.rowIds.some(id => game.provenance.rowIds.includes(id)) ? [label] : []);
    return labels.length ? [{ run, labels }] : [];
  });
  const linkedLabels = new Set(runLinks.flatMap(({ labels }) => labels));
  const unknownLabels = contributors.filter(({ label }) => !linkedLabels.has(label)).map(({ label }) => label);
  const groupGap = 6 - score.coveredMainNumbers.length;
  const bestGameGap = 6 - bestMainHits;
  const gapLabel = (gap: number) => `${gap} ${gap === 1 ? "main" : "mains"} short`;

  return <section className="prediction-group-coverage" aria-label="Group coverage review">
    <div className="prediction-group-coverage__heading">
      <strong>Group Coverage Review</strong>
      {worthReviewing ? <span>Worth reviewing</span> : null}
    </div>
    <dl>
      <div><dt>Across all games</dt><dd>{score.coveredMainNumbers.length}/6 mains ({gapLabel(groupGap)})</dd></div>
      <div><dt>Best single game by mains</dt><dd>{bestMainHits}/6 mains ({gapLabel(bestGameGap)})</dd></div>
      <div><dt>Same-size random reference</dt><dd>{expectedHits.toFixed(2)}/8 expected hits for {score.uniquePlayedNumbers.length} unique picks</dd></div>
    </dl>
    <details>
      <summary>Number coverage and original run receipts</summary>
      <div className="prediction-group-coverage__table">
        <table>
          <thead><tr><th scope="col">Drawn number</th><th scope="col">Covered by</th></tr></thead>
          <tbody>{drawnNumbers.map(({ number, role, gameIds }) => <tr key={number}>
            <th scope="row"><JournalNumberGroup numbers={[number]} role={role} label={role === "main" ? "Main" : "Supp"} /></th>
            <td>{games.filter(({ game }) => gameIds.includes(game.id)).map(({ label }) => label).join(", ") || "Not covered"}</td>
          </tr>)}</tbody>
        </table>
      </div>
      {runLinks.map(({ run, labels }) => <AutomaticSetupReceipt key={run.id} snapshot={run.setupSnapshot}
        label={`${labels.join(", ")} · ${run.action} run · ${run.capturedAt}`} />)}
      {unknownLabels.length ? <p>{unknownLabels.join(", ")}: source unknown. Save-time settings are not generation receipts.</p> : null}
      <p>Coverage across different games is not a prize. The review flag marks at least five distinct draw numbers across a group of at least four distinct games. It does not establish a settings advantage.</p>
    </details>
  </section>;
}
