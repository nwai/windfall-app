import type { Draw } from "../types";

export type NeighbourUsageScope = "mains" | "all8";

export interface NeighbourUsageFacts {
  scope: NeighbourUsageScope;
  /** Consecutive draw pairs measured. */
  transitions: number;
  /** Numbers counted per draw: six played, or all eight. */
  slots: number;
  meanPm1: number;
  meanPm2: number;
  meanCombined: number;
  /** What the same clouds would give if the next draw fell at random. */
  chancePm1: number;
  chancePm2: number;
  chanceCombined: number;
  /** Share of transitions whose draw held at least one neighbour. */
  withAtLeastOne: number;
  /** Mean size of the ±1 and ±2 clouds, which is why the counts are what they are. */
  meanCloudPm1: number;
  meanCloudPm2: number;
}

const FIELD = 45;

/**
 * How many ±1/±2 neighbours of the immediately previous draw actually turn up, beside what
 * chance alone would put there.
 *
 * Both halves are reported on purpose. The counts are high and nearly every draw has one, which
 * is worth knowing; but the clouds from eight numbers cover about half the field, so a high count
 * is what chance produces too. Showing the observed figure without the chance figure beside it
 * would read as evidence of an affinity that the comparison does not support.
 *
 * Always built from the single preceding draw.
 */
export function buildNeighbourUsageFacts(
  history: readonly Draw[] | null | undefined,
  scope: NeighbourUsageScope = "mains",
): NeighbourUsageFacts | null {
  const draws = (history ?? []).filter(draw => Array.isArray(draw?.main) && draw.main.length > 0);
  if (draws.length < 2) return null;
  const slots = scope === "mains" ? 6 : 8;

  let pm1 = 0, pm2 = 0, chance1 = 0, chance2 = 0, withOne = 0, cloud1 = 0, cloud2 = 0, transitions = 0;
  for (let i = 1; i < draws.length; i++) {
    const previous = [...draws[i - 1].main, ...(draws[i - 1].supp ?? [])];
    const previousSet = new Set(previous);
    const onePm = new Set<number>(), twoPm = new Set<number>();
    for (const n of previous) {
      for (const offset of [-1, 1]) {
        const value = n + offset;
        if (value >= 1 && value <= FIELD && !previousSet.has(value)) onePm.add(value);
      }
      for (const offset of [-2, 2]) {
        const value = n + offset;
        if (value >= 1 && value <= FIELD && !previousSet.has(value)) twoPm.add(value);
      }
    }
    const current = scope === "mains" ? draws[i].main : [...draws[i].main, ...(draws[i].supp ?? [])];
    const hit1 = current.filter(n => onePm.has(n)).length;
    const hit2 = current.filter(n => twoPm.has(n)).length;
    pm1 += hit1; pm2 += hit2;
    if (hit1 + hit2 > 0) withOne += 1;
    // The same cloud, with the draw placed at random across the field.
    chance1 += slots * onePm.size / FIELD;
    chance2 += slots * twoPm.size / FIELD;
    cloud1 += onePm.size; cloud2 += twoPm.size;
    transitions += 1;
  }
  if (!transitions) return null;

  return {
    scope, transitions, slots,
    meanPm1: pm1 / transitions,
    meanPm2: pm2 / transitions,
    meanCombined: (pm1 + pm2) / transitions,
    chancePm1: chance1 / transitions,
    chancePm2: chance2 / transitions,
    chanceCombined: (chance1 + chance2) / transitions,
    withAtLeastOne: withOne / transitions,
    meanCloudPm1: cloud1 / transitions,
    meanCloudPm2: cloud2 / transitions,
  };
}

/** One sentence stating both halves, so the count is never read on its own. */
export function describeNeighbourUsageFacts(facts: NeighbourUsageFacts | null): string {
  if (!facts) return "Not enough history to measure neighbour counts.";
  const where = facts.scope === "mains" ? "the six played numbers" : "all eight numbers";
  return `Over ${facts.transitions} draw transitions, ${where} held on average ${facts.meanPm1.toFixed(2)} ±1 and ${facts.meanPm2.toFixed(2)} ±2 neighbours of the previous draw, and ${(facts.withAtLeastOne * 100).toFixed(1)}% of draws held at least one. Chance alone gives ${facts.chancePm1.toFixed(2)} and ${facts.chancePm2.toFixed(2)}, because the clouds already cover about ${Math.round(facts.meanCloudPm1 + facts.meanCloudPm2)} of the 45 numbers. The counts are real; the match to chance is why this shapes composition rather than improving any prize division's odds.`;
}
