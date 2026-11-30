/**
 * Weekday Windfall prize evaluation.
 *
 * A standard entry is SIX numbers. The two supplementary numbers are drawn by the
 * operator and cannot be chosen by the player; they decide Divisions 2, 5 and 6 by being
 * compared against the player's six numbers.
 *
 * These functions therefore take the player's six numbers only. There is deliberately no
 * parameter for "player supplementary numbers": counting such numbers would give an entry
 * eight chances to match instead of six, which overstates the any-prize rate by about 3x
 * and awards a better division than a real ticket wins on roughly 2.5% of lines.
 * Measured and documented in docs/MAINS_SUPPS_PRIZE_MODEL_AUDIT_2026-11-26.md.
 *
 * Only the first six distinct numbers of `entry` are counted. Anything beyond them is
 * ignored rather than treated as extra matching power, so a careless caller cannot
 * reintroduce the inflated model.
 */
export type WeekdayWindfallPrizeDivision = "Div1" | "Div2" | "Div3" | "Div4" | "Div5" | "Div6" | "—";

/** Numbers in one standard game: the line the player buys. */
export const WEEKDAY_WINDFALL_ENTRY_SIZE = 6;

/** Numbers in one draw: six mains then two supplementaries. */
export const WEEKDAY_WINDFALL_DRAW_SIZE = 8;

/**
 * Splits a recorded 8-number row into the six numbers played and the two supplementary slots.
 *
 * The convention is positional and fixed: the first six numbers are the mains, the last two are
 * the supplementaries. Use this rather than open-coding `slice(0, 6)` so the convention has one
 * definition.
 *
 * `suppSlots` is NOT part of the entry. For a candidate it is what the row would supply as
 * supplementaries if treated as a hypothetical draw; for a real draw it is the drawn supps.
 * Only `played` is ever passed to the prize functions.
 */
export function splitWeekdayWindfallRow(
  numbers: readonly number[],
): { played: number[]; suppSlots: number[] } {
  return {
    played: numbers.slice(0, WEEKDAY_WINDFALL_ENTRY_SIZE),
    suppSlots: numbers.slice(WEEKDAY_WINDFALL_ENTRY_SIZE, WEEKDAY_WINDFALL_DRAW_SIZE),
  };
}

const DIVISION_RANK: Record<WeekdayWindfallPrizeDivision, number> = {
  Div1: 1,
  Div2: 2,
  Div3: 3,
  Div4: 4,
  Div5: 5,
  Div6: 6,
  "—": 99,
};

const DIVISION_SORT_WEIGHT: Record<WeekdayWindfallPrizeDivision, number> = {
  Div1: 7,
  Div2: 6,
  Div3: 5,
  Div4: 4,
  Div5: 3,
  Div6: 2,
  "—": 0,
};

/** The six numbers actually played: distinct, capped at the standard entry size. */
const playedNumbers = (entry: readonly number[]): number[] => (
  Array.from(new Set(entry)).slice(0, WEEKDAY_WINDFALL_ENTRY_SIZE)
);

/**
 * How many of the player's six numbers appear among the drawn main numbers and among the
 * drawn supplementary numbers. The drawn sets are disjoint, so the two counts never
 * double-count a number and together cannot exceed six.
 */
export function computeWeekdayWindfallPrizeHits(
  entry: readonly number[],
  drawnMain: Set<number>,
  drawnSupp: Set<number>
): { mainHits: number; suppHits: number } {
  const selected = playedNumbers(entry);
  const mainHits = selected.filter((n) => drawnMain.has(n)).length;
  const suppHits = selected.filter((n) => drawnSupp.has(n)).length;
  return { mainHits, suppHits };
}

export function computeWeekdayWindfallPrizeDivision(
  entry: readonly number[],
  drawnMain: Set<number>,
  drawnSupp: Set<number>
): WeekdayWindfallPrizeDivision {
  if (drawnMain.size < 6 || drawnSupp.size < 2) return "—";
  const { mainHits, suppHits } = computeWeekdayWindfallPrizeHits(entry, drawnMain, drawnSupp);
  if (mainHits === 6) return "Div1";
  if (mainHits === 5 && suppHits >= 1) return "Div2";
  if (mainHits === 5) return "Div3";
  if (mainHits === 4) return "Div4";
  if (mainHits === 3 && suppHits >= 1) return "Div5";
  if ((mainHits === 1 || mainHits === 2) && suppHits === 2) return "Div6";
  return "—";
}

export function rankWeekdayWindfallPrizeDivision(division: WeekdayWindfallPrizeDivision): number {
  return DIVISION_RANK[division];
}

export function computeWeekdayWindfallPrizeScore(
  entry: readonly number[],
  drawnMain: Set<number>,
  drawnSupp: Set<number>
): number {
  const division = computeWeekdayWindfallPrizeDivision(entry, drawnMain, drawnSupp);
  const { mainHits, suppHits } = computeWeekdayWindfallPrizeHits(entry, drawnMain, drawnSupp);
  return DIVISION_SORT_WEIGHT[division] * 100 + mainHits * 10 + suppHits;
}
