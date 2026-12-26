import { describe, expect, it } from "vitest";
import { generateCandidates } from "../src/generateCandidates";
import { buildBatesCandidate } from "../src/lib/batesCandidate";
import { generateRwR45Candidates } from "../src/lib/rwr45Candidates";
import { generatePasteWeightedCandidates } from "../src/lib/pasteWeightedCandidates";
import { seededRandom } from "../src/lib/settingsTransparency";
import {
  SUPPLEMENTARY_POOL_FROM_FULL_FIELD,
  UNDRAWN_AFTER_A_DRAW,
  describeDrawRuleFailure,
  describePlayedEntryFailure,
  followsPlayedEntryRule,
  followsWindfallDrawRule,
  supplementaryPoolFrom,
} from "../src/lib/windfallDrawRule";
import type { Draw, Knobs } from "../src/types";

const knobs: Knobs = { enableSDE1: false, enableHC3: false, enableOGA: false, enableGPWF: false, enableEntropy: false,
  enableHamming: false, enableJaccard: false, F: 0, M: 0, Q: 0, Y: 0, Historical_Weight: 0,
  gpwf_window_size: 0, gpwf_bias_factor: 0, gpwf_floor: 0, gpwf_scale_multiplier: 0, lambda: 0,
  octagonal_top: 9, exact_set_override: false, hamming_relax: false, gpwf_targeted_mode: false };

const history: Draw[] = [
  { date: "11/02/26", main: [1, 11, 21, 31, 41, 2], supp: [12, 22] },
  { date: "11/04/26", main: [3, 13, 23, 33, 43, 4], supp: [14, 24] },
  { date: "11/06/26", main: [5, 15, 25, 35, 45, 6], supp: [16, 26] },
];

const runGenerator = (count: number, seed: number, adjust?: (args: unknown[]) => void) => {
  const args: Parameters<typeof generateCandidates> =
    [count, history, knobs, () => {}, [], [], false, 0, [], [], [], undefined, 0, 0, 1, 0];
  args[39] = 1;
  args[54] = seededRandom(seed);
  adjust?.(args as unknown[]);
  return generateCandidates(...args).candidates;
};

describe("the arithmetic the rule rests on", () => {
  it("has the supplementaries chosen from 39, and 37 left over afterwards", () => {
    expect(SUPPLEMENTARY_POOL_FROM_FULL_FIELD).toBe(39);
    expect(UNDRAWN_AFTER_A_DRAW).toBe(37);
  });

  it("steps 45, 39, 38, 37 as the eight come out one at a time", () => {
    // The balls come out singly, so the second supplementary really is chosen from
    // 38. Taking 2 off 39 in one step reaches the same 37 but hides that, and the
    // rule document sets it out this way, so the chain is pinned rather than prose.
    const pool = Array.from({ length: 45 }, (_, index) => index + 1);
    expect(pool).toHaveLength(45);

    const mains = [3, 9, 14, 22, 31, 40];
    const beforeFirstSupplementary = supplementaryPoolFrom(pool, mains);
    expect(beforeFirstSupplementary).toHaveLength(SUPPLEMENTARY_POOL_FROM_FULL_FIELD);
    expect(beforeFirstSupplementary).toHaveLength(39);

    const firstSupplementary = beforeFirstSupplementary[0];
    const beforeSecondSupplementary = supplementaryPoolFrom(beforeFirstSupplementary, [firstSupplementary]);
    expect(beforeSecondSupplementary).toHaveLength(38);
    expect(beforeSecondSupplementary).not.toContain(firstSupplementary);

    const secondSupplementary = beforeSecondSupplementary[0];
    const undrawn = supplementaryPoolFrom(beforeSecondSupplementary, [secondSupplementary]);
    expect(undrawn).toHaveLength(UNDRAWN_AFTER_A_DRAW);
    expect(undrawn).toHaveLength(37);

    // and the eight that came out are exactly the pool less what is left
    expect(45 - undrawn.length).toBe(8);
  });

  it("builds the supplementary pool as the mains' own pool minus the mains", () => {
    const pool = Array.from({ length: 45 }, (_, index) => index + 1);
    const mains = [3, 9, 14, 22, 31, 40];
    const supplementaryPool = supplementaryPoolFrom(pool, mains);
    expect(supplementaryPool).toHaveLength(39);
    for (const main of mains) expect(supplementaryPool).not.toContain(main);
    // and it narrows no further than the pool it was given
    const excluded = pool.filter((n) => n !== 7 && n !== 8);
    expect(supplementaryPoolFrom(excluded, mains)).toHaveLength(37);
  });
});

describe("what breaks the rule, named precisely", () => {
  const main = [1, 2, 3, 4, 5, 6];
  it.each([
    { label: "five mains", main: [1, 2, 3, 4, 5], supp: [7, 8], contains: "5 main numbers" },
    { label: "one supplementary", main, supp: [7], contains: "1 supplementary" },
    { label: "a number above 45", main, supp: [7, 46], contains: "not a whole number" },
    { label: "a number below 1", main: [0, 2, 3, 4, 5, 6], supp: [7, 8], contains: "not a whole number" },
    { label: "a fractional number", main, supp: [7, 8.5], contains: "not a whole number" },
    { label: "a repeated main", main: [1, 1, 3, 4, 5, 6], supp: [7, 8], contains: "main number is repeated" },
    { label: "a repeated supplementary", main, supp: [7, 7], contains: "supplementary number is repeated" },
    { label: "a supplementary that is also a main", main, supp: [6, 8], contains: "both a main and a supplementary" },
  ])("rejects $label", ({ main: m, supp, contains }) => {
    const failure = describeDrawRuleFailure(m, supp);
    expect(failure).not.toBeNull();
    expect(failure).toContain(contains);
  });

  it("accepts a candidate that keeps every condition", () => {
    expect(describeDrawRuleFailure(main, [7, 8])).toBeNull();
    expect(followsWindfallDrawRule(main, [7, 8])).toBe(true);
  });

  it("names the clash as a supplementary-pool failure, because that is what causes it", () => {
    expect(describeDrawRuleFailure(main, [6, 8]))
      .toContain("not drawn from the pool the mains left");
  });
});

describe("every generator obeys the rule", () => {
  it("the main engine, across seeds and candidate counts", () => {
    for (const seed of [1, 7, 11, 23, 101, 999]) {
      for (const count of [1, 4, 12]) {
        for (const candidate of runGenerator(count, seed)) {
          const failure = describeDrawRuleFailure(candidate.main, candidate.supp);
          expect(failure, `seed ${seed}, count ${count}: ${candidate.main} / ${candidate.supp}`).toBeNull();
        }
      }
    }
  });

  it("the main engine, with supplementary-only exclusions in force", () => {
    for (const seed of [3, 19, 57]) {
      const candidates = runGenerator(8, seed, (args) => { args[60] = [7, 8, 9, 10, 11, 12]; });
      expect(candidates.length).toBeGreaterThan(0);
      for (const candidate of candidates) {
        expect(describeDrawRuleFailure(candidate.main, candidate.supp)).toBeNull();
        // the bar itself still holds, and does so without a separate pool
        for (const barred of [7, 8, 9, 10, 11, 12]) expect(candidate.supp).not.toContain(barred);
      }
    }
  });

  it("the main engine, with numbers excluded outright", () => {
    for (const seed of [5, 41]) {
      for (const candidate of runGenerator(6, seed, (args) => { args[4] = [1, 2, 3, 4, 5]; })) {
        expect(describeDrawRuleFailure(candidate.main, candidate.supp)).toBeNull();
        for (const excluded of [1, 2, 3, 4, 5]) {
          expect([...candidate.main, ...candidate.supp]).not.toContain(excluded);
        }
      }
    }
  });

  it("the Bates candidate builder, across seeds", () => {
    for (const seed of [2, 13, 77, 404]) {
      const built = buildBatesCandidate({
        forcedNumbers: [],
        excludedNumbers: [],
        weights: Array.from({ length: 45 }, () => 1),
        rng: seededRandom(seed),
      } as Parameters<typeof buildBatesCandidate>[0]);
      if (!built.ok) continue;
      expect(describeDrawRuleFailure(built.candidate.main, built.candidate.supp), `seed ${seed}`).toBeNull();
    }
  });
});

describe("RwR45, which spreads numbers across seven rows without replacement", () => {
  it("still gives every row six mains and two supplementaries, all eight distinct", () => {
    for (const seed of [1, 9, 44, 256]) {
      const result = generateRwR45Candidates(seededRandom(seed));
      expect(result.candidates.length, `seed ${seed}`).toBeGreaterThan(0);
      for (const row of result.candidates) {
        expect(describeDrawRuleFailure(row.main, row.supp), `seed ${seed}: ${row.main} / ${row.supp}`).toBeNull();
      }
      expect(result.traceLines.join("\n")).not.toContain("DRAW RULE BREACH");
    }
  });

  it("holds the shape with forced and excluded numbers in play", () => {
    const result = generateRwR45Candidates(seededRandom(31), {
      forcedNumbers: [7, 19],
      excludedNumbers: [1, 2, 3, 4, 5],
    });
    for (const row of result.candidates) {
      expect(describeDrawRuleFailure(row.main, row.supp)).toBeNull();
      for (const excluded of [1, 2, 3, 4, 5]) {
        expect([...row.main, ...row.supp]).not.toContain(excluded);
      }
    }
    expect(result.traceLines.join("\n")).not.toContain("DRAW RULE BREACH");
  });

  it("splits the 45 into main-only and supplementary-only roles, which the draw rule otherwise forbids", () => {
    // THE ONE DECLARED EXCEPTION, pinned here so it cannot drift unnoticed.
    //
    // Seven rows need 7 x 6 = 42 main placements, and RwR45 fills them without
    // replacement, which uses 42 of the 45 numbers. That leaves exactly 3 for all
    // 14 supplementary placements, so the supplementaries repeat across rows and
    // the two roles never meet: 42 numbers can never be a supplementary here, and
    // 3 can never be a main. Each row's supplementary pool is 3, not 39.
    //
    // Within a row the draw rule holds, which the tests above establish. Across the
    // seven it does not, and that is the price of covering all 45. The generator
    // says so per row rather than leaving it to be discovered.
    for (const seed of [1, 5, 9, 44]) {
      const result = generateRwR45Candidates(seededRandom(seed));
      const mains = result.candidates.flatMap((row) => row.main);
      const supps = result.candidates.flatMap((row) => row.supp);
      const mainRoles = new Set(mains);
      const suppRoles = new Set(supps);

      expect(mains, `seed ${seed}`).toHaveLength(42);
      expect(mainRoles.size, `seed ${seed}`).toBe(42);
      expect(supps, `seed ${seed}`).toHaveLength(14);
      expect(suppRoles.size, `seed ${seed}`).toBe(3);

      // the hard role boundary: no number is ever both
      expect([...suppRoles].filter((number) => mainRoles.has(number)), `seed ${seed}`).toEqual([]);
      // and between them they cover the whole field, which is the point of the mode
      expect(new Set([...mainRoles, ...suppRoles]).size, `seed ${seed}`).toBe(45);

      // the deviation is disclosed to the user, not left implicit
      const rowTraces = result.candidates.flatMap((row) => row.trace ?? []).join("\n");
      expect(rowTraces, `seed ${seed}`).toContain("leftover 3-number pool");
    }
  });
});

describe("Paste Weighted, which builds a played entry rather than a whole draw", () => {
  const paste = [
    "1,5,12,19,27,33", "2,5,14,19,28,35", "3,8,12,22,27,41",
    "1,9,16,23,30,38", "4,5,12,20,27,44", "7,11,18,25,31,42",
  ].join("\n");

  it("produces six numbers and claims no supplementaries", () => {
    for (const seed of [7, 21, 88]) {
      const result = generatePasteWeightedCandidates(paste, { candidateCount: 5, rng: seededRandom(seed) });
      expect(result.candidates.length, `seed ${seed}`).toBeGreaterThan(0);
      for (const row of result.candidates) {
        expect(describePlayedEntryFailure(row.main, row.supp ?? []), `seed ${seed}: ${row.main}`).toBeNull();
        expect(row.trace?.join("\n") ?? "").not.toContain("ENTRY RULE BREACH");
      }
    }
  });

  it("is measured against the entry shape, because the draw rule would reject every row", () => {
    const row = generatePasteWeightedCandidates(paste, { candidateCount: 1, rng: seededRandom(3) }).candidates[0];
    expect(followsPlayedEntryRule(row.main, row.supp ?? [])).toBe(true);
    // the same row against the 6 + 2 rule: not a breach, a different shape
    expect(followsWindfallDrawRule(row.main, row.supp ?? [])).toBe(false);
    expect(describeDrawRuleFailure(row.main, row.supp ?? [])).toContain("0 supplementary numbers");
  });

  it("knows what breaks an entry", () => {
    expect(describePlayedEntryFailure([1, 2, 3, 4, 5])).toContain("5 numbers");
    expect(describePlayedEntryFailure([1, 2, 3, 4, 5, 46])).toContain("not a whole number");
    expect(describePlayedEntryFailure([1, 1, 3, 4, 5, 6])).toContain("is repeated");
    expect(describePlayedEntryFailure([1, 2, 3, 4, 5, 6], [7, 8])).toContain("designates none");
    expect(describePlayedEntryFailure([1, 2, 3, 4, 5, 6])).toBeNull();
  });
});

describe("no code path builds a supplementary pool of its own", () => {
  it("has no separate supplementary pool anywhere in the generator", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const source = readFileSync(resolve(process.cwd(), "src/generateCandidates.ts"), "utf8");
    expect(source).not.toContain("suppDrawPool");
    // every supplementary pool in the generator is built from the mains' own base pool
    const sources = [...source.matchAll(/const suppPool = (\w+)\.filter/g)].map((match) => match[1]);
    expect(sources.length).toBeGreaterThanOrEqual(2);
    for (const built of sources) expect(built).toBe("suppBasePool");
  });
});
