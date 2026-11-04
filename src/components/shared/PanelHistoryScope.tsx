import React, { useId, useMemo, useState } from "react";
import type { Draw } from "../../types";
import { portfolioIsoDate, preparePortfolioHistory } from "../../lib/evidencePortfolio";
import { formatIsoDateAsMdyy } from "../../lib/drawHistoryReview";
import { InfoHelp } from "./HigControls";
import "./PanelHistoryScope.css";

interface PanelHistoryView {
  draws: Draw[];
  allDraws: Draw[];
  sourceLabel: "WFMQYH" | "All history";
}

interface PanelHistoryScopeProps {
  history: readonly Draw[];
  allHistory: readonly Draw[];
  panelLabel: string;
  children: (view: PanelHistoryView) => React.ReactNode;
}

const rowIdentity = (draw: Draw) => JSON.stringify([
  portfolioIsoDate(draw.date),
  draw.main.slice().sort((a, b) => a - b),
  draw.supp.slice().sort((a, b) => a - b),
]);

export function PanelHistoryScope({ history, allHistory, panelLabel, children }: PanelHistoryScopeProps) {
  const id = useId();
  const [source, setSource] = useState<"window" | "all">("window");
  const allDraws = useMemo(() => preparePortfolioHistory(allHistory).draws, [allHistory]);
  const windowDraws = useMemo(() => {
    // A shortened slice must not rehabilitate a conflicting date rejected in full history.
    const eligible = new Set(allDraws.map(rowIdentity));
    return preparePortfolioHistory(history).draws.filter(draw => eligible.has(rowIdentity(draw)));
  }, [history, allDraws]);
  const draws = source === "all" ? allDraws : windowDraws;
  const sourceLabel = source === "all" ? "All history" : "WFMQYH";
  const omitted = (source === "all" ? allHistory.length : history.length) - draws.length;
  const dates = draws.length ? `${formatIsoDateAsMdyy(portfolioIsoDate(draws[0].date))} to ${formatIsoDateAsMdyy(portfolioIsoDate(draws[draws.length - 1].date))}` : "No eligible dates";

  return <div className="panel-history-scope">
    <div className="panel-history-scope__bar">
      <fieldset aria-label={`${panelLabel} history source`} aria-describedby={`${id}-summary`}>
        <legend>History source</legend>
        <label><input type="radio" name={id} checked={source === "window"} onChange={() => setSource("window")} />WFMQYH</label>
        <label><input type="radio" name={id} checked={source === "all"} onChange={() => setSource("all")} />All history</label>
      </fieldset>
      <div id={`${id}-summary`} className="panel-history-scope__summary" role="status">
        <strong>{sourceLabel} · {draws.length} eligible real {draws.length === 1 ? "draw" : "draws"}</strong>
        <span>{dates}{omitted > 0 ? ` · ${omitted} input ${omitted === 1 ? "row" : "rows"} omitted` : ""}</span>
      </div>
      <InfoHelp label={`About ${panelLabel} history source`}>
        This switch changes this panel only. It does not change global WFMQYH, selected numbers, exclusions, or generator settings.
        All history includes the partial opening month; it is not the baseline-month slice used by some learners.
        Only valid, scheduled, non-simulated six-main plus two-supplementary rows qualify. Duplicate dates count once;
        conflicting results on one date are excluded from both sources. Rows are ordered oldest to newest.
        These are descriptive comparisons, not new independent evidence or calibrated next-draw probabilities.
      </InfoHelp>
    </div>
    {!draws.length && <p role="status">No eligible real draws in this source. No other history was substituted.</p>}
    <div hidden={!draws.length}>{children({ draws, allDraws, sourceLabel })}</div>
  </div>;
}
