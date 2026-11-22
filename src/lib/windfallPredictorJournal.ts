import type { Draw } from "../types";
import { assessPredictorTiming, predictorTimestamp, PREDICTOR_TIMING_POLICY } from "./predictorAuditTiming";
import { buildPredictionJournalEntry, type PredictionJournalEntry } from "./predictionJournal";
import { scoreWindfallPredictor, type WindfallPredictorSnapshot } from "./windfallPredictor";

export function createWindfallPredictorEntry(snapshot: WindfallPredictorSnapshot, reviewed: boolean, now = new Date().toISOString()) {
  return buildPredictionJournalEntry({ id: snapshot.id, now, latestDraw: snapshot.cutoffDraw, targetKind: "nextDraw",
    reviewStatus: reviewed ? "reviewedByUser" : "notReviewed", windfallPredictor: snapshot,
    inputs: { selectionReason: {version: 1, key: "windfallPredictor", label: "Created with Windfall Predictor"},
      notes: `Created by the Windfall Predictor button (${snapshot.version}). ${snapshot.games.length} frozen experimental 6+2 suggestions for ${snapshot.targetDate}, D${snapshot.ordinal}/${snapshot.monthLength}. Current-month live context only; earlier completed months train the fixed recipe. Seed ${snapshot.seed}. ${snapshot.controls.length} unplayed controls are comparison suggestions, not historical results or purchased games. ${snapshot.composition ? "Composition constraints explicitly enabled; count, shares, scope and targets frozen in the receipt. " : ""}${snapshot.terminalDigitBoost ? `Manual ending boost applied: ${snapshot.terminalDigitBoost.digits.join(", ")}. Descriptive scoring only. ` : ""}Other main-generator settings are not applied. Entertainment only.` },
  });
}

export function auditSavedWindfallPredictors(entries: readonly PredictionJournalEntry[], history: readonly Draw[]) {
  const eligible = entries.filter(entry => {
    const snapshot = entry.windfallPredictor;
    // Reassess legacy timing under the published policy without rewriting the frozen receipt.
    return !!snapshot && !snapshot.terminalDigitBoost && assessPredictorTiming(snapshot.targetDate, snapshot.frozenAt, entry).eligible;
  }).slice().sort((a, b) => predictorTimestamp(a.createdAt)! - predictorTimestamp(b.createdAt)! || a.id.localeCompare(b.id));
  const dates = new Set<string>();
  const rows = eligible.flatMap(entry => {
    const snapshot = entry.windfallPredictor!, score = scoreWindfallPredictor(snapshot, history);
    if (!score.actual || !score.historyMatches || dates.has(snapshot.targetDate)) return [];
    dates.add(snapshot.targetDate);
    return [{ receiptId: entry.id, date: snapshot.targetDate, month: snapshot.month, version: snapshot.version, composition: !!snapshot.composition, gameCount: snapshot.games.length,
      meanMainHits: score.meanMainHits!, controlMainHits: score.controlMeanMainHits!,
      difference: score.meanMainHits! - score.controlMeanMainHits!, prizes: score.games.filter(game => game.division !== "—").length,
      controlPrizes: score.controls.filter(game => game.division !== "—").length }];
  });
  const byMonth = new Map<string, number[]>();
  rows.forEach(row => byMonth.set(row.month, [...(byMonth.get(row.month) ?? []), row.difference]));
  const mean = (values: number[]) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
  const monthly = [...byMonth.values()].map(mean), average = mean(monthly);
  const enough = rows.length >= 30 && byMonth.size >= 6;
  const margin = monthly.length > 1 ? 2.58 * Math.sqrt(monthly.reduce((sum, value) => sum + (value - average) ** 2, 0) / (monthly.length - 1) / monthly.length) : null;
  const interval: [number, number] | null = margin === null ? null : [average - margin, average + margin];
  const keys = [...new Set(rows.map(row => `${row.version} / composition ${row.composition ? "on" : "off"} / ${row.gameCount} games`))];
  const groups = keys.map(key => {
    const matching = rows.filter(row => `${row.version} / composition ${row.composition ? "on" : "off"} / ${row.gameCount} games` === key);
    return { key, targets: matching.length, meanMainHits: mean(matching.map(row => row.meanMainHits)), controlMainHits: mean(matching.map(row => row.controlMainHits)),
      prizeRate: matching.reduce((sum, row) => sum + row.prizes, 0) / matching.reduce((sum, row) => sum + row.gameCount, 0),
      controlPrizeRate: matching.reduce((sum, row) => sum + row.controlPrizes, 0) / matching.reduce((sum, row) => sum + row.gameCount, 0) };
  });
  return { rows, groups, targets: rows.length, months: byMonth.size, interval, timingPolicy: PREDICTOR_TIMING_POLICY,
    meanMainHits: rows.length ? mean(rows.map(row => row.meanMainHits)) : null,
    controlMainHits: rows.length ? mean(rows.map(row => row.controlMainHits)) : null,
    verdict: groups.length > 1 ? "Learning: mixed versions, composition modes or batch sizes. Separate descriptive groups are shown; no pooled advantage verdict is issued."
      : !enough ? "Learning: at least 30 reviewed pre-draw targets across six months are required."
      : interval && interval[0] > 0 ? "Positive prospective comparison to watch; not a calibrated win probability. No automatic recipe change."
        : "No stable prospective advantage over the unplayed controls. No automatic recipe change.",
  };
}
