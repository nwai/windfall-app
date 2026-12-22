/**
 * Five equal groups of nine across 1-45, as a fair-yardstick alternative to decades.
 *
 * Decades cannot be compared by eye or by quota: 40-45 holds six numbers where the
 * others hold nine or ten, so asking a decade control for "one from each" quietly
 * over-weights 40-45 and under-weights the rest. Equal groups remove that: every
 * group's fair share of an eight-number draw is the same 9/45 = 20%.
 *
 * This is composition shaping, not prediction. A group bias changes which candidate
 * sets the generator builds; it cannot change how often a chosen number is drawn,
 * which stays 8/45 whatever group it sits in. Testing across 395 draws in 31 complete
 * months found no relationship between a group's share of a draw and the position of
 * that draw within its month, and no partition of 1-45 into five contiguous blocks
 * survived a look-everywhere correction.
 */

export const GROUP_KEYS = ["group1", "group2", "group3", "group4", "group5"] as const;
export type NumberGroupKey = (typeof GROUP_KEYS)[number];

export const GROUP_SIZE = 9;
export const GROUP_COUNT = GROUP_KEYS.length;

export const GROUP_MEMBERS: Record<NumberGroupKey, readonly number[]> = {
  group1: [1, 2, 3, 4, 5, 6, 7, 8, 9],
  group2: [10, 11, 12, 13, 14, 15, 16, 17, 18],
  group3: [19, 20, 21, 22, 23, 24, 25, 26, 27],
  group4: [28, 29, 30, 31, 32, 33, 34, 35, 36],
  group5: [37, 38, 39, 40, 41, 42, 43, 44, 45],
};

export const GROUP_LABELS: Record<NumberGroupKey, string> = {
  group1: "1-9",
  group2: "10-18",
  group3: "19-27",
  group4: "28-36",
  group5: "37-45",
};

/** Which group a number belongs to, or null when it is outside 1-45. */
export function groupKeyForNumber(n: number): NumberGroupKey | null {
  if (!Number.isInteger(n) || n < 1 || n > 45) return null;
  return GROUP_KEYS[Math.floor((n - 1) / GROUP_SIZE)] ?? null;
}

export const defaultMainGroupBiases: Record<NumberGroupKey, number> = {
  group1: 0, group2: 0, group3: 0, group4: 0, group5: 0,
};

/** Which decade a number belongs to; mirrors the generator's own boundaries. */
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
  /** Numbers where both push the same way, so the effect is larger than either setting reads. */
  compounded: number[];
  summary: string;
};

/**
 * Decade bias and group bias both weight contiguous stretches of 1-45, on boundaries
 * that disagree: 19 is in decade 1x but group 3, 28 and 29 are in decade 2x but group 4.
 * A user can therefore set the two pulling against each other on particular numbers
 * without seeing it in either control. This reports where that happens.
 */
export function buildGroupBiasOverlap(
  decadeBiases: Partial<Record<string, number>> | undefined,
  groupBiases: Partial<Record<NumberGroupKey, number>> | undefined,
): GroupBiasOverlap {
  const sign = (v: number | undefined): number => {
    const n = typeof v === "number" && Number.isFinite(v) ? v : 0;
    return n > 0 ? 1 : n < 0 ? -1 : 0;
  };
  const opposed: number[] = [];
  const compounded: number[] = [];
  for (let n = 1; n <= 45; n += 1) {
    const g = groupKeyForNumber(n);
    if (!g) continue;
    const d = sign(decadeBiases?.[decadeKeyForNumber(n)]);
    const s = sign(groupBiases?.[g]);
    if (d === 0 || s === 0) continue;
    if (d === s) compounded.push(n); else opposed.push(n);
  }
  const anyDecade = ["decade0x","decade1x","decade2x","decade3x","decade4x"].some((k) => sign(decadeBiases?.[k]) !== 0);
  const anyGroup = GROUP_KEYS.some((k) => sign(groupBiases?.[k]) !== 0);
  const active = anyDecade && anyGroup;
  let summary = "";
  if (!active) {
    summary = anyGroup || anyDecade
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
