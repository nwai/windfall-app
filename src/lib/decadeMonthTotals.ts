import type { Draw } from "../types";
import { preparePortfolioHistory, portfolioIsoDate } from "./evidencePortfolio";
import { datePartsToIso, parseDrawDateParts } from "./planningDrawContext";

export const DECADE_MONTH_KEYS = ["decade0x", "decade1x", "decade2x", "decade3x", "decade4x"] as const;
export type DecadeMonthKey = typeof DECADE_MONTH_KEYS[number];
export interface DecadeMonthCount { main: number; supp: number; total: number }

export function countCurrentMonthDecades(history: readonly Draw[], today: string) {
  const parts = parseDrawDateParts(today);
  if (!parts) throw new Error("A valid current date is required for monthly decade totals.");
  const throughDate = datePartsToIso(parts), month = throughDate.slice(0, 7);
  const source = preparePortfolioHistory(history);
  const monthRows = source.draws.filter(draw => portfolioIsoDate(draw.date).startsWith(`${month}-`));
  const draws = monthRows.filter(draw => portfolioIsoDate(draw.date) <= throughDate);
  const totals = Object.fromEntries(DECADE_MONTH_KEYS.map(key => [key, { main: 0, supp: 0, total: 0 }])) as Record<DecadeMonthKey, DecadeMonthCount>;
  for (const draw of draws) {
    for (const role of ["main", "supp"] as const) {
      for (const number of draw[role]) {
        const row = totals[DECADE_MONTH_KEYS[Math.floor(number / 10)]];
        row[role]++; row.total++;
      }
    }
  }
  return { month, throughDate, draws: draws.length, totals,
    omittedSourceRows: history.length - source.draws.length,
    futureMonthRows: monthRows.length - draws.length,
  };
}
