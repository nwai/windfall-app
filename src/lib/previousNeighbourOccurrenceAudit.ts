import type { Draw } from "../types";
import { deriveNextScheduledDrawDateAfterCutoff, prepareNextDrawEvidenceHistory } from "./nextDrawEvidenceEnsemble";
import { countScheduledDrawsInMonth, datePartsToIso, isScheduledDrawDate, monthLabelFromDateParts, parseDrawDateParts } from "./planningDrawContext";
import { buildPreviousNeighbourDirectionalTargetCloud } from "./previousNeighbourShapeGuard";
import { sortDrawsChronologically } from "./recentDraws";

const FIELD_SIZE = 45;
const DRAW_SIZE = 8;

export interface NeighbourOccurrenceRow {
  drawId: number;
  date: string;
  previousDrawId: number;
  previousDate: string;
  earlierSource?: { drawId: number; date: string; numbers: number[] };
  ordinal: number;
  monthLength: number;
  pm1Hits: number;
  pm2Hits: number;
  bothHits: number;
  uniqueHits: number;
  pm1CloudSize: number;
  pm2CloudSize: number;
  pm1Targets: number[];
  pm2Targets: number[];
  cloudSize: number;
  expectedHits: number;
  expectedAnyHitRate: number;
  pm1Numbers: number[];
  pm2Numbers: number[];
  uniqueNumbers: number[];
  previousNumbers: number[];
  drawnNumbers: number[];
}

const chanceOfAnyHit = (cloudSize: number): number => {
  // Exact complement of drawing all eight outside the cloud, without replacement.
  let noHit = 1;
  for (let index = 0; index < DRAW_SIZE; index += 1) {
    noHit *= Math.max(0, FIELD_SIZE - cloudSize - index) / (FIELD_SIZE - index);
  }
  return 1 - noHit;
};

const numbersOf = (draw: Draw): number[] => [...draw.main, ...draw.supp].sort((a, b) => a - b);

export function analyzeNeighbourOccurrence(history: readonly Draw[], lookbackDraws: 1 | 2 = 1) {
  // Number the full real history before omissions, so the IDs match DGA's chronology.
  const ids = new Map(sortDrawsChronologically(history.filter(draw => !draw.isSimulated))
    .map((draw, index) => [draw, index + 1]));
  const prepared = prepareNextDrawEvidenceHistory(history);
  const valid = prepared.draws.flatMap(draw => {
    const parts = parseDrawDateParts(draw.date);
    return parts && isScheduledDrawDate(parts) ? [{ draw, parts, date: datePartsToIso(parts) }] : [];
  });
  const rows: NeighbourOccurrenceRow[] = [];
  let skippedForGap = 0;
  for (let index = lookbackDraws; index < valid.length; index += 1) {
    const previous = valid[index - 1];
    const current = valid[index];
    const earlier = lookbackDraws === 2 ? valid[index - 2] : undefined;
    if (deriveNextScheduledDrawDateAfterCutoff(previous.date) !== current.date ||
        (earlier && deriveNextScheduledDrawDateAfterCutoff(earlier.date) !== previous.date)) {
      skippedForGap += 1;
      continue;
    }
    const previousNumbers = numbersOf(previous.draw);
    const earlierSource = earlier && { drawId: ids.get(earlier.draw)!, date: earlier.date, numbers: numbersOf(earlier.draw) };
    const drawnNumbers = numbersOf(current.draw);
    const cloud = buildPreviousNeighbourDirectionalTargetCloud(earlierSource
      ? [...earlierSource.numbers, ...previousNumbers] : previousNumbers);
    const pm1 = new Set([...cloud.targetsByOffset["-1"], ...cloud.targetsByOffset["+1"]]);
    const pm2 = new Set([...cloud.targetsByOffset["-2"], ...cloud.targetsByOffset["+2"]]);
    const pm1Numbers = drawnNumbers.filter(number => pm1.has(number));
    const pm2Numbers = drawnNumbers.filter(number => pm2.has(number));
    const uniqueNumbers = drawnNumbers.filter(number => pm1.has(number) || pm2.has(number));
    const bothHits = pm1Numbers.filter(number => pm2.has(number)).length;
    const month = monthLabelFromDateParts(current.parts);
    rows.push({
      drawId: ids.get(current.draw)!,
      date: current.date,
      previousDrawId: ids.get(previous.draw)!,
      previousDate: previous.date,
      earlierSource,
      ordinal: countScheduledDrawsInMonth(month, current.parts.day),
      monthLength: countScheduledDrawsInMonth(month),
      pm1Hits: pm1Numbers.length,
      pm2Hits: pm2Numbers.length,
      bothHits,
      uniqueHits: uniqueNumbers.length,
      pm1CloudSize: pm1.size,
      pm2CloudSize: pm2.size,
      pm1Targets: [...pm1],
      pm2Targets: [...pm2],
      cloudSize: cloud.targetCount,
      expectedHits: DRAW_SIZE * cloud.targetCount / FIELD_SIZE,
      expectedAnyHitRate: chanceOfAnyHit(cloud.targetCount),
      pm1Numbers,
      pm2Numbers,
      uniqueNumbers,
      previousNumbers,
      drawnNumbers,
    });
  }

  const mean = (read: (row: NeighbourOccurrenceRow) => number): number | null =>
    rows.length ? rows.reduce((sum, row) => sum + read(row), 0) / rows.length : null;
  return {
    rows,
    validDraws: valid.length,
    skippedForGap,
    warnings: [
      ...prepared.warnings,
      ...(prepared.draws.length > valid.length ? [`Excluded ${prepared.draws.length - valid.length} off-schedule draw(s).`] : []),
    ],
    pm1Draws: rows.filter(row => row.pm1Hits > 0).length,
    pm2Draws: rows.filter(row => row.pm2Hits > 0).length,
    anyDraws: rows.filter(row => row.uniqueHits > 0).length,
    averagePm1Hits: mean(row => row.pm1Hits),
    averagePm2Hits: mean(row => row.pm2Hits),
    averageExpectedPm1Hits: mean(row => DRAW_SIZE * row.pm1CloudSize / FIELD_SIZE),
    averageExpectedPm2Hits: mean(row => DRAW_SIZE * row.pm2CloudSize / FIELD_SIZE),
    expectedAnyHitRate: mean(row => row.expectedAnyHitRate),
    averageHits: mean(row => row.uniqueHits),
    averageExpectedHits: mean(row => row.expectedHits),
  };
}

export function neighbourOccurrenceCsv(rows: readonly NeighbourOccurrenceRow[]): string {
  return [
    "draw_id,date,previous_draw_id,previous_date,month_ordinal,month_length,pm1_hits,pm2_hits,both_hits,unique_hits,cloud_size,expected_hits,random_any_hit_rate,pm1_numbers,pm2_numbers,previous_numbers,drawn_numbers,unique_numbers,earlier_source_draw_id,earlier_source_date,earlier_source_numbers",
    ...rows.map(row => [
      row.drawId, row.date, row.previousDrawId, row.previousDate, row.ordinal, row.monthLength,
      row.pm1Hits, row.pm2Hits, row.bothHits, row.uniqueHits, row.cloudSize, row.expectedHits.toFixed(6), row.expectedAnyHitRate.toFixed(6),
      row.pm1Numbers.join(" "), row.pm2Numbers.join(" "), row.previousNumbers.join(" "), row.drawnNumbers.join(" "), row.uniqueNumbers.join(" "),
      row.earlierSource?.drawId, row.earlierSource?.date, row.earlierSource?.numbers.join(" "),
    ].join(",")),
  ].join("\n") + "\n";
}
