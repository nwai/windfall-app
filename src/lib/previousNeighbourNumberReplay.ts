import { summarizeNumberGroupComparison } from "./numberGroupFrequencyAudit";
import type { NeighbourOccurrenceRow } from "./previousNeighbourOccurrenceAudit";

const FIELD_SIZE = 45;
const DRAW_SIZE = 8;

export const NEIGHBOUR_NUMBER_REPLAY = {
  version: "NNR-1",
  shortlistSize: 8,
  warmup: 60,
  priorStrength: 40,
} as const;

export type NeighbourReplayCloud = "either" | "pm1" | "pm2";
export const NEIGHBOUR_RANK_METHODS = ["numberHistory", "droughtLength"] as const;
type RankingMethod = typeof NEIGHBOUR_RANK_METHODS[number];

type Counts = { hits: number; exposures: number };
type RankEntry = { number: number; score: number };

function shortlist(entries: RankEntry[], size: number) {
  const ranked = entries.sort((a, b) => b.score - a.score || a.number - b.number);
  const cutoff = ranked[size - 1].score;
  const above = ranked.filter(entry => entry.score > cutoff).map(entry => entry.number);
  const tied = ranked.filter(entry => entry.score === cutoff).map(entry => entry.number);
  const slots = size - above.length;
  return slots === tied.length
    ? { included: [...above, ...tied], tied: [], tieSlots: 0 }
    : { included: above, tied, tieSlots: slots };
}

function scoreShortlist(picks: ReturnType<typeof shortlist>, actual: Set<number>) {
  const hitsIn = (numbers: number[]) => numbers.filter(number => actual.has(number)).length;
  // Credit the exact average over all ways of breaking a cutoff tie, not a sampled pick.
  const hits = hitsIn(picks.included) + (picks.tied.length ? hitsIn(picks.tied) * picks.tieSlots / picks.tied.length : 0);
  return { ...picks, hits };
}

const newCounts = (size: number): Counts[] => Array.from({ length: size }, () => ({ hits: 0, exposures: 0 }));
const rankScore = (counts?: Counts) => {
  const { priorStrength } = NEIGHBOUR_NUMBER_REPLAY;
  return ((counts?.hits ?? 0) * FIELD_SIZE + priorStrength * DRAW_SIZE)
    / (((counts?.exposures ?? 0) + priorStrength) * FIELD_SIZE);
};
const droughtBand = (age: number) => age < 3 ? 0 : age < 6 ? 1 : age < 10 ? 2 : 3;

export interface NeighbourNumberReplayRow {
  drawId: number;
  date: string;
  cloudSize: number;
  actualCloudHits: number;
  equalChoiceHits: number;
  knownDroughts: number;
  methods: Record<RankingMethod, ReturnType<typeof scoreShortlist>>;
}

/** Uses the audit's real, scheduled transitions in chronological order. */
export function replayNeighbourNumbers(rows: readonly NeighbourOccurrenceRow[], cloud: NeighbourReplayCloud = "either") {
  const { warmup, shortlistSize } = NEIGHBOUR_NUMBER_REPLAY;
  const byNumber = newCounts(FIELD_SIZE + 1);
  const byDrought = newCounts(4);
  const lastSeen = new Map<number, number>();
  const trials: NeighbourNumberReplayRow[] = [];
  let drawsSeen = 0;
  let previousTarget: string | undefined;
  let noChoiceDraws = 0;
  const recordDraw = (numbers: readonly number[]) => {
    drawsSeen += 1;
    numbers.forEach(number => lastSeen.set(number, drawsSeen));
  };

  for (const [index, row] of rows.entries()) {
    if (row.previousDate !== previousTarget) {
      // A schedule gap makes any drought spanning it unknown until the number is seen again.
      lastSeen.clear();
      if (row.earlierSource) recordDraw(row.earlierSource.numbers);
      recordDraw(row.previousNumbers);
    }
    const targets = cloud === "pm1" ? row.pm1Targets : cloud === "pm2" ? row.pm2Targets
      : [...new Set([...row.pm1Targets, ...row.pm2Targets])];
    const inputs = targets.map(number => {
      const last = lastSeen.get(number);
      return { number, band: last === undefined ? null : droughtBand(drawsSeen - last) };
    });
    const canCompare = index >= warmup && targets.length > shortlistSize;
    const numberPicks = canCompare ? shortlist(inputs.map(({ number }) => ({ number, score: rankScore(byNumber[number]) })), shortlistSize) : null;
    const droughtPicks = canCompare ? shortlist(inputs.map(({ number, band }) => ({ number, score: rankScore(band === null ? undefined : byDrought[band]) })), shortlistSize) : null;

    const actual = new Set(row.drawnNumbers);
    if (numberPicks && droughtPicks) {
      const actualCloudHits = targets.filter(number => actual.has(number)).length;
      trials.push({
        drawId: row.drawId, date: row.date, cloudSize: targets.length, actualCloudHits,
        equalChoiceHits: shortlistSize * actualCloudHits / targets.length,
        knownDroughts: inputs.filter(input => input.band !== null).length,
        methods: { numberHistory: scoreShortlist(numberPicks, actual), droughtLength: scoreShortlist(droughtPicks, actual) },
      });
    } else if (index >= warmup) noChoiceDraws += 1;

    for (const { number, band } of inputs) {
      const hit = Number(actual.has(number));
      byNumber[number].exposures += 1;
      byNumber[number].hits += hit;
      if (band !== null) {
        byDrought[band].exposures += 1;
        byDrought[band].hits += hit;
      }
    }
    recordDraw(row.drawnNumbers);
    previousTarget = row.date;
  }

  const equalChoiceMean = trials.length ? trials.reduce((sum, row) => sum + row.equalChoiceHits, 0) / trials.length : null;
  const summaries = NEIGHBOUR_RANK_METHODS.map(method => {
    const comparison = summarizeNumberGroupComparison(trials.map(row => row.methods[method].hits - row.equalChoiceHits));
    return { method, comparison, meanHits: comparison.mean === null ? null : equalChoiceMean! + comparison.mean };
  });
  return { trials, equalChoiceMean, summaries, noChoiceDraws };
}
