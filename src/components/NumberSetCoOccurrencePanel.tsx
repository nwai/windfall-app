import React, { useMemo, useState } from "react";

import type { Draw } from "../types";
import {
  CO_OCCURRENCE_MAX_SET,
  CO_OCCURRENCE_POOL,
  buildCoOccurrenceReport,
  type CoOccurrenceScopeResult,
} from "../lib/numberSetCoOccurrence";
import { HigButton, InfoHelp } from "./shared/HigControls";

interface NumberSetCoOccurrencePanelProps {
  history: Draw[];
}

const panelStyle: React.CSSProperties = { display: "grid", gap: 12 };
const mutedStyle: React.CSSProperties = { color: "#52606d", fontSize: 12.5, lineHeight: 1.45 };
const gridStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, minmax(38px, 1fr))",
  gap: 4,
};
const cardStyle: React.CSSProperties = {
  border: "1px solid #dbe4ee", borderRadius: 10, padding: "10px 12px", background: "#fbfdff",
};
const figureStyle: React.CSSProperties = { fontVariantNumeric: "tabular-nums", fontWeight: 850, color: "#0f172a" };

const verdictTone: Record<CoOccurrenceScopeResult["verdict"], { background: string; border: string; color: string; label: string }> = {
  impossible: { background: "#f3f4f6", border: "#d4d8dd", color: "#424a53", label: "Cannot happen" },
  never: { background: "#f3f4f6", border: "#d4d8dd", color: "#424a53", label: "Never" },
  ordinary: { background: "#eef6ff", border: "#cfe3f7", color: "#155a8a", label: "Ordinary" },
  high: { background: "#fff7e6", border: "#f2dcb3", color: "#8a5a11", label: "High for one set" },
  unusual: { background: "#fdeef0", border: "#f3c8ce", color: "#8a1f2d", label: "High, but see the count of chances" },
};

const numberButtonStyle = (selected: boolean, disabled: boolean): React.CSSProperties => ({
  padding: "5px 0",
  borderRadius: 8,
  border: `1px solid ${selected ? "#155a8a" : "#d4dde7"}`,
  background: selected ? "#155a8a" : disabled ? "#f4f6f8" : "#ffffff",
  color: selected ? "#ffffff" : disabled ? "#9aa5b1" : "#0f172a",
  fontWeight: selected ? 850 : 600,
  fontSize: 12.5,
  cursor: disabled ? "not-allowed" : "pointer",
  fontVariantNumeric: "tabular-nums",
});

const ScopeCard: React.FC<{ title: string; result: CoOccurrenceScopeResult }> = ({ title, result }) => {
  const tone = verdictTone[result.verdict];
  return (
    <div style={cardStyle}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
        <strong style={{ fontSize: 13.5, color: "#0f172a" }}>{title}</strong>
        <span style={{ border: `1px solid ${tone.border}`, background: tone.background, color: tone.color, borderRadius: 999, padding: "2px 8px", fontSize: 11.5, fontWeight: 850 }}>
          {tone.label}
        </span>
      </div>
      <div style={{ display: "flex", gap: 18, marginTop: 8, flexWrap: "wrap" }}>
        <div>
          <div style={mutedStyle}>Drawn together</div>
          <div style={{ ...figureStyle, fontSize: 22 }}>{result.together}</div>
        </div>
        <div>
          <div style={mutedStyle}>Chance expects</div>
          <div style={{ ...figureStyle, fontSize: 22, color: "#52606d" }}>{result.expected.toFixed(2)}</div>
        </div>
      </div>
      <p style={{ ...mutedStyle, marginTop: 8, marginBottom: 0 }}>{result.headline}</p>
    </div>
  );
};

export const NumberSetCoOccurrencePanel: React.FC<NumberSetCoOccurrencePanelProps> = ({ history }) => {
  const [selected, setSelected] = useState<number[]>([]);
  const [showDates, setShowDates] = useState(false);

  const report = useMemo(() => buildCoOccurrenceReport(selected, history), [history, selected]);
  const full = selected.length >= CO_OCCURRENCE_MAX_SET;

  const toggle = (number: number) => setSelected((previous) => (
    previous.includes(number)
      ? previous.filter((kept) => kept !== number)
      : previous.length >= CO_OCCURRENCE_MAX_SET ? previous : [...previous, number].sort((a, b) => a - b)
  ));

  return (
    <section style={panelStyle} aria-label="Number set co-occurrence">
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "flex-start" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <strong style={{ color: "#0f172a", fontSize: 15 }}>Number set co-occurrence</strong>
            <InfoHelp label="Number set co-occurrence help">
              Counts how often a chosen set of numbers has been drawn together, and shows beside it how often chance
              alone would manage the same thing. A count on its own means very little: any particular three numbers are
              expected together only once or twice in a few hundred draws, and about a fifth of all possible triples have
              never appeared together at all. This panel is a description of what happened, not a prediction, and a high
              count here has never been shown to improve the odds of anything.
            </InfoHelp>
          </div>
          <div style={mutedStyle}>
            Choose 2 to {CO_OCCURRENCE_MAX_SET} numbers. Counts cover all {report.drawsConsidered} real draws loaded; simulated rows are excluded.
          </div>
        </div>
        <span style={{ border: "1px solid #cfe3f7", borderRadius: 999, padding: "2px 8px", background: "#eef6ff", color: "#155a8a", fontSize: 12, fontWeight: 850 }}>
          Observe-only
        </span>
      </div>

      <div style={gridStyle}>
        {Array.from({ length: CO_OCCURRENCE_POOL }, (_, index) => index + 1).map((number) => {
          const isSelected = selected.includes(number);
          const disabled = full && !isSelected;
          return (
            <button
              key={number}
              type="button"
              aria-pressed={isSelected}
              aria-label={`Number ${number}`}
              disabled={disabled}
              onClick={() => toggle(number)}
              style={numberButtonStyle(isSelected, disabled)}
            >
              {number}
            </button>
          );
        })}
      </div>

      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <HigButton onClick={() => setSelected([])} disabled={selected.length === 0}>Clear</HigButton>
        <span style={mutedStyle}>
          {selected.length === 0 ? "Nothing chosen yet." : `Chosen: ${selected.join(", ")}`}
          {full ? ` — ${CO_OCCURRENCE_MAX_SET} is the most there can be, because a draw holds eight numbers.` : ""}
        </span>
      </div>

      {report.problem ? (
        <p style={{ ...mutedStyle, margin: 0 }}>{report.problem}</p>
      ) : (
        <>
          <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))" }}>
            <ScopeCard title="Among all eight drawn numbers" result={report.eight} />
            <ScopeCard title="Among the six main numbers only" result={report.mains} />
          </div>

          <div style={cardStyle}>
            <strong style={{ fontSize: 13.5, color: "#0f172a" }}>How this compares with every other set of {report.numbers.length}</strong>
            <ul style={{ ...mutedStyle, margin: "8px 0 0", paddingLeft: 18 }}>
              <li>
                <span style={figureStyle}>{report.distribution.neverTogether.toLocaleString()}</span> of the{" "}
                <span style={figureStyle}>{report.distribution.comparableSets.toLocaleString()}</span> possible sets of{" "}
                {report.numbers.length} have never been drawn together
                {report.distribution.comparableSets > 0
                  ? ` (${(100 * report.distribution.neverTogether / report.distribution.comparableSets).toFixed(1)}%)`
                  : ""}.
              </li>
              <li>
                The busiest reaches <span style={figureStyle}>{report.distribution.busiestCount}</span>
                {report.distribution.busiestExample.length > 0 ? ` — for example ${report.distribution.busiestExample.join(", ")}` : ""}.
                Among sets that appeared at all, the middle count is <span style={figureStyle}>{report.distribution.medianWhenSeen}</span>.
              </li>
              <li>
                <span style={figureStyle}>{report.distribution.setsAtLeastThisMany.toLocaleString()}</span> sets reach this set&rsquo;s
                count of {report.eight.together} or higher, against the{" "}
                <span style={figureStyle}>{Math.round(report.eight.expectedSetsAtLeastThisMany).toLocaleString()}</span> a fair machine would push that high.
              </li>
            </ul>
          </div>

          {report.pairs.length > 0 && (
            <div style={cardStyle}>
              <strong style={{ fontSize: 13.5, color: "#0f172a" }}>Its pairs, among all eight</strong>
              <div style={{ ...mutedStyle, marginTop: 2 }}>A set can be rare while every pair inside it is ordinary.</div>
              <div style={{ display: "grid", gap: 4, marginTop: 8, gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))" }}>
                {report.pairs.map(({ pair, together, expected }) => (
                  <div key={pair.join("-")} style={{ ...mutedStyle, display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <span>{pair[0]} &amp; {pair[1]}</span>
                    <span><span style={figureStyle}>{together}</span> <span style={{ color: "#9aa5b1" }}>vs {expected.toFixed(2)}</span></span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {report.eight.dates.length > 0 && (
            <div>
              <HigButton onClick={() => setShowDates((open) => !open)}>
                {showDates ? "Hide the draws ▲" : `Show the ${report.eight.dates.length} draw${report.eight.dates.length === 1 ? "" : "s"} ▼`}
              </HigButton>
              {showDates && (
                <p style={{ ...mutedStyle, marginTop: 8, marginBottom: 0 }}>{report.eight.dates.join(" · ")}</p>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
};

export default NumberSetCoOccurrencePanel;
