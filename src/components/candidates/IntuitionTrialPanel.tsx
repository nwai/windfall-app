import React, { useEffect, useMemo, useState } from "react";
import type { Draw } from "../../types";
import { HigButton } from "../shared/HigControls";
import { GuardrailNote } from "../shared/GuardrailNote";
import {
  INTUITION_TRIAL_REGISTERED,
  describeIntuitionTrials,
  loadIntuitionTrials,
  saveIntuitionTrials,
  scoreIntuitionTrial,
  summarizeIntuitionTrials,
  toolPickForTarget,
  trialsNeededForEffect,
  upsertIntuitionTrial,
  type IntuitionTrial,
} from "../../lib/intuitionTrialLog";

interface Props {
  history: readonly Draw[];
  targetDrawDate: string;
  drawOrdinal: number;
  onTrace?: (line: string) => void;
}

const muted: React.CSSProperties = { color: "#586174", fontSize: 12, lineHeight: 1.45 };

const parseNumbers = (text: string): number[] =>
  [...new Set((text.match(/\d+/g) ?? []).map(Number).filter((n) => n >= 1 && n <= 45))].sort((a, b) => a - b);

/** One candidate per line, each of eight numbers. Blank lines ignored, bad lines reported. */
const parseEights = (text: string): { sets: number[][]; bad: number[] } => {
  const lines = text.split("\n").map((line, index) => ({ line: line.trim(), index }))
    .filter((entry) => entry.line.length > 0);
  const sets: number[][] = [];
  const bad: number[] = [];
  for (const { line, index } of lines) {
    const parsed = parseNumbers(line);
    if (parsed.length === 8) sets.push(parsed);
    else bad.push(index + 1);
  }
  return { sets, bad };
};

const parseSix = (text: string): number[] =>
  [...new Set((text.match(/\d+/g) ?? []).map(Number).filter((n) => n >= 1 && n <= 45))].sort((a, b) => a - b);

/** One set per line. Blank lines are ignored; a line of anything else is reported, not dropped. */
const parseSets = (text: string): { sets: number[][]; bad: number[] } => {
  const lines = text.split("\n").map((line, index) => ({ line: line.trim(), index }))
    .filter((entry) => entry.line.length > 0);
  const sets: number[][] = [];
  const bad: number[] = [];
  for (const { line, index } of lines) {
    const parsed = parseSix(line);
    if (parsed.length === 6) sets.push(parsed);
    else bad.push(index + 1);
  }
  return { sets, bad };
};

export function IntuitionTrialPanel({ history, targetDrawDate, drawOrdinal, onTrace }: Props) {
  const [trials, setTrials] = useState<IntuitionTrial[]>([]);
  const [playedText, setPlayedText] = useState("");
  const [eightsText, setEightsText] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => { setTrials(loadIntuitionTrials()); }, []);

  // Only draws before the target, so the benchmark cannot see the result it is being judged on.
  const priorHistory = useMemo(
    () => history.filter((draw) => String(draw.date ?? "") < targetDrawDate),
    [history, targetDrawDate],
  );
  const monthLabel = targetDrawDate.slice(0, 7);
  const rulePick = useMemo(
    () => toolPickForTarget(priorHistory, monthLabel),
    [priorHistory, monthLabel],
  );

  const stored = trials.find((row) => row.targetDate === targetDrawDate) ?? null;
  // The stored pick is authoritative. Recomputing it later against a changed history would
  // quietly swap the benchmark for a different one.
  const toolPick = stored ? [...stored.toolPick] : rulePick;
  const benchmarkMoved = !!stored && stored.toolPick.join() !== rulePick.join();

  const settledTrials = useMemo(() => trials.map((trial) => {
    if (trial.drawnMains) return trial;
    const actual = history.find((draw) => String(draw.date ?? "") === trial.targetDate);
    return actual && actual.main.length === 6 ? { ...trial, drawnMains: [...actual.main].sort((a, b) => a - b) } : trial;
  }), [trials, history]);

  const summary = useMemo(() => summarizeIntuitionTrials(settledTrials), [settledTrials]);
  const { sets: playedSets, bad: badLines } = parseSets(playedText);
  const { sets: eightSets, bad: badEightLines } = parseEights(eightsText);
  const preview = useMemo(
    () => scoreIntuitionTrial({
      targetDate: targetDrawDate, drawOrdinal, toolPick,
      playedPicks: playedSets,
      sourceEights: eightSets.length ? eightSets : undefined,
    }),
    [targetDrawDate, drawOrdinal, toolPick, playedSets, eightSets],
  );
  // A six that is not contained in its matching eight is not scored against it.
  const mismatchedPairs = eightSets.length > 0
    ? playedSets.map((six, index) => ({ six, index, eight: eightSets[index] }))
      .filter(({ six, eight }) => eight && !six.every((number) => eight.includes(number)))
      .map(({ index }) => index + 1)
    : [];

  const save = () => {
    const next: IntuitionTrial = {
      targetDate: targetDrawDate, drawOrdinal,
      toolPick, playedPicks: playedSets,
      ...(eightSets.length ? { sourceEights: eightSets } : {}),
    };
    const { trials: merged, rejected } = upsertIntuitionTrial(trials, next);
    if (rejected) { setNotice(rejected); return; }
    setTrials(merged);
    saveIntuitionTrials(merged);
    setPlayedText("");
    setEightsText("");
    setNotice(`Trial recorded for ${targetDrawDate}. The result fills in once that draw is in your history.`);
    onTrace?.(`[TRACE] Departure trial opened for ${targetDrawDate} (D${drawOrdinal}): shortlist [${toolPick.join(", ")}]; ${playedSets.length} played set${playedSets.length === 1 ? "" : "s"} ${playedSets.map((set) => `[${set.join(", ")}]`).join(" ")}. Pre-registered; the shortlist is fixed at this moment and not recomputed. Every set faces the same draw, so the variance is built from the net signed weight per number, not from treating the sets as separate trials.`);
  };

  return (
    <section className="windfall-ledger-panel" aria-label="Departures versus the tool shortlist">
      <div style={{ display: "grid", gap: 6 }}>
        <div style={{ fontWeight: 800, fontSize: 13 }}>Departures versus the tool shortlist</div>
        <div style={muted}>
          Registered {INTUITION_TRIAL_REGISTERED}. Each draw records the shortlist the fixed rule gives and every
          set actually played. The score is the drawn mains among the numbers you swapped in, less those among the
          numbers you swapped out, counted across all sets. Its expected value, if judgement adds nothing, is
          exactly zero. Because every set faces the same draw, the sets are not separate trials and are not
          counted as such.
        </div>
        <GuardrailNote block>
          A running count is not evidence of skill, and this cannot improve the odds of any six. It answers one
          question only: did the swaps pay?
        </GuardrailNote>
      </div>

      <div style={{ display: "grid", gap: 6, marginTop: 10, paddingTop: 10, borderTop: "1px solid #e2e8f0" }}>
        <div style={{ fontWeight: 700, fontSize: 12 }}>
          Next draw: {targetDrawDate} · D{drawOrdinal}
        </div>
        <div style={{ fontSize: 12 }}>
          Tool shortlist: <strong>{toolPick.length ? toolPick.join(", ") : "unavailable"}</strong>
          <span style={{ ...muted, marginLeft: 6 }}>
            longest droughts among numbers undrawn in {monthLabel}
          </span>
        </div>
        {benchmarkMoved && (
          <GuardrailNote>
            The stored shortlist for this draw differs from what the rule gives now, so the history behind it has
            changed. The stored one stands; the benchmark is not re-derived after the fact.
          </GuardrailNote>
        )}
        <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 700 }}>
          The sets you are playing, one per line
          <textarea
            value={playedText}
            onChange={(event) => { setPlayedText(event.target.value); setNotice(null); }}
            placeholder={"4, 7, 15, 29, 31, 33\n1, 15, 28, 29, 33, 45\n4, 13, 21, 26, 35, 39"}
            aria-label="The sets of six you are playing, one per line"
            rows={4}
            style={{ padding: "6px 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12,
              fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", resize: "vertical" }}
          />
        </label>
        {badLines.length > 0 && (
          <GuardrailNote>
            Line{badLines.length === 1 ? "" : "s"} {badLines.join(", ")} {badLines.length === 1 ? "does" : "do"} not
            hold six valid numbers, so {badLines.length === 1 ? "it is" : "they are"} not counted. Fix or remove
            {" "}{badLines.length === 1 ? "it" : "them"} rather than recording a partial trial.
          </GuardrailNote>
        )}
        {playedSets.length > 0 && (
          <div style={{ display: "grid", gap: 3 }}>
            {preview.sets.map((set, index) => (
              <div key={`${set.played.join("-")}-${index}`} style={{ ...muted, fontSize: 11 }}>
                Set {index + 1}: in <strong>{set.departures.join(", ") || "nothing"}</strong>,
                {" "}out <strong>{set.replaced.join(", ") || "nothing"}</strong>
                {set.departures.length === 0 && " — identical to the shortlist"}
              </div>
            ))}
            <div style={muted}>
              {playedSets.length} set{playedSets.length === 1 ? "" : "s"}.
              {preview.informative
                ? ` Net weight squares ${preview.weightSquares}, giving a standard deviation of ${Math.sqrt(preview.variance).toFixed(2)} for this draw.`
                : " Every net weight is zero, so this trial would carry no information whatever the draw does."}
            </div>
          </div>
        )}
        <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 700 }}>
          The generator&apos;s eight-number candidates these came from, one per line (optional)
          <textarea
            value={eightsText}
            onChange={(event) => { setEightsText(event.target.value); setNotice(null); }}
            placeholder={"4, 7, 15, 29, 31, 33, 40, 44\n1, 15, 28, 29, 33, 45, 6, 12"}
            aria-label="The eight-number candidates, one per line"
            rows={4}
            style={{ padding: "6px 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12,
              fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", resize: "vertical" }}
          />
        </label>
        <div style={muted}>
          Supplying these adds the sharper of the two comparisons: whether your choice of which two to drop beats
          dropping two at random. The eight are held fixed, so four candidates a draw carry about an eighth the
          noise of four full swaps against the shortlist. Leave it empty to record the played sixes alone.
        </div>
        {badEightLines.length > 0 && (
          <GuardrailNote>
            Candidate line{badEightLines.length === 1 ? "" : "s"} {badEightLines.join(", ")}{" "}
            {badEightLines.length === 1 ? "does" : "do"} not hold eight valid numbers.
          </GuardrailNote>
        )}
        {mismatchedPairs.length > 0 && (
          <GuardrailNote>
            Played set{mismatchedPairs.length === 1 ? "" : "s"} {mismatchedPairs.join(", ")}{" "}
            {mismatchedPairs.length === 1 ? "is" : "are"} not contained in the candidate on the matching line, so
            {" "}{mismatchedPairs.length === 1 ? "it is" : "they are"} not scored against it. Check the lines are in
            the same order.
          </GuardrailNote>
        )}
        {preview.selection && (
          <div style={muted}>
            {preview.selectionCandidates} candidate{preview.selectionCandidates === 1 ? "" : "s"} matched.
            Choice-of-six standard deviation for this draw: {Math.sqrt(preview.selection.variance).toFixed(2)}.
          </div>
        )}
        <div>
          <HigButton disabled={playedSets.length === 0 || badLines.length > 0 || badEightLines.length > 0 || toolPick.length !== 6} onClick={save}>
            {stored ? "Update this trial" : `Record ${playedSets.length || "no"} set${playedSets.length === 1 ? "" : "s"}`}
          </HigButton>
        </div>
        {notice && <div role="status" style={muted}>{notice}</div>}
      </div>

      <div style={{ display: "grid", gap: 6, marginTop: 10, paddingTop: 10, borderTop: "1px solid #e2e8f0" }}>
        <div style={{ fontWeight: 700, fontSize: 12 }}>Running count</div>
        <div style={{ fontSize: 12 }}>
          <strong>Against the shortlist.</strong> {summary.verdict}
        </div>
        <div style={{ fontSize: 12 }}>
          <strong>Your choice of six from eight.</strong> {summary.selectionVerdict}
        </div>
        {summary.informativeTrials > 0 && (
          <div style={muted}>
            Departures hit {summary.departureHits}; the numbers they replaced hit {summary.replacedHits}.
            Across {summary.totalSwaps} swapped numbers.
          </div>
        )}
        <details>
          <summary style={{ fontSize: 12, fontWeight: 700, cursor: "pointer" }}>How long an answer takes</summary>
          <div style={{ ...muted, marginTop: 4 }}>
            At two standard errors, assuming a full six-number swap each time:
            <ul style={{ margin: "4px 0 0 16px", padding: 0 }}>
              {[0.1, 0.2, 0.3, 0.5].map((effect) => (
                <li key={effect}>
                  an edge of {effect.toFixed(2)} mains per draw needs {trialsNeededForEffect(effect)} trials
                  {" "}(about {(trialsNeededForEffect(effect) / 156).toFixed(1)} years at three draws a week)
                </li>
              ))}
            </ul>
            A small edge will not resolve in any useful time. A large one shows within months.
          </div>
        </details>
        {settledTrials.length > 0 && (
          <details>
            <summary style={{ fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
              Every trial ({settledTrials.length})
            </summary>
            <table style={{ width: "100%", fontSize: 11, marginTop: 6, borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ textAlign: "left", color: "#64748b" }}>
                  <th>Draw</th><th>Sets</th><th>Swapped in</th><th>Swapped out</th><th>In hit</th><th>Out hit</th><th>Score</th>
                </tr>
              </thead>
              <tbody>
                {settledTrials.map((trial) => {
                  const row = scoreIntuitionTrial(trial);
                  return (
                    <tr key={trial.targetDate} style={{ borderTop: "1px solid #eef2f7" }}>
                      <td>{trial.targetDate}</td>
                      <td>{row.sets.length}</td>
                      <td>{[...row.netWeights.entries()].filter(([, w]) => w > 0).map(([n, w]) => (w > 1 ? `${n}x${w}` : `${n}`)).join(", ") || "-"}</td>
                      <td>{[...row.netWeights.entries()].filter(([, w]) => w < 0).map(([n, w]) => (w < -1 ? `${n}x${-w}` : `${n}`)).join(", ") || "-"}</td>
                      <td>{row.settled ? row.departureHits : "-"}</td>
                      <td>{row.settled ? row.replacedHits : "-"}</td>
                      <td style={{ fontWeight: 800 }}>
                        {!row.settled ? "open" : !row.informative ? "no swap" : `${row.score > 0 ? "+" : ""}${row.score}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </details>
        )}
        <div style={muted}>{describeIntuitionTrials(summary)}</div>
      </div>
    </section>
  );
}

export default IntuitionTrialPanel;
