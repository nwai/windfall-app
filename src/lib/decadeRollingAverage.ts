import type { Draw } from "../types";

/**
 * Per-decade appearance rates over the active WFMQYH window, as a rolling figure.
 *
 * Counts mains and supplementaries together, because a decade bias weights both.
 *
 * Decade sizes differ, so these rates are NOT comparable between decades: a draw puts eight
 * numbers on the board, so a ten-number decade expects 8 x 10/45 = 1.78 per draw while 40-45
 * expects 8 x 6/45 = 1.07. Each decade is therefore reported with its own chance rate, and the
 * comparison to make is a decade against its own expectation rather than against its neighbour.
 * That size problem is exactly what the equal groups exist to avoid.
 *
 * A rate describes the window and nothing else. Every number is a main with chance 6/45 and a
 * supplementary with chance 2/45 in every draw, whatever its decade has been doing.
 */

export const DECADE_RANGES = [
  { key: "decade0x", from: 1, to: 9 },
  { key: "decade1x", from: 10, to: 19 },
  { key: "decade2x", from: 20, to: 29 },
  { key: "decade3x", from: 30, to: 39 },
  { key: "decade4x", from: 40, to: 45 },
] as const;

export type DecadeRangeKey = (typeof DECADE_RANGES)[number]["key"];

/** Draws per rolling span. Thirteen is the usual number of draws in a month. */
export const DEFAULT_ROLLING_SPAN = 13;

export type DecadeRollingAverage = {
  key: DecadeRangeKey;
  /** Numbers the decade holds, which sets its expected rate. */
  size: number;
  /** Appearances per draw over the trailing span. */
  rolling: number;
  /** Appearances per draw over the whole window, for the direction of travel. */
  window: number;
  /** What a draw gives this decade by size alone: 8 x size / 45. */
  chance: number;
  /** Rolling minus chance, so a reader does not have to subtract. */
  departure: number;
};

export type DecadeRollingAverages = {
  /** Draws actually used for the rolling figure; smaller than the span early in a window. */
  span: number;
  /** Draws in the active window. */
  windowDraws: number;
  byDecade: Record<DecadeRangeKey, DecadeRollingAverage>;
};

const decadeOf = (n: number): DecadeRangeKey | null => {
  if (!Number.isInteger(n) || n < 1 || n > 45) return null;
  return DECADE_RANGES.find((d) => n >= d.from && n <= d.to)?.key ?? null;
};

const countInto = (draws: readonly Draw[]): Record<DecadeRangeKey, number> => {
  const totals = Object.fromEntries(DECADE_RANGES.map((d) => [d.key, 0])) as Record<DecadeRangeKey, number>;
  for (const draw of draws) {
    for (const n of [...(draw?.main ?? []), ...(draw?.supp ?? [])]) {
      const key = decadeOf(n);
      if (key) totals[key] += 1;
    }
  }
  return totals;
};

/**
 * `history` is the active WFMQYH window, oldest first. The rolling figure uses the last
 * `span` draws of it; with fewer draws than that it uses what there is and reports how many.
 */
export function buildDecadeRollingAverages(
  history: readonly Draw[] | undefined,
  span: number = DEFAULT_ROLLING_SPAN,
): DecadeRollingAverages {
  const draws = (history ?? []).filter(Boolean);
  const wanted = Number.isInteger(span) && span > 0 ? span : DEFAULT_ROLLING_SPAN;
  const used = Math.min(wanted, draws.length);
  const recent = used > 0 ? draws.slice(-used) : [];
  const recentTotals = countInto(recent);
  const windowTotals = countInto(draws);
  const byDecade = Object.fromEntries(DECADE_RANGES.map((d) => {
    const size = d.to - d.from + 1;
    const chance = (8 * size) / 45;
    const rolling = used > 0 ? recentTotals[d.key] / used : 0;
    return [d.key, {
      key: d.key,
      size,
      rolling,
      window: draws.length > 0 ? windowTotals[d.key] / draws.length : 0,
      chance,
      departure: used > 0 ? rolling - chance : 0,
    }];
  })) as Record<DecadeRangeKey, DecadeRollingAverage>;
  return { span: used, windowDraws: draws.length, byDecade };
}
