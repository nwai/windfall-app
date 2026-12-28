import React, { useMemo, useState } from "react";

import type { Draw } from "../types";
import {
  BATCH_PRIZE_DIVISIONS,
  BATCH_PRIZE_MEASURES,
  BATCH_PRIZE_MEASURE_LABELS,
  BATCH_PRIZE_NULL_DEFAULT_REPS,
  BATCH_PRIZE_NULL_SELECTION_CAVEAT,
  type BatchPrizeNullResult,
  computeBatchPrizeNull,
  exactMeasureProbability,
  intakeBatchLines,
} from "../lib/batchPrizeNull";
import { parsePastedCandidateNumbers } from "../lib/pasteWeightedCandidates";
import { sortDrawsByRecency } from "../lib/recentDraws";
import { HigButton, HigField, InfoHelp } from "./shared/HigControls";

interface BatchPrizeNullPanelProps {
  history: Draw[];
  /** Lines currently in the generator, offered so a batch need not be pasted. */
  generatedRows?: readonly (readonly number[])[];
}

const panelStyle: React.CSSProperties = { display: "grid", gap: 12 };
const mutedStyle: React.CSSProperties = { color: "#52606d", fontSize: 12.5, lineHeight: 1.45 };
const cardStyle: React.CSSProperties = {
  border: "1px solid #dbe4ee", borderRadius: 10, padding: "10px 12px", background: "#fbfdff",
};
const figureStyle: React.CSSProperties = {
  fontVariantNumeric: "tabular-nums", fontWeight: 850, color: "#0f172a",
};
const tableStyle: React.CSSProperties = {
  width: "100%", borderCollapse: "collapse", fontSize: 12.5,
  fontVariantNumeric: "tabular-nums",
};
const cellStyle: React.CSSProperties = {
  padding: "5px 8px", borderBottom: "1px solid #e8eef5", textAlign: "right", whiteSpace: "nowrap",
};
const headCellStyle: React.CSSProperties = { ...cellStyle, fontWeight: 700, color: "#334155" };
const labelCellStyle: React.CSSProperties = { ...cellStyle, textAlign: "left" };

const REP_CHOICES = [2_000, 20_000, 100_000] as const;

const SOURCE_LABELS = { generated: "Lines in the generator", pasted: "Pasted lines" } as const;
type BatchSource = keyof typeof SOURCE_LABELS;

const formatCount = (value: number): string => value.toFixed(2);

const formatPercent = (value: number): string => `${(value * 100).toFixed(2)}%`;

/**
 * Where the observation sits in the batch's own distribution. Paired with text
 * in every case: the tone is a second cue, never the only one. None of these
 * say "significant" - that word would invite the reading the caveat exists to
 * prevent.
 */
const placementTone = (probability: number): { background: string; border: string; color: string; label: string } => {
  if (probability >= 0.2) {
    return { background: "#eef6ff", border: "#cfe3f7", color: "#155a8a", label: "An ordinary night for this batch" };
  }
  if (probability >= 0.05) {
    return { background: "#f3f4f6", border: "#d4d8dd", color: "#424a53", label: "A good night, within normal range" };
  }
  return {
    background: "#fff7e6", border: "#f2dcb3", color: "#8a5a11",
    label: "Near the top of this batch's range - read the caveat below",
  };
};

export function BatchPrizeNullPanel({ history, generatedRows }: BatchPrizeNullPanelProps) {
  const [source, setSource] = useState<BatchSource>(
    generatedRows && generatedRows.length > 0 ? "generated" : "pasted",
  );
  const [pasted, setPasted] = useState("");
  const [drawDate, setDrawDate] = useState("");
  const [reps, setReps] = useState<number>(BATCH_PRIZE_NULL_DEFAULT_REPS);
  const [result, setResult] = useState<BatchPrizeNullResult | null>(null);
  const [resultNote, setResultNote] = useState<string | null>(null);

  // Newest draw first. Sorting on the date text would be wrong: history dates are
  // written M/D/YY, so comparing them as strings orders September above December
  // and ignores the year entirely. sortDrawsByRecency parses the date and is the
  // app's one definition of draw recency.
  const scorableDraws = useMemo(
    () => sortDrawsByRecency(
      history.filter((draw) => draw.main.length === 6 && draw.supp.length === 2 && !draw.isSimulated),
    ),
    [history],
  );

  const selectedDraw = useMemo(
    () => scorableDraws.find((draw) => draw.date === drawDate) ?? scorableDraws[0],
    [scorableDraws, drawDate],
  );

  const rows = useMemo<readonly (readonly number[])[]>(() => {
    if (source === "generated") return generatedRows ?? [];
    // The shared parser is used for one thing only: deciding which lines are data
    // rows, so a numbered list pastes as cleanly as a bare one. Its numbers are
    // deduplicated, which would report a row holding a repeat as merely short, so
    // each row's numbers are re-read from its own text. Intake then judges it.
    return parsePastedCandidateNumbers(pasted).rows
      .map((row) => (row.raw.match(/\d+/g) ?? []).map(Number));
  }, [source, generatedRows, pasted]);

  const intake = useMemo(() => intakeBatchLines(rows), [rows]);

  const canScore = intake.played.length > 0 && !!selectedDraw;

  const runScoring = () => {
    if (!selectedDraw || intake.played.length === 0) return;
    const computed = computeBatchPrizeNull(intake.played, selectedDraw, { reps });
    setResult(computed);
    setResultNote(computed
      ? `${intake.played.length} lines against the ${selectedDraw.date} draw, `
        + `${computed.reps.toLocaleString()} simulated draws.`
      : "Nothing to score.");
  };

  const generatedCount = generatedRows?.length ?? 0;

  return <div style={panelStyle}>
    <p style={mutedStyle}>
      A batch of lines nearly always wins some Division 5 and 6, because those are the
      divisions chance hands out: one line in {Math.round(1 / exactMeasureProbability("anyPrize"))} wins
      something and one in {Math.round(1 / exactMeasureProbability("div5OrDiv6"))} wins Division 5 or 6.
      The count alone therefore carries no information. This scores a batch against a recorded
      draw and puts that count beside what the same number of lines would be expected to
      produce, and beside the range this particular batch produces across fair draws.
    </p>

    <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-end" }}>
      <HigField label="Batch to score">
        <select
          value={source}
          onChange={(event) => { setSource(event.target.value as BatchSource); setResult(null); }}
        >
          <option value="generated" disabled={generatedCount === 0}>
            {SOURCE_LABELS.generated}{generatedCount > 0 ? ` (${generatedCount})` : " (none yet)"}
          </option>
          <option value="pasted">{SOURCE_LABELS.pasted}</option>
        </select>
      </HigField>

      <HigField label="Draw to score against">
        <select
          value={selectedDraw?.date ?? ""}
          onChange={(event) => { setDrawDate(event.target.value); setResult(null); }}
          disabled={scorableDraws.length === 0}
        >
          {scorableDraws.map((draw) => <option key={draw.date} value={draw.date}>
            {draw.date} · {draw.main.join(" ")} + {draw.supp.join(" ")}
          </option>)}
        </select>
      </HigField>

      <HigField label="Simulated draws">
        <select value={reps} onChange={(event) => { setReps(Number(event.target.value)); setResult(null); }}>
          {REP_CHOICES.map((choice) => <option key={choice} value={choice}>
            {choice.toLocaleString()}
          </option>)}
        </select>
      </HigField>

      <HigButton onClick={runScoring} disabled={!canScore}>Score this batch</HigButton>
    </div>

    {source === "pasted" ? <HigField
      label="Paste lines, one per line"
      help="Six numbers for a played line, or eight for a candidate. Only the first six of a candidate are played: the last two are its own supplementary slots, and an entry never designates supplementaries."
    >
      <textarea
        value={pasted}
        onChange={(event) => { setPasted(event.target.value); setResult(null); }}
        rows={6}
        spellCheck={false}
        style={{ width: "100%", fontFamily: "ui-monospace, Menlo, monospace", fontSize: 12.5 }}
        placeholder={"5,17,19,29,30,35,6,45\n5,17,19,26,31,43,4,8"}
      />
    </HigField> : null}

    <div style={cardStyle}>
      <div style={{ fontSize: 12.5, fontWeight: 700, color: "#334155" }}>What will be scored</div>
      <div style={mutedStyle}>
        {intake.totalRows === 0
          ? "No lines yet."
          : <>
            <span style={figureStyle}>{intake.played.length}</span> of {intake.totalRows} rows
            are usable{intake.rejected.length > 0 ? `, ${intake.rejected.length} rejected` : ""}.
          </>}
      </div>
      {intake.rejected.length > 0 ? <ul style={{ ...mutedStyle, margin: "6px 0 0", paddingLeft: 18 }}>
        {intake.rejected.slice(0, 5).map((row) => <li key={row.lineNumber}>
          Line {row.lineNumber}: {row.reason}
        </li>)}
        {intake.rejected.length > 5
          ? <li>and {intake.rejected.length - 5} more</li>
          : null}
      </ul> : null}
    </div>

    {result ? <>
      {!result.meanAgreesWithExactExpectation ? <div
        role="alert"
        style={{ ...cardStyle, background: "#fdeef0", borderColor: "#f3c8ce", color: "#8a1f2d" }}
      >
        <strong>The spread below cannot be relied on.</strong> The simulated mean sits
        {" "}{formatCount(result.largestMeanGap)} away from the exact expectation, which should not
        happen. Treat the percentages as unusable and report this.
      </div> : null}

      <div style={cardStyle}>
        <div style={{ fontSize: 12.5, fontWeight: 700, color: "#334155", marginBottom: 6 }}>
          Divisions won, beside what chance expects
        </div>
        <table style={tableStyle}>
          <caption style={{ ...mutedStyle, captionSide: "bottom", textAlign: "left", paddingTop: 6 }}>
            Expected counts are exact, from the hypergeometric distribution, and depend only on
            how many lines were scored. They are the same for any batch of this size.
          </caption>
          <thead>
            <tr>
              <th scope="col" style={{ ...headCellStyle, textAlign: "left" }}>Division</th>
              <th scope="col" style={headCellStyle}>Won</th>
              <th scope="col" style={headCellStyle}>Expected</th>
            </tr>
          </thead>
          <tbody>
            {BATCH_PRIZE_DIVISIONS.map((division) => <tr key={division}>
              <th scope="row" style={labelCellStyle}>{division}</th>
              <td style={cellStyle}><span style={figureStyle}>{result.divisionCounts[division]}</span></td>
              <td style={cellStyle}>{formatCount(result.exactExpectedCounts[division])}</td>
            </tr>)}
          </tbody>
        </table>
      </div>

      <div style={cardStyle}>
        <div style={{ fontSize: 12.5, fontWeight: 700, color: "#334155", marginBottom: 6 }}>
          This batch across {result.reps.toLocaleString()} fair draws
        </div>
        <table style={tableStyle}>
          <caption style={{ ...mutedStyle, captionSide: "bottom", textAlign: "left", paddingTop: 6 }}>
            Simulated, with the batch held fixed and the draw randomised, which reproduces the way
            these lines win and lose together. The simulated mean is shown beside the exact
            expectation so the two can be checked against each other.
          </caption>
          <thead>
            <tr>
              <th scope="col" style={{ ...headCellStyle, textAlign: "left" }}>Measure</th>
              <th scope="col" style={headCellStyle}>Won</th>
              <th scope="col" style={headCellStyle}>Expected</th>
              <th scope="col" style={headCellStyle}>Simulated mean</th>
              <th scope="col" style={headCellStyle}>SD</th>
              <th scope="col" style={headCellStyle}>Median</th>
              <th scope="col" style={headCellStyle}>90th</th>
              <th scope="col" style={headCellStyle}>99th</th>
              <th scope="col" style={headCellStyle}>Draws this kind or better</th>
            </tr>
          </thead>
          <tbody>
            {BATCH_PRIZE_MEASURES.map((measure) => {
              const summary = result.summaries[measure];
              return <tr key={measure}>
                <th scope="row" style={labelCellStyle}>{BATCH_PRIZE_MEASURE_LABELS[measure]}</th>
                <td style={cellStyle}><span style={figureStyle}>{summary.observed}</span></td>
                <td style={cellStyle}>{formatCount(summary.exactExpectation)}</td>
                <td style={cellStyle}>{formatCount(summary.mean)}</td>
                <td style={cellStyle}>{formatCount(summary.standardDeviation)}</td>
                <td style={cellStyle}>{summary.median}</td>
                <td style={cellStyle}>{summary.percentile90}</td>
                <td style={cellStyle}>{summary.percentile99}</td>
                <td style={cellStyle}>{formatPercent(summary.probabilityAtOrAbove)}</td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>

      {(() => {
        const tone = placementTone(result.summaries.anyPrize.probabilityAtOrAbove);
        return <div style={{
          ...cardStyle, background: tone.background, borderColor: tone.border, color: tone.color,
        }} role="status">
          <strong>{tone.label}.</strong>{" "}
          {result.lines} lines won {result.summaries.anyPrize.observed} prizes against
          the {result.drawDate} draw, where {formatCount(result.summaries.anyPrize.exactExpectation)} is
          expected. This batch reaches that count on {formatPercent(result.summaries.anyPrize.probabilityAtOrAbove)} of
          fair draws, and its median night is {result.summaries.anyPrize.median}.
        </div>;
      })()}

      <div style={{ ...cardStyle, background: "#f3f4f6", borderColor: "#d4d8dd" }}>
        <strong style={{ fontSize: 12.5 }}>Before reading anything into that percentage.</strong>
        <div style={{ ...mutedStyle, marginTop: 4 }}>{BATCH_PRIZE_NULL_SELECTION_CAVEAT}</div>
      </div>

      {resultNote ? <div style={mutedStyle}>
        {resultNote} Seed {result.seed}; the same batch, draw, seed and rep count always give
        the same figures.
      </div> : null}
    </> : null}

    <InfoHelp label="Batch prize scoring help">
      Scoring is diagnostic, not evidence of a winning method. Given the eight numbers a draw
      produces, all 28 ways of splitting them into six mains and two supplementaries are equally
      likely, so every six-number line carries the same prize distribution and no generator can
      raise the expected number of prizes. What a generator can change is the spread: a batch
      concentrated on a few numbers has better best nights and worse worst nights around an
      unchanged average. That is why the expected count here is closed-form and batch-independent
      while only the spread is simulated. Division 4 or better is the measure worth watching,
      because Division 5 and 6 are common enough that a large batch collects them either way.
      A qualifying line does not mean a ticket was bought or a prize paid.
    </InfoHelp>
  </div>;
}
