import { describe, expect, it } from "vitest";
import { generateCandidates } from "../src/generateCandidates";
import { generatePasteWeightedCandidates } from "../src/lib/pasteWeightedCandidates";
import { seededRandom } from "../src/lib/settingsTransparency";
import type { Draw, Knobs } from "../src/types";

/**
 * A switched-off feature must not change what is generated, even when its settings are supplied
 * in full. This is the invariant a real bug broke on 2026-12-13: the Paste-Weighted panel passed
 * its per-ratio quotas whether or not the odd/even rule was on, and the generator read the
 * presence of those quotas as the rule being active. With the rule off the quotas were empty, the
 * row target collapsed to zero, and nothing was generated at all.
 *
 * The lesson generalises past that one site: wherever a feature is gated, the gate has to be the
 * `enabled` flag and never the presence of the options object. A grep finds the shape of that
 * mistake but cannot tell a real one from a guarded one, so this asserts the behaviour instead,
 * for every gated feature at once.
 */

const knobs: Knobs = { enableSDE1: false, enableHC3: false, enableOGA: false, enableGPWF: false, enableEntropy: false,
  enableHamming: false, enableJaccard: false, F: 0, M: 0, Q: 0, Y: 0, Historical_Weight: 0,
  gpwf_window_size: 0, gpwf_bias_factor: 0, gpwf_floor: 0, gpwf_scale_multiplier: 0, lambda: 0,
  octagonal_top: 9, exact_set_override: false, hamming_relax: false, gpwf_targeted_mode: false };

const history: Draw[] = [
  { date: "2026-06-01", main: [1, 2, 3, 4, 10, 20], supp: [30, 40] },
  { date: "2026-06-03", main: [6, 7, 8, 13, 14, 15], supp: [16, 17] },
  { date: "2026-06-05", main: [5, 9, 11, 19, 21, 29], supp: [23, 24] },
  { date: "2026-06-08", main: [2, 12, 22, 32, 42, 44], supp: [7, 18] },
  { date: "2026-06-10", main: [3, 13, 23, 33, 43, 45], supp: [8, 19] },
  { date: "2026-06-12", main: [4, 14, 24, 34, 41, 36], supp: [9, 20] },
  { date: "2026-06-15", main: [5, 15, 25, 35, 39, 27], supp: [10, 21] },
  { date: "2026-06-17", main: [6, 16, 26, 31, 37, 28], supp: [11, 22] },
];

/** Positional indices, confirmed against the arguments the existing generator tests pass. */
const ARG = {
  selectedBoostOptions: 11,
  ogaBiasOptions: 25,
  scoringGenerationProfile: 45,
  d1TerminalMomentumProfile: 46,
  latestNeighbourSupportOptions: 48,
  strictDroughtQuotaOptions: 49,
  empiricalDroughtQuotaOptions: 50,
  terminalShapeQuotaOptions: 55,
  terminalRunRuleOptions: 56,
} as const;

/** Settings filled in as a user would have them, but with the feature itself switched off. */
const disabledButPopulated: Record<keyof typeof ARG, unknown> = {
  selectedBoostOptions: { enabled: false, factor: 3 },
  ogaBiasOptions: { enabled: false, preferredBand: "high", bands: { low: 1, mid: 2, high: 3 } },
  scoringGenerationProfile: { enabled: false, strength: "strong" },
  d1TerminalMomentumProfile: { enabled: false, digits: [1, 2, 3] },
  latestNeighbourSupportOptions: {
    // A nested feature left on inside a parent that is off: the parent must still win.
    enabled: false, mode: "pm1pm2", profileQuotas: { enabled: true }, supportBoostFactor: 3,
    recentWindow: 10, maxRecentConsecutiveHits: 7, droughtDisqualifyThreshold: 6,
  },
  strictDroughtQuotaOptions: { enabled: false, minCount: 4, shortlist: [5, 9, 11, 19], sourceLabel: "strict" },
  empiricalDroughtQuotaOptions: { enabled: false, minCount: 3, shortlist: [2, 12, 22], sourceLabel: "empirical" },
  terminalShapeQuotaOptions: {
    enabled: false, selectedShapes: ["2+2+1+1+1+1"], shapeOptions: [{ shape: "2+2+1+1+1+1", count: 3, percent: 50 }],
    allocationBasis: "equal",
  },
  terminalRunRuleOptions: {
    enabled: false, mode: "allocation", selectedRuns: ["6-7"],
    runOptions: [{ run: "6-7", count: 2, percent: 40 }], allocationBasis: "equal",
  },
};

const run = (overrides: Partial<Record<number, unknown>> = {}) => {
  const args: Parameters<typeof generateCandidates> =
    [6, history, knobs, () => {}, [], [], false, 0, [], [], [], undefined, 0, 0, 1, 0];
  args[39] = 1;
  args[54] = seededRandom(7);
  for (const [index, value] of Object.entries(overrides)) {
    (args as unknown[])[Number(index)] = value;
  }
  return generateCandidates(...args);
};

describe("a switched-off feature cannot change what is generated", () => {
  const baseline = run();

  it("produces a usable baseline to compare against", () => {
    // Without this the comparisons below would pass vacuously on two empty results.
    expect(baseline.candidates.length).toBeGreaterThan(0);
  });

  it.each(Object.keys(ARG) as (keyof typeof ARG)[])(
    "%s supplied in full but disabled leaves the output untouched",
    (feature) => {
      const withDisabled = run({ [ARG[feature]]: disabledButPopulated[feature] });
      expect(withDisabled.candidates.length).toBe(baseline.candidates.length);
      expect(withDisabled.candidates.map((row) => [...row.main, ...(row.supp ?? [])]))
        .toEqual(baseline.candidates.map((row) => [...row.main, ...(row.supp ?? [])]));
    },
  );

  it("stays untouched with every disabled feature supplied at once", () => {
    const all = Object.fromEntries(
      (Object.keys(ARG) as (keyof typeof ARG)[]).map((feature) => [ARG[feature], disabledButPopulated[feature]]),
    );
    const withAll = run(all);
    expect(withAll.candidates.map((row) => [...row.main, ...(row.supp ?? [])]))
      .toEqual(baseline.candidates.map((row) => [...row.main, ...(row.supp ?? [])]));
  });
});

describe("the same invariant in the Paste-Weighted generator", () => {
  const paste = [
    "1,5,12,19,27,33", "2,5,14,19,28,35", "3,8,12,22,27,41",
    "1,9,16,23,30,38", "4,5,12,20,27,44", "7,11,18,25,31,42",
  ].join("\n");
  const generate = (constraints: Record<string, unknown> = {}) =>
    generatePasteWeightedCandidates(paste, {
      candidateCount: 5, rng: seededRandom(7),
      constraints: constraints as Parameters<typeof generatePasteWeightedCandidates>[1]["constraints"],
    });

  const baseline = generate();

  it("produces a usable baseline to compare against", () => {
    expect(baseline.candidates.length).toBeGreaterThan(0);
  });

  const disabled: Record<string, unknown> = {
    // The exact shape of the 2026-12-13 bug: quotas present while the rule is off.
    oddEven: { enabled: false, selectedRatios: ["4:2", "3:3"], quotas: { "4:2": 3, "3:3": 2 } },
    adaptiveShape: { enabled: false, mode: "quota", profileOptions: [{ ratio: "S2:1 D3:2", count: 2, percent: 50 }] },
    stageIdm: { enabled: false, targetCounts: [0, 2, 2, 1, 1, 0, 0, 0, 0] },
    monthlyAcceptanceNeeds: { enabled: false, targetCounts: [0, 2, 2, 1, 1, 0, 0, 0, 0] },
  };

  it.each(Object.keys(disabled))("%s supplied in full but disabled leaves the output untouched", (key) => {
    const withDisabled = generate({ [key]: disabled[key] });
    expect(withDisabled.candidates.length).toBe(baseline.candidates.length);
    expect(withDisabled.candidates.map((row) => row.main)).toEqual(baseline.candidates.map((row) => row.main));
  });

  it("stays untouched with every disabled constraint supplied at once", () => {
    const withAll = generate(disabled);
    expect(withAll.candidates.map((row) => row.main)).toEqual(baseline.candidates.map((row) => row.main));
  });
});
