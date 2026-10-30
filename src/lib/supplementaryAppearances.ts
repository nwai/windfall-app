import type { Draw } from "../types";
import { prepareNextDrawEvidenceHistory } from "./nextDrawEvidenceEnsemble";
import { datePartsToIso, isScheduledDrawDate, parseDrawDateParts } from "./planningDrawContext";

export interface SupplementaryAppearanceRow {
  number: number;
  rank: number | null;
  count: number;
  drawShare: number | null;
  latestDate: string | null;
  occurrences: { date: string; companion: number }[];
}

export interface SupplementaryAppearanceScope {
  draws: number;
  appearances: number;
  firstDate: string | null;
  lastDate: string | null;
  rows: SupplementaryAppearanceRow[];
}

const identity = (draw: Draw): string => (
  `${draw.date}|${[...draw.main].sort((a, b) => a - b).join(",")}|${[...draw.supp].sort((a, b) => a - b).join(",")}`
);

function prepare(history: readonly Draw[]) {
  const source = prepareNextDrawEvidenceHistory(history);
  const draws = source.draws.flatMap(draw => {
    const parts = parseDrawDateParts(draw.date);
    return parts && isScheduledDrawDate(parts) ? [{ ...draw, date: datePartsToIso(parts) }] : [];
  });
  const offSchedule = source.draws.length - draws.length;
  return {
    draws,
    warnings: [...source.warnings, ...(offSchedule ? [`Excluded ${offSchedule} off-schedule draw rows; only Monday, Wednesday and Friday results qualify.`] : [])],
  };
}

function summarize(draws: readonly Draw[]): SupplementaryAppearanceScope {
  const rows: SupplementaryAppearanceRow[] = Array.from({ length: 45 }, (_, index) => ({
    number: index + 1, rank: null, count: 0, drawShare: draws.length ? 0 : null, latestDate: null, occurrences: [],
  }));
  for (const draw of draws) {
    for (const [position, number] of draw.supp.entries()) {
      const row = rows[number - 1];
      row.count += 1;
      row.latestDate = draw.date;
      row.occurrences.push({ date: draw.date, companion: draw.supp[1 - position] });
    }
  }
  rows.sort((a, b) => b.count - a.count || a.number - b.number);
  rows.forEach((row, index) => {
    row.occurrences.reverse();
    if (row.count > 0) row.rank = index > 0 && row.count === rows[index - 1].count ? rows[index - 1].rank : index + 1;
    row.drawShare = draws.length ? row.count / draws.length : null;
  });
  return {
    draws: draws.length, appearances: draws.length * 2,
    firstDate: draws[0]?.date ?? null, lastDate: draws[draws.length - 1]?.date ?? null, rows,
  };
}

export function analyzeSupplementaryAppearances(history: readonly Draw[], windowHistory: readonly Draw[]) {
  const full = prepare(history);
  const windowSource = prepare(windowHistory);
  const fullIdentities = new Set(full.draws.map(identity));
  // A narrow window must not rehabilitate a date rejected by the full source.
  const windowDraws = windowSource.draws.filter(draw => fullIdentities.has(identity(draw)));
  const unmatched = windowSource.draws.length - windowDraws.length;
  const byMonth = new Map<string, Draw[]>();
  for (const draw of full.draws) {
    const month = draw.date.slice(0, 7);
    const group = byMonth.get(month) ?? [];
    group.push(draw);
    byMonth.set(month, group);
  }
  return {
    allHistory: summarize(full.draws),
    window: summarize(windowDraws),
    months: [...byMonth.entries()].sort(([a], [b]) => b.localeCompare(a))
      .map(([month, draws]) => ({ month, ...summarize(draws) })),
    loadedRows: history.length,
    windowRows: windowHistory.length,
    warnings: full.warnings,
    windowWarnings: [...windowSource.warnings, ...(unmatched ? [`Excluded ${unmatched} window rows that do not match an eligible result in full history, including conflicting dates.`] : [])],
  };
}
