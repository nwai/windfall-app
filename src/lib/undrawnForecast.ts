import type { Draw } from "../types";
import { deriveNextScheduledDrawDateAfterCutoff, prepareNextDrawEvidenceHistory } from "./nextDrawEvidenceEnsemble";
import { datePartsToIso, isScheduledDrawDate, parseDrawDateParts } from "./planningDrawContext";

export const UNDRAWN_AUDIT_PROTOCOL = {
  version: "UNDRAWN-REPLAY-1",
  shortlistSize: 5,
  defaultLookback: 13,
  warmupCap: 13,
  recentWindow: 13,
  transitionWeight: 0.5,
  recentWeight: 0.3,
  overallWeight: 0.2,
  minScreenTargets: 60,
  minScreenMonths: 6,
  screenAlpha: 0.05,
  screenComparisons: 2,
} as const;
const NUMBERS = Array.from({ length: 45 }, (_, index) => index + 1);

export const undrawnIsoDate = (date: string): string => {
  const parts = parseDrawDateParts(date);
  return parts ? datePartsToIso(parts) : "";
};

export function prepareUndrawnHistory(history: readonly Draw[]) {
  const prepared = prepareNextDrawEvidenceHistory(history);
  const draws = prepared.draws.filter(draw => {
    const parts = parseDrawDateParts(draw.date);
    return parts && isScheduledDrawDate(parts);
  });
  const offSchedule = prepared.draws.length - draws.length;
  return {
    draws, ignoredRows: history.length - draws.length,
    warnings: [
      ...(prepared.ignoredSimulatedRows ? [`Excluded ${prepared.ignoredSimulatedRows} simulated input rows.`] : []),
      ...(prepared.ignoredInvalidRows ? [`Excluded ${prepared.ignoredInvalidRows} malformed dates or invalid 6+2 rows.`] : []),
      ...(prepared.ignoredDuplicateRows ? [`Ignored ${prepared.ignoredDuplicateRows} duplicate rows.`] : []),
      ...(prepared.ignoredConflictingDateRows ? [`Quarantined ${prepared.ignoredConflictingDateRows} rows with conflicting results on the same date.`] : []),
      ...(offSchedule ? [`Excluded ${offSchedule} off-schedule rows.`] : []),
    ],
  };
}

interface AbsenceRow { date: string; absent: Set<number>; adjacent: boolean }
export interface UndrawnNumberEvidence {
  number: number;
  score: number;
  absenceCount: number;
  latestWasUndrawn: boolean;
  transitionAbsences: number;
  transitionTrials: number;
}
export interface UndrawnReplayRow {
  targetDate: string;
  trainingStart: string;
  cutoffDate: string;
  trainingDraws: number;
  advisedUndrawn: number[];
  stayedUndrawn: number[];
  drawnDespiteAdvice: number[];
  frequencyOnly: number[];
  frequencyCorrect: number;
  lowerAbsenceSupport: number[];
  lowerSupportDrawn: number[];
  randomExpected: number;
}
export interface UndrawnNumberAudit {
  number: number;
  advised: number;
  stayedUndrawn: number;
  lowerSupport: number;
  drawn: number;
}
export interface UndrawnHistoryValidation {
  version: typeof UNDRAWN_AUDIT_PROTOCOL.version;
  source: ReturnType<typeof prepareUndrawnHistory>;
  lookback: number;
  warmup: number;
  warmupTargets: number;
  gapTargets: number;
  current: {
    cutoffDate: string | null;
    targetDate: string | null;
    trainingDraws: number;
    ranking: UndrawnNumberEvidence[];
    top: UndrawnNumberEvidence[];
    bottom: UndrawnNumberEvidence[];
    cutoffTies: number;
  };
  records: UndrawnReplayRow[];
  numberAudit: UndrawnNumberAudit[];
  summary: {
    targets: number;
    months: number;
    meanCorrect: number | null;
    medianCorrect: number | null;
    meanBlocked: number | null;
    frequencyMean: number | null;
    randomMean: number;
    meanLowerSupportHits: number | null;
    randomLowerSupportHits: number;
    vsRandom: [number, number] | null;
    vsFrequency: [number, number] | null;
    verdict: "insufficient" | "no-advantage" | "screen-cleared";
  };
}

const mean = (values: number[]): number | null => values.length
  ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
const median = (values: number[]): number | null => {
  if (!values.length) return null;
  const sorted = values.slice().sort((a, b) => a - b), mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const smooth = (hits: number, trials: number, prior: number, strength: number) => (hits + prior * strength) / (trials + strength);
const makeAbsenceRows = (draws: readonly Draw[], includeSupp: boolean): AbsenceRow[] => draws.map((draw, index) => {
  const selected = new Set(includeSupp ? [...draw.main, ...draw.supp] : draw.main);
  return { date: undrawnIsoDate(draw.date), absent: new Set(NUMBERS.filter(n => !selected.has(n))),
    adjacent: index > 0 && deriveNextScheduledDrawDateAfterCutoff(draws[index - 1].date) === undrawnIsoDate(draw.date) };
});

// The pre-existing fixed blend is ranked directly. No sampling or conversion into a probability.
function rankAbsence(rows: readonly AbsenceRow[], includeSupp: boolean): UndrawnNumberEvidence[] {
  if (!rows.length) return [];
  const baseline = (45 - (includeSupp ? 8 : 6)) / 45;
  const recent = rows.slice(-UNDRAWN_AUDIT_PROTOCOL.recentWindow);
  const latest = rows[rows.length - 1];
  return NUMBERS.map(number => {
    const absenceCount = rows.filter(row => row.absent.has(number)).length;
    const overall = smooth(absenceCount, rows.length, baseline, 2);
    const recentRate = smooth(recent.filter(row => row.absent.has(number)).length, recent.length, overall, 2);
    const latestWasUndrawn = latest.absent.has(number);
    let transitionTrials = 0, transitionAbsences = 0;
    for (let index = 1; index < rows.length; index++) {
      if (!rows[index].adjacent || rows[index - 1].absent.has(number) !== latestWasUndrawn) continue;
      transitionTrials++;
      if (rows[index].absent.has(number)) transitionAbsences++;
    }
    const transition = smooth(transitionAbsences, transitionTrials, overall, 3);
    let streak = 0;
    for (let index = rows.length - 1; index >= 0; index--) {
      if (rows[index].absent.has(number) !== latestWasUndrawn) break;
      streak++;
      if (!rows[index].adjacent) break;
    }
    const multiplier = latestWasUndrawn ? 1 + Math.min(Math.max(streak - 1, 0), 4) * 0.03
      : 1 - Math.min(Math.max(streak - 1, 0), 4) * 0.02;
    const score = (transition * UNDRAWN_AUDIT_PROTOCOL.transitionWeight + recentRate * UNDRAWN_AUDIT_PROTOCOL.recentWeight
      + overall * UNDRAWN_AUDIT_PROTOCOL.overallWeight) * multiplier;
    return { number, score, absenceCount, latestWasUndrawn, transitionAbsences, transitionTrials };
  }).sort((a, b) => b.score - a.score || a.number - b.number);
}

// Draw-level bounded-score intervals; alpha spending covers two fixed comparisons and every look.
function scoreBounds(values: number[], low: number, high: number): [number, number] | null {
  if (values.length < 2) return null;
  const alpha = UNDRAWN_AUDIT_PROTOCOL.screenAlpha
    / (UNDRAWN_AUDIT_PROTOCOL.screenComparisons * values.length * (values.length + 1));
  const margin = (high - low) * Math.sqrt(Math.log(2 / alpha) / (2 * values.length));
  const average = mean(values)!;
  return [Math.max(low, average - margin), Math.min(high, average + margin)];
}

export function analyzeUndrawnHistory(history: readonly Draw[], options: { includeSupp: boolean; lookback?: number }): UndrawnHistoryValidation {
  const source = prepareUndrawnHistory(history);
  const requested = options.lookback ?? UNDRAWN_AUDIT_PROTOCOL.defaultLookback;
  const lookback = Math.min(source.draws.length, Number.isFinite(requested) ? Math.max(1, Math.floor(requested)) : UNDRAWN_AUDIT_PROTOCOL.defaultLookback);
  const warmup = Math.min(UNDRAWN_AUDIT_PROTOCOL.warmupCap, lookback);
  const rows = makeAbsenceRows(source.draws, options.includeSupp);
  const size = UNDRAWN_AUDIT_PROTOCOL.shortlistSize;
  const randomMean = size * (45 - (options.includeSupp ? 8 : 6)) / 45;
  const records: UndrawnReplayRow[] = [];
  let gapTargets = 0;
  for (let index = Math.max(1, warmup); index < rows.length; index++) {
    if (!rows[index].adjacent) { gapTargets++; continue; }
    const prior = rows.slice(Math.max(0, index - lookback), index);
    const ranking = rankAbsence(prior, options.includeSupp);
    const advisedUndrawn = ranking.slice(0, size).map(row => row.number);
    const frequencyOnly = ranking.slice().sort((a, b) => b.absenceCount - a.absenceCount || a.number - b.number).slice(0, size).map(row => row.number);
    const lowerAbsenceSupport = ranking.slice().sort((a, b) => a.score - b.score || a.number - b.number).slice(0, size).map(row => row.number);
    const actual = rows[index].absent;
    records.push({ targetDate: rows[index].date, trainingStart: prior[0].date, cutoffDate: prior[prior.length - 1].date,
      trainingDraws: prior.length, advisedUndrawn, frequencyOnly, lowerAbsenceSupport, randomExpected: randomMean,
      stayedUndrawn: advisedUndrawn.filter(n => actual.has(n)), drawnDespiteAdvice: advisedUndrawn.filter(n => !actual.has(n)),
      frequencyCorrect: frequencyOnly.filter(n => actual.has(n)).length,
      lowerSupportDrawn: lowerAbsenceSupport.filter(n => !actual.has(n)) });
  }
  const training = lookback ? rows.slice(-lookback) : [];
  const ranking = rankAbsence(training, options.includeSupp);
  const top = ranking.slice(0, size), cutoffScore = top[top.length - 1]?.score;
  const correct = records.map(row => row.stayedUndrawn.length);
  const vsRandom = scoreBounds(correct.map(value => value - randomMean), -randomMean, size - randomMean);
  const vsFrequency = scoreBounds(records.map(row => row.stayedUndrawn.length - row.frequencyCorrect), -size, size);
  const months = new Set(records.map(row => row.targetDate.slice(0, 7))).size;
  const insufficient = records.length < UNDRAWN_AUDIT_PROTOCOL.minScreenTargets || months < UNDRAWN_AUDIT_PROTOCOL.minScreenMonths;
  return {
    version: UNDRAWN_AUDIT_PROTOCOL.version, source, lookback, warmup,
    warmupTargets: Math.min(rows.length, warmup), gapTargets,
    current: { cutoffDate: training[training.length - 1]?.date ?? null,
      targetDate: training.length ? deriveNextScheduledDrawDateAfterCutoff(training[training.length - 1].date) ?? null : null,
      trainingDraws: training.length, ranking, top,
      bottom: ranking.slice().sort((a, b) => a.score - b.score || a.number - b.number).slice(0, size),
      cutoffTies: cutoffScore === undefined ? 0 : ranking.filter(row => row.score === cutoffScore).length },
    records,
    numberAudit: NUMBERS.map(number => {
      const selected = records.filter(row => row.advisedUndrawn.includes(number));
      const lower = records.filter(row => row.lowerAbsenceSupport.includes(number));
      return { number, advised: selected.length, stayedUndrawn: selected.filter(row => row.stayedUndrawn.includes(number)).length,
        lowerSupport: lower.length, drawn: lower.filter(row => row.lowerSupportDrawn.includes(number)).length };
    }),
    summary: { targets: records.length, months, meanCorrect: mean(correct), medianCorrect: median(correct),
      meanBlocked: mean(records.map(row => row.drawnDespiteAdvice.length)),
      frequencyMean: mean(records.map(row => row.frequencyCorrect)), randomMean,
      meanLowerSupportHits: mean(records.map(row => row.lowerSupportDrawn.length)), randomLowerSupportHits: size - randomMean,
      vsRandom, vsFrequency, verdict: insufficient ? "insufficient"
        : vsRandom && vsFrequency && vsRandom[0] > 0 && vsFrequency[0] > 0 ? "screen-cleared" : "no-advantage" },
  };
}
