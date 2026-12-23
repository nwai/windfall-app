/**
 * Equal groups across 1-45, at two granularities, as a fair-yardstick alternative to decades.
 *
 * Decades cannot be set or read fairly: 40-45 holds six numbers where the others hold nine
 * or ten, so "the same bias everywhere" is not the same request everywhere, and the 4x band
 * looks permanently sparse in a grid for a reason that has nothing to do with the draws.
 * Equal groups remove that. Every group of a given mode is the same size, so a setting means
 * the same thing in each, and a band that looks busy or empty means the same thing in each.
 *
 * The two modes are alternatives, never both at once. "nines" is five groups of nine, "fives"
 * is nine groups of five. Nine-of-five is simply the finer instrument: anything five-of-nine
 * can express it can express slightly more precisely, so they are two resolutions of one idea
 * rather than two complementary controls. Running both would also stack multiplicatively on
 * top of the decade bias, where three dials each reading at most 5 could put roughly 43x
 * between the most and least favoured number without any of them saying so.
 *
 * This is composition shaping, not prediction. A group bias changes which candidate sets the
 * generator builds; it cannot change how often a chosen number is drawn, which stays 8/45
 * whatever group it sits in. Across 395 draws in 31 complete months neither partition showed
 * any relationship between a group's share of a draw and where that draw falls in its month:
 * five-of-nine came to p = 0.068, nine-of-five to p = 0.80, and in both cases the best-looking
 * cut of 1-45 lost its significance once corrected for how many cuts were tried.
 */

export type GroupMode = "nines" | "fives";

export const GROUP_MODES: readonly GroupMode[] = ["nines", "fives"] as const;

/** Numbers per group. The mode is named for the group's size, not the number of groups. */
export const GROUP_SIZE_BY_MODE: Record<GroupMode, number> = { nines: 9, fives: 5 };

export const GROUP_MODE_LABELS: Record<GroupMode, string> = {
  nines: "Five groups of nine",
  fives: "Nine groups of five",
};

/** Share of an eight-number draw a single group is entitled to by size alone. */
export function fairSharePercent(mode: GroupMode): number {
  return (GROUP_SIZE_BY_MODE[mode] / 45) * 100;
}

/**
 * Keys per mode. The nines keys are unchanged from when that mode was the only one, so
 * presets saved before the second mode existed still restore.
 */
export const GROUP_KEYS_BY_MODE: Record<GroupMode, readonly string[]> = {
  nines: ["group1", "group2", "group3", "group4", "group5"],
  fives: ["fifth1", "fifth2", "fifth3", "fifth4", "fifth5", "fifth6", "fifth7", "fifth8", "fifth9"],
};

export function groupKeys(mode: GroupMode): readonly string[] {
  return GROUP_KEYS_BY_MODE[mode];
}

export function groupMembers(mode: GroupMode, key: string): readonly number[] {
  const index = GROUP_KEYS_BY_MODE[mode].indexOf(key);
  if (index < 0) return [];
  const size = GROUP_SIZE_BY_MODE[mode];
  return Array.from({ length: size }, (_, i) => index * size + i + 1);
}

export function groupLabel(mode: GroupMode, key: string): string {
  const members = groupMembers(mode, key);
  return members.length === 0 ? "" : `${members[0]}-${members[members.length - 1]}`;
}

/** Which group of this mode a number belongs to, or null when it is outside 1-45. */
export function groupKeyForNumber(mode: GroupMode, n: number): string | null {
  if (!Number.isInteger(n) || n < 1 || n > 45) return null;
  return GROUP_KEYS_BY_MODE[mode][Math.floor((n - 1) / GROUP_SIZE_BY_MODE[mode])] ?? null;
}

export function defaultBiases(mode: GroupMode): Record<string, number> {
  return Object.fromEntries(GROUP_KEYS_BY_MODE[mode].map((key) => [key, 0]));
}

/** True when any group of this mode is set away from neutral. */
export function anyBiasSet(mode: GroupMode, biases: Partial<Record<string, number>> | undefined): boolean {
  return GROUP_KEYS_BY_MODE[mode].some((key) => {
    const v = biases?.[key];
    return typeof v === "number" && Number.isFinite(v) && v !== 0;
  });
}

/** Human summary of the set groups, for the settings receipt. */
export function biasSummary(mode: GroupMode, biases: Partial<Record<string, number>> | undefined): string {
  return GROUP_KEYS_BY_MODE[mode]
    .filter((key) => {
      const v = biases?.[key];
      return typeof v === "number" && Number.isFinite(v) && v !== 0;
    })
    .map((key) => `${groupLabel(mode, key)} ${(biases?.[key] as number) > 0 ? "+" : ""}${biases?.[key]}`)
    .join(", ");
}

/**
 * Total appearances per group across a window, from a per-number count map.
 *
 * Counts mains and supplementaries together, because that is what a group bias weights:
 * showing mains alone beside the control would understate what the setting acts on.
 *
 * Equal group sizes are what make these totals worth putting side by side. Decade totals
 * cannot be compared directly, since 40-45 has six numbers to the others' nine or ten.
 * The totals describe the window and nothing else: a group's count says nothing about
 * what the next draw will contain.
 */
export function groupWindowHits(
  mode: GroupMode,
  counts: Map<number, number> | undefined,
): Record<string, number> {
  const totals = Object.fromEntries(GROUP_KEYS_BY_MODE[mode].map((key) => [key, 0]));
  if (!counts) return totals;
  counts.forEach((count, n) => {
    if (!Number.isFinite(count) || count <= 0) return;
    const key = groupKeyForNumber(mode, n);
    if (key) totals[key] += count;
  });
  return totals;
}

/** What a group would hold if the window's numbers fell evenly by group size. */
export function groupWindowExpected(
  mode: GroupMode,
  counts: Map<number, number> | undefined,
): number {
  if (!counts) return 0;
  let total = 0;
  counts.forEach((count, n) => {
    if (Number.isFinite(count) && count > 0 && groupKeyForNumber(mode, n)) total += count;
  });
  return total / GROUP_KEYS_BY_MODE[mode].length;
}

function decadeKeyForNumber(n: number): string {
  if (n >= 1 && n <= 9) return "decade0x";
  if (n >= 10 && n <= 19) return "decade1x";
  if (n >= 20 && n <= 29) return "decade2x";
  if (n >= 30 && n <= 39) return "decade3x";
  return "decade4x";
}

export type GroupBiasOverlap = {
  /** True when both controls are doing something, so the overlap is real rather than theoretical. */
  active: boolean;
  /** Numbers where one control boosts and the other cuts. */
  opposed: number[];
  /** Numbers where both push the same way, so the effect exceeds what either setting reads. */
  compounded: number[];
  summary: string;
};

/**
 * Decade bias and group bias both weight contiguous stretches of 1-45, on boundaries that
 * disagree, so the two can be set pulling against each other on particular numbers without
 * either control showing it. This reports where that happens.
 */
export function buildGroupBiasOverlap(
  decadeBiases: Partial<Record<string, number>> | undefined,
  mode: GroupMode,
  groupBiases: Partial<Record<string, number>> | undefined,
): GroupBiasOverlap {
  const sign = (v: number | undefined): number => {
    const n = typeof v === "number" && Number.isFinite(v) ? v : 0;
    return n > 0 ? 1 : n < 0 ? -1 : 0;
  };
  const opposed: number[] = [];
  const compounded: number[] = [];
  for (let n = 1; n <= 45; n += 1) {
    const g = groupKeyForNumber(mode, n);
    if (!g) continue;
    const d = sign(decadeBiases?.[decadeKeyForNumber(n)]);
    const s = sign(groupBiases?.[g]);
    if (d === 0 || s === 0) continue;
    if (d === s) compounded.push(n); else opposed.push(n);
  }
  const anyDecade = ["decade0x", "decade1x", "decade2x", "decade3x", "decade4x"]
    .some((k) => sign(decadeBiases?.[k]) !== 0);
  const active = anyDecade && anyBiasSet(mode, groupBiases);
  let summary = "";
  if (!active) {
    summary = anyDecade || anyBiasSet(mode, groupBiases)
      ? "Only one of the two range controls is set, so there is no overlap to resolve."
      : "Neither range control is set.";
  } else {
    const parts: string[] = [];
    if (opposed.length > 0) {
      parts.push(`pull against each other on ${opposed.length} number${opposed.length === 1 ? "" : "s"}`
        + ` (${opposed.join(", ")})`);
    }
    if (compounded.length > 0) {
      parts.push(`compound on ${compounded.length} number${compounded.length === 1 ? "" : "s"}`);
    }
    summary = `Decade bias and group bias are both active. They ${parts.join(", and ")}.`
      + " Their boundaries disagree, so neither control shows this on its own.";
  }
  return { active, opposed, compounded, summary };
}
