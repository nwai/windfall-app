import type { Draw } from "../types";
import { datePartsToIso, parseDrawDateParts } from "./planningDrawContext";
import { preparePredictionGameHistory } from "./predictionGameHistory";

export interface JournalNumberMatch {
  lineIndex: number;
  draw: Draw;
  hits: number[];
}

// Keep every comparison within one saved line and one real target draw.
export function bestJournalNumberMatch(
  lines: readonly (readonly number[])[],
  targetDraws: readonly Draw[],
): JournalNumberMatch | undefined {
  const dates = targetDraws.flatMap(draw => {
    const parts = parseDrawDateParts(draw.date);
    return parts ? [datePartsToIso(parts)] : [];
  }).sort();
  if (!dates.length) return undefined;
  const targets = preparePredictionGameHistory(targetDraws, dates[dates.length - 1]).draws;
  let best: JournalNumberMatch | undefined;
  lines.forEach((numbers, lineIndex) => {
    const unique = [...new Set(numbers)].filter(number => Number.isInteger(number) && number >= 1 && number <= 45);
    if (!unique.length) return;
    for (const draw of targets) {
      const drawn = new Set([...draw.main, ...draw.supp]);
      const hits = unique.filter(number => drawn.has(number));
      if (!best || hits.length > best.hits.length) best = { lineIndex, draw, hits };
    }
  });
  return best;
}
