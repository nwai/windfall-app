import type { Draw } from "../types";
import { prepareNextDrawEvidenceHistory } from "./nextDrawEvidenceEnsemble";
import { dateFromMonthLabel, datePartsToIso, isScheduledDrawDate, localDateKey, parseDrawDateParts } from "./planningDrawContext";

export const TERMINAL_DIGIT_PROGRESS_ORDER = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0] as const;

export function buildTerminalDigitProgress(history: readonly Draw[], monthKey: string, includeSupp: boolean) {
  const start = /^\d{4}-\d{2}$/.test(monthKey) ? dateFromMonthLabel(monthKey) : null;
  if (!start) return { columns: [], warnings: [] };

  const prepared = prepareNextDrawEvidenceHistory(history.filter(draw => {
    const date = parseDrawDateParts(draw.date);
    return date?.year === start.getFullYear() && date.month === start.getMonth() + 1;
  }));
  const byDate = new Map<string, Draw>();
  let offSchedule = 0;
  for (const draw of prepared.draws) {
    const date = parseDrawDateParts(draw.date)!;
    if (!isScheduledDrawDate(date)) { offSchedule++; continue; }
    byDate.set(datePartsToIso(date), draw);
  }

  const dates: string[] = [];
  for (const date = new Date(start); date.getMonth() === start.getMonth(); date.setDate(date.getDate() + 1)) {
    if (isScheduledDrawDate({ year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() })) dates.push(localDateKey(date));
  }

  const totals = Array<number>(10).fill(0);
  let completePrefix = true;
  const columns = dates.map((date, index) => {
    const draw = byDate.get(date);
    if (!draw) completePrefix = false;
    const hits = draw ? Array<number>(10).fill(0) : null;
    if (hits && draw) {
      for (const number of includeSupp ? [...draw.main, ...draw.supp] : draw.main) hits[number % 10]++;
    }
    // A gap leaves later per-draw hits known, but the true month-to-date total and rank unknown.
    if (completePrefix && hits) hits.forEach((count, digit) => { totals[digit] += count; });
    return {
      date,
      ordinal: index + 1,
      hits,
      runningTotals: completePrefix ? totals.slice() : null,
      ranks: completePrefix ? totals.map(total => 1 + totals.filter(other => other > total).length) : null,
    };
  });
  return {
    columns,
    warnings: [...prepared.warnings, ...(offSchedule ? [`Excluded ${offSchedule} off-schedule draw${offSchedule === 1 ? "" : "s"}.`] : [])],
  };
}
