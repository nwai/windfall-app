import type { Draw } from "../types";
import { prepareNextDrawEvidenceHistory } from "./nextDrawEvidenceEnsemble";
import { filterRowsForHistoryBaselines, getExcludedMonthLabelsForHistoryBaselines } from "./monthlyAverageScope";
import { buildMonthlyBucketTransitionMonths } from "./monthlyBucketTransitions";
import { countScheduledDrawsInMonth, datePartsToIso, isScheduledDrawDate, monthLabelFromDateParts, parseDrawDateParts } from "./planningDrawContext";
import { parseDrawDateToEpoch } from "./recentDraws";
import { currentDroughtLen } from "./droughtHazard";

export const MONTHLY_BUCKET_REACH_VERSION = "MBR-1";

export interface BucketReachCell {
  bucket: number;
  monthsReached: number;
  advanceHits: number;
  advanceTrials: number;
  lastReachedMonth: string | null;
  firstReachedDate: string | null;
  monthsWithoutReach: number;
}

export interface MonthlyBucketReachRow {
  number: number;
  currentBucket: number;
  currentDrought: number | null;
  maximumCompletedBucket: number;
  cells: BucketReachCell[];
}

export interface BucketReachInput {
  history: readonly Draw[];
  targetDrawDate: string;
  targetMonthLabel: string;
  targetDrawOrdinal: number;
  targetMonthExpectedDrawCount: number;
  threshold?: number;
  topK?: number;
}

export function prepareBucketReachHistory(history: readonly Draw[], targetDrawDate: string) {
  const target = parseDrawDateParts(targetDrawDate);
  if (!target || !isScheduledDrawDate(target)) throw new Error("A valid scheduled target draw date is required. No target was invented.");
  const cutoff = parseDrawDateToEpoch(datePartsToIso(target));
  const prepared = prepareNextDrawEvidenceHistory(history);
  const scheduled = prepared.draws.filter(draw => {
    const parts = parseDrawDateParts(draw.date);
    return parts && isScheduledDrawDate(parts);
  });
  const full = scheduled.filter(draw => parseDrawDateToEpoch(draw.date) < cutoff);
  const monthKey = (draw: Draw) => monthLabelFromDateParts(parseDrawDateParts(draw.date)!);
  const baseline = filterRowsForHistoryBaselines(full, monthKey, draw => draw.date);
  return {
    full, baseline,
    excludedOpeningMonths: getExcludedMonthLabelsForHistoryBaselines(full, monthKey, draw => draw.date),
    invalidRows: prepared.ignoredInvalidRows + prepared.ignoredConflictingDateRows + prepared.draws.length - scheduled.length,
    duplicateRows: prepared.ignoredDuplicateRows,
    simulatedRows: prepared.ignoredSimulatedRows,
    futureRows: scheduled.length - full.length,
  };
}

export function buildMonthlyBucketReach(input: BucketReachInput) {
  const target = parseDrawDateParts(input.targetDrawDate);
  if (!target || monthLabelFromDateParts(target) !== input.targetMonthLabel) throw new Error("The target month does not match the target date.");
  if (input.targetDrawOrdinal !== countScheduledDrawsInMonth(input.targetMonthLabel, target.day)
    || input.targetMonthExpectedDrawCount !== countScheduledDrawsInMonth(input.targetMonthLabel)) throw new Error("The target ordinal or month length does not match the scheduled target date.");
  const source = prepareBucketReachHistory(input.history, input.targetDrawDate);
  const months = buildMonthlyBucketTransitionMonths(source.baseline, { includeSupp: true });
  const completed = months.filter(month => month.isComplete);
  const currentMonth = source.full.filter(draw => monthLabelFromDateParts(parseDrawDateParts(draw.date)!) === input.targetMonthLabel);
  const rows: MonthlyBucketReachRow[] = Array.from({ length: 45 }, (_, index) => {
    const number = index + 1;
    const maxima = completed.map(month => month.drawStates[month.drawStates.length - 1]?.countsAfter[index] ?? 0);
    return {
      number,
      currentBucket: currentMonth.filter(draw => [...draw.main, ...draw.supp].includes(number)).length,
      currentDrought: source.full.some(draw => [...draw.main, ...draw.supp].includes(number)) ? currentDroughtLen(source.full, number) : null,
      maximumCompletedBucket: Math.max(0, ...maxima),
      cells: Array.from({ length: 8 }, (_, cellIndex): BucketReachCell => {
        const bucket = cellIndex + 1;
        let last = -1;
        maxima.forEach((count, monthIndex) => { if (count >= bucket) last = monthIndex; });
        const events = completed.flatMap(month => month.events.filter(event => event.number === number && event.beforeBucket === bucket - 1));
        return {
          bucket,
          monthsReached: maxima.filter(count => count >= bucket).length,
          advanceHits: events.filter(event => event.drawn).length,
          advanceTrials: events.length,
          lastReachedMonth: last < 0 ? null : completed[last].monthLabel,
          firstReachedDate: events.find(event => event.drawn)?.drawDate ?? null,
          monthsWithoutReach: last < 0 ? completed.length : completed.length - 1 - last,
        };
      }),
    };
  });
  return {
    version: MONTHLY_BUCKET_REACH_VERSION,
    rows,
    source: { realDraws: source.full.length, baselineDraws: source.baseline.length, latestDate: source.full[source.full.length - 1]?.date ?? null,
      completedMonths: completed.map(month => month.monthLabel), excludedOpeningMonths: source.excludedOpeningMonths,
      incompleteMonths: months.filter(month => !month.isComplete).map(month => month.monthLabel),
      invalidRows: source.invalidRows, duplicateRows: source.duplicateRows, simulatedRows: source.simulatedRows, futureRows: source.futureRows },
    targetDrawDate: input.targetDrawDate, targetMonthLabel: input.targetMonthLabel,
    targetDrawOrdinal: input.targetDrawOrdinal, targetMonthExpectedDrawCount: input.targetMonthExpectedDrawCount,
    currentMonthDraws: currentMonth.length,
  };
}

export type MonthlyBucketReachResult = ReturnType<typeof buildMonthlyBucketReach>;
