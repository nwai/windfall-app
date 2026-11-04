import React from "react";
import type { PredictionCaptureGameScore } from "../lib/predictionCapture";
import { REPORTED_PRIZE_DIVISIONS, type JournalGamePrizeReport, type ReportedPrizeDivision } from "../lib/predictionGamePrizes";
import { HigField, InfoHelp } from "./shared/HigControls";
import "./PredictionGamePrizeStatus.css";

export function PredictionGamePrizeStatus({ index, score, targetDate, report, onReportChange }: {
  index: number;
  score?: PredictionCaptureGameScore;
  targetDate?: string;
  report?: JournalGamePrizeReport;
  onReportChange?: (enabled: boolean, division: ReportedPrizeDivision | null) => void;
}) {
  const winner = !!score && score.division !== "—";
  const disputed = !!report && !!score && (!winner || report.division !== null && report.division !== score.division);
  return <fieldset className="prediction-game-prize" aria-label={`Game ${index + 1} prize status`}>
    <legend>Prize status</legend>
    <label className={`prediction-game-prize__check${winner ? " prediction-game-prize__check--eligible" : ""}`}>
      <input type="checkbox" checked={winner} disabled aria-label={`Game ${index + 1} automatic prize qualification`} />
      <span>{score ? winner ? `Qualifies for ${score.division} · ${targetDate}` : `No qualifying prize · ${targetDate}` : "Automatic prize check pending valid target history"}</span>
    </label>
    {score ? <div>{score.mainHits} main + {score.suppHits} supp matches · calculated from loaded target history</div> : null}
    {onReportChange ? <>
      <label className="prediction-game-prize__check">
        <input type="checkbox" checked={!!report} aria-label={`Prize reported for game ${index + 1}`}
          onChange={event => onReportChange(event.target.checked, report?.division ?? (winner ? score!.division as ReportedPrizeDivision : null))} />
        <span>Prize reported by user</span>
      </label>
      {report ? <HigField label={`Reported division for game ${index + 1}`}>
        <select value={report.division ?? ""} onChange={event => onReportChange(true, (event.target.value || null) as ReportedPrizeDivision | null)}>
          <option value="">Division not specified</option>
          {REPORTED_PRIZE_DIVISIONS.map(division => <option key={division} value={division}>{division}</option>)}
        </select>
      </HigField> : null}
    </> : report ? <div>User-reported prize: {report.division ?? "division not specified"}</div> : null}
    {disputed ? <div className="prediction-game-prize__disagreement" role="status">The user report does not match this target's calculated result. The report is kept separately; it does not override scoring.</div> : null}
    <InfoHelp label={`Game ${index + 1} prize status help`}>Automatic qualification uses this entry's target draw, not whichever draw is latest today. It refreshes when valid real history is loaded or corrected. A qualifying combination does not prove a ticket was played or a payout received. User reports are separate outcome annotations, not selection reasons or verified scoring evidence; they can be changed after the prediction locks without changing its original timestamps or setup.</InfoHelp>
  </fieldset>;
}
