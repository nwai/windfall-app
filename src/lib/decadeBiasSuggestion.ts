/**
 * Propose Decade Bias values from an observe-only diagnostic, for the user to apply or not.
 *
 * Nothing here applies anything. The suggestion is a preview: the user presses Apply, the
 * trace records where the numbers came from, and the diagnostic stays observe-only. An
 * automatic link would turn observe-only evidence into a generation rule, which the app
 * does not do.
 *
 * It also reports when the chosen source's evidence family is ALREADY reaching generation
 * through another control. That is the real hazard: Latest Neighbour Support has its own
 * quota and the terminal families have run and shape quotas, so deriving decade bias from
 * the same evidence would let one signal enter generation twice with neither trace line
 * showing the overlap.
 *
 * Bias cannot change expected hits. It redistributes which candidate sets are produced.
 */

export const DECADE_KEYS = ["decade0x", "decade1x", "decade2x", "decade3x", "decade4x"] as const;
export type DecadeKey = (typeof DECADE_KEYS)[number];

/** Which numbers each decade covers. 1-9 and 40-45 are short, which matters for some sources. */
export const DECADE_MEMBERS: Record<DecadeKey, readonly number[]> = {
  decade0x: [1, 2, 3, 4, 5, 6, 7, 8, 9],
  decade1x: [10, 11, 12, 13, 14, 15, 16, 17, 18, 19],
  decade2x: [20, 21, 22, 23, 24, 25, 26, 27, 28, 29],
  decade3x: [30, 31, 32, 33, 34, 35, 36, 37, 38, 39],
  decade4x: [40, 41, 42, 43, 44, 45],
};

export type DecadeBiasSourceId = "neighbour-cloud" | "terminal-families" | "current-month-totals";
export type DecadeBiasDirection = "lean-into" | "lean-away";

export interface DecadeBiasSource {
  readonly id: DecadeBiasSourceId;
  readonly label: string;
  /** Registry family this evidence belongs to, used for the double-count check. */
  readonly family: string;
  readonly describesCounts: string;
}

export const DECADE_BIAS_SOURCES: readonly DecadeBiasSource[] = [
  {
    id: "neighbour-cloud",
    label: "Previous \u00b11/\u00b12 Neighbour cloud",
    family: "previous-neighbour",
    describesCounts: "numbers of the current neighbour cloud falling in each decade",
  },
  {
    id: "terminal-families",
    label: "Favoured terminal digit families",
    family: "terminal-digit",
    describesCounts: "numbers whose terminal digit is favoured, counted per decade",
  },
  {
    id: "current-month-totals",
    label: "Current-month decade totals",
    family: "monthly-stage",
    describesCounts: "appearances recorded this month in each decade",
  },
];

export interface DecadeBiasSuggestion {
  readonly sourceId: DecadeBiasSourceId;
  readonly direction: DecadeBiasDirection;
  readonly strength: number;
  readonly counts: Record<DecadeKey, number>;
  readonly biases: Record<DecadeKey, number>;
  /** Largest minus smallest count. A spread of 0 means the source cannot separate decades. */
  readonly spread: number;
  /** True when the source barely separates the decades, so the suggestion is near-flat. */
  readonly flat: boolean;
  readonly rationale: string;
  /** Set when this source's evidence already reaches generation another way. */
  readonly doubleCountWarning: string | null;
}

const clampStrength = (value: number): number => (
  Number.isFinite(value) ? Math.max(1, Math.min(5, Math.round(value))) : 3
);

export const countNumbersByDecade = (numbers: readonly number[]): Record<DecadeKey, number> => {
  const counts = Object.fromEntries(DECADE_KEYS.map((key) => [key, 0])) as Record<DecadeKey, number>;
  for (const value of numbers) {
    if (!Number.isInteger(value) || value < 1 || value > 45) continue;
    for (const key of DECADE_KEYS) {
      if (DECADE_MEMBERS[key].includes(value)) { counts[key] += 1; break; }
    }
  }
  return counts;
};

export const countTerminalFamilyNumbersByDecade = (
  favouredDigits: readonly number[],
): Record<DecadeKey, number> => {
  const digits = new Set(favouredDigits.filter((d) => Number.isInteger(d) && d >= 0 && d <= 9));
  const counts = Object.fromEntries(DECADE_KEYS.map((key) => [key, 0])) as Record<DecadeKey, number>;
  for (const key of DECADE_KEYS) {
    counts[key] = DECADE_MEMBERS[key].filter((value) => digits.has(value % 10)).length;
  }
  return counts;
};

/**
 * Centre the counts on their own mean, then scale so the largest deviation reaches the
 * chosen strength. Decades above their source's average lean one way and those below lean
 * the other, so the suggestion adds no net weight to the field.
 */
export const buildDecadeBiasSuggestion = (input: {
  readonly sourceId: DecadeBiasSourceId;
  readonly counts: Record<DecadeKey, number>;
  readonly direction?: DecadeBiasDirection;
  readonly strength?: number;
  /** Registry families already reaching generation through another enabled control. */
  readonly activeGenerationFamilies?: readonly string[];
}): DecadeBiasSuggestion => {
  const direction = input.direction ?? "lean-into";
  const strength = clampStrength(input.strength ?? 3);
  const counts = input.counts;
  const values = DECADE_KEYS.map((key) => counts[key] ?? 0);
  const mean = values.reduce((sum, value) => sum + value, 0) / DECADE_KEYS.length;
  const deviations = values.map((value) => value - mean);
  const largest = Math.max(...deviations.map(Math.abs));
  const sign = direction === "lean-into" ? 1 : -1;

  const biases = Object.fromEntries(DECADE_KEYS.map((key, index) => [
    key,
    largest === 0 ? 0 : Math.round(sign * strength * (deviations[index] / largest)),
  ])) as Record<DecadeKey, number>;

  const spread = Math.max(...values) - Math.min(...values);
  const source = DECADE_BIAS_SOURCES.find((entry) => entry.id === input.sourceId)!;
  const active = new Set(input.activeGenerationFamilies ?? []);

  return {
    sourceId: input.sourceId,
    direction,
    strength,
    counts,
    biases,
    spread,
    flat: spread <= 1,
    rationale: largest === 0
      ? `${source.label} puts the same count in every decade, so there is nothing to lean either way.`
      : `${source.label}: ${source.describesCounts}. Decades above the source's own average of `
        + `${mean.toFixed(1)} ${direction === "lean-into" ? "gain" : "lose"} weight, those below `
        + `${direction === "lean-into" ? "lose" : "gain"} it, scaled so the largest gap reaches `
        + `${strength}. Applying this changes which sets are generated, not the chance of any number.`,
    doubleCountWarning: active.has(source.family)
      ? `${source.label} already reaches generation through another enabled control, so applying `
        + `this would let the same evidence count twice through two paths. Neither trace line `
        + `would show the overlap.`
      : null,
  };
};
