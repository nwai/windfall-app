import { describe, expect, it } from "vitest";
import { analyzeGenerationPreflight, generationPreflightTrace, removedForcedInclusions, type GenerationPreflightOptions } from "./generationPreflight";
import { createEmptyMonthlyBucketSets } from "./monthlyDrawSummary";
import { terminalRunEvidence } from "./terminalDigitRuns";

const options = (extra: Partial<GenerationPreflightOptions> = {}): GenerationPreflightOptions => ({
  mode: "standard", requested: 4, forcedNumbers: [], excludedNumbers: [], ...extra,
});
const check = (extra: Partial<GenerationPreflightOptions> = {}) => analyzeGenerationPreflight(options(extra));
const zeroMonthlyFrequencyConstraints = () => ({ undrawn: 0, times1: 0, times2: 0, times3: 0, times4: 0, times5: 0, times6: 0, times7: 0, times8: 0 });
describe("generation preflight necessary-condition checks", () => {
  it("blocks forced/excluded conflicts, overflow and insufficient eligible selections", () => {
    expect(check({ forcedNumbers: [7], excludedNumbers: [7] }).blockers[0].message).toContain("7");
    expect(check({ forcedNumbers: [1,2,3,4,5,6,7,8,9] }).blockers[0].message).toContain("9 forced");
    expect(check({ excludedNumbers: Array.from({ length: 38 }, (_, i) => i + 1) }).eligibleCount).toBe(7);
    expect(check({ excludeUnselected: true, userSelectedNumbers: [1,2,3,4,5,6,7] }).blockers).not.toEqual([]);
  });
  it("detects drought inclusions exceeding exact terminal counts but permits at-least rules", () => {
    const endingDigits = Array.from({ length: 10 }, () => ({}));
    endingDigits[7] = { countMode: "exactly", targetCount: 1 };
    expect(check({ forcedNumbers: [7,17], endingDigits }).blockers[0].message).toContain("2 forced numbers");
    endingDigits[7] = { countMode: "atLeast", targetCount: 1 };
    expect(check({ forcedNumbers: [7,17], endingDigits }).blockers).toEqual([]);
  });
  it("uses the engine structural check for shapes, ratios and forced run boundaries", () => {
    expect(check({ forcedNumbers: [7,17], shapes: { enabled: true, selectedShapes: ["1+1+1+1+1+1+1+1"], shapeOptions: [{ shape: "1+1+1+1+1+1+1+1", count: 1, percent: 100 }] } }).blockers).not.toEqual([]);
    expect(check({ forcedNumbers: [7], ratios: ["0:8"], ratioOptions: [{ ratio: "0:8", count: 1 }] }).blockers[0].target).toBe("ratios");
    const runs = { enabled: true, mode: "requireAll" as const, selectedRuns: ["2-3-4"], runOptions: terminalRunEvidence([]).options };
    expect(check({ forcedNumbers: [25], runs }).blockers[0].message).toContain("forced adjacent endings");
    expect(check({ forcedNumbers: [22], runs }).blockers).toEqual([]);
  });
  it("detects bucket shortages and forced picks leaving insufficient monthly slots", () => {
    const buckets = createEmptyMonthlyBucketSets();
    buckets.undrawn = new Set(Array.from({ length: 37 }, (_, i) => i + 1));
    buckets.times1 = new Set([38,39,40,41,42,43,44,45]);
    const counts = { ...zeroMonthlyFrequencyConstraints(), undrawn: 6, times1: 2 };
    expect(check({ forcedNumbers: [38,39,40], monthly: { buckets, counts } }).blockers).not.toEqual([]);
    expect(check({ forcedNumbers: [38,39], monthly: { buckets, counts } }).blockers).toEqual([]);
    expect(check({ monthly: { buckets, counts: { ...counts, times1: 3 } } }).blockers[0].message).toContain("total 9");
  });
  it("accounts for overlap rather than adding strict/empirical quotas blindly", () => {
    const requirements = [
      { label: "Strict", numbers: [1,2,3,4,5], min: 5, target: "droughtGovernor" as const },
      { label: "Empirical", numbers: [5,6,7,8,9], min: 5, target: "droughtGovernor" as const },
    ];
    expect(check({ requirements }).blockers[0].message).toContain("more distinct numbers");
    requirements[1].numbers = [4,5,6,7,8];
    expect(check({ requirements }).blockers).toEqual([]);
  });
  it("catches repeat-pool vs monthly contradictions before sampling", () => {
    const buckets = createEmptyMonthlyBucketSets(); buckets.undrawn = new Set([1,2,3,4]);
    const result = check({ monthly: { counts: { ...zeroMonthlyFrequencyConstraints(), undrawn: 2 }, buckets },
      requirements: [{ label: "Newest-draw pool", numbers: [10,11,12,13,14,15,16,17], min: 8, target: "overlap" }] });
    expect(result.blockers.some((issue) => issue.message.includes("more distinct numbers"))).toBe(true);
  });
  it("does not enforce bypassed terminal/overlap rules in RwR45 but retains actual hard checks", () => {
    const result = check({ mode: "rwr45", forcedNumbers: [7,17], shapes: { enabled: true, selectedShapes: [], shapeOptions: [] },
      endingDigits: Array.from({ length: 10 }, () => ({ countMode: "exactly", targetCount: 0 })),
      requirements: [{ label: "Overlap", numbers: [], min: 8, target: "overlap" }], bypassedRules: ["Terminal shape quotas"] });
    expect(result.blockers).toEqual([]); expect(result.notices.join(" ")).toContain("Configured but bypassed");
    expect(check({ mode: "rwr45", forcedNumbers: [7], excludedNumbers: [7] }).blockers).not.toEqual([]);
  });
  it("records source-specific removals and never claims complete feasibility", () => {
    expect(removedForcedInclusions([{ label: "Drought", numbers: [7,17] }, { label: "Trends", numbers: [7] }], [{ label: "HC3", numbers: [7] }]))
      .toEqual([{ number: 7, inclusionSources: ["Drought", "Trends"], exclusionSources: ["HC3"] }]);
    expect(generationPreflightTrace(check())[0]).toContain("not a complete feasibility proof");
    expect(generationPreflightTrace(check({ forcedNumbers: [7], excludedNumbers: [7] }))[0]).toContain("BLOCKED");
  });
  it("checks RwR45 selected parity jointly with hard numbers and monthly buckets", () => {
    expect(check({ mode: "rwr45", forcedNumbers: [7], ratios: ["0:8"] }).blockers[0].target).toBe("ratios");
    const buckets = createEmptyMonthlyBucketSets(); buckets.undrawn = new Set([1, 3, 5, 7, 9]);
    expect(check({ mode: "rwr45", ratios: ["2:6"], monthly: { buckets, counts: { ...zeroMonthlyFrequencyConstraints(), undrawn: 3 } } }).blockers[0].target).toBe("ratios");
    expect(check({ mode: "rwr45", forcedNumbers: [7], ratios: [] }).blockers).toEqual([]);
    expect(check({ mode: "rwr45", ratios: ["8:0"] }).blockers).toEqual([]);
    const result = check({ mode: "rwr45", requested: 1, forcedNumbers: [7], ratios: ["0:8", "4:4"], ratioOptions: [{ ratio: "0:8", count: 1 }, { ratio: "4:4", count: 100 }] });
    expect(result.blockers).toEqual([]); // The impossible ratio has a truthful zero-row allocation out of seven.
    expect(result.notices.join(" ")).toContain("selected odd/even quotas");
  });
});

/**
 * A set requirement that cannot be met used to report only the size of the shortfall:
 * "needs at least 4; at most 2 can fit after exclusions and forced inclusions". That
 * left the reader to work out which numbers counted and what was holding the rest back,
 * and the two causes need opposite fixes. These check that whichever cause is binding is
 * the one named, with the numbers behind it.
 */
describe("why a set requirement cannot be met", () => {
  const ALL = Array.from({ length: 45 }, (_unused, index) => index + 1);
  const POOL = [19, 35, 1, 2, 4, 5, 6, 7, 8, 10, 11, 12, 13, 15];
  const requirement = (min: number, numbers: readonly number[] = POOL) =>
    [{ label: "Newest-draw pool", numbers: [...numbers], min, target: "overlap" as const }];
  const message = (extra: Partial<GenerationPreflightOptions>) =>
    check(extra).blockers.map((blocker) => blocker.message).find((text) => text.startsWith("Newest-draw pool:"));

  it("names the eligible numbers when exclusions, not slots, are what bind", () => {
    // Eight selected, all eight forced, everything else excluded: the reported case. Only
    // two of the rule's numbers survive, so freeing slots could not help and the message
    // must not blame the slots.
    const selected = [3, 9, 14, 19, 22, 35, 40, 44];
    const text = message({
      forcedNumbers: selected, excludedNumbers: ALL.filter((n) => !selected.includes(n)),
      userSelectedNumbers: selected, excludeUnselected: true, requirements: requirement(4),
    });
    expect(text).toBe(
      "Newest-draw pool: needs at least 4, and at most 2 can fit. "
      + "Only 2 of its numbers are still eligible after exclusions (19, 35).",
    );
  });

  it("blames the slots when enough of the rule's numbers are eligible", () => {
    const text = message({ forcedNumbers: [3, 9, 14, 22, 40, 44, 19, 35], requirements: requirement(4) });
    expect(text).toBe(
      "Newest-draw pool: needs at least 4, and at most 2 can fit. "
      + "Forced inclusions fill all 8 slots, and only 2 of them are among its 14 eligible numbers (19, 35), "
      + "so no more can be added.",
    );
  });

  it("counts the free slots when some remain", () => {
    const text = message({ forcedNumbers: [3, 9, 14, 22, 40, 19], requirements: requirement(4) });
    expect(text).toBe(
      "Newest-draw pool: needs at least 4, and at most 3 can fit. "
      + "1 of the forced numbers is among its 14 eligible numbers (19), and only 2 slots are free.",
    );
  });

  it("says plainly when no forced number belongs to the rule at all", () => {
    const text = message({ forcedNumbers: [3, 9, 14, 22, 40, 44, 30, 31], requirements: requirement(4) });
    expect(text).toContain("at most 0 can fit");
    expect(text).toContain("none of them is one of its numbers");
    expect(text).not.toContain("()");
  });

  it("lists every eligible number in that branch, which is never a long list", () => {
    // Reachable only when fewer are eligible than the minimum, and a minimum cannot exceed
    // the eight a candidate holds, so this list is at most seven numbers long. Checked here
    // so that bound is not quietly broken by a later change.
    const text = message({ excludedNumbers: ALL.filter((n) => ![1, 2, 4, 5, 6, 7, 8].includes(n)), requirements: requirement(8) });
    expect(text).toContain("Only 7 of its numbers are still eligible after exclusions (1, 2, 4, 5, 6, 7, 8).");
    const listed = /\(([^)]*)\)/.exec(text ?? "")?.[1].split(", ") ?? [];
    expect(listed.length).toBeLessThan(8);
  });

  it("keeps the minimum and the possible count, which the old wording also gave", () => {
    const text = message({ forcedNumbers: [3, 9, 14, 22, 40, 44, 19, 35], requirements: requirement(4) });
    expect(text).toContain("needs at least 4");
    expect(text).toContain("at most 2 can fit");
  });

  it("no longer ends on the vague clause it used to", () => {
    const text = message({ forcedNumbers: [3, 9, 14, 22, 40, 44, 19, 35], requirements: requirement(4) });
    expect(text).not.toContain("can fit after exclusions and forced inclusions.");
  });

  it("says nothing when the requirement can be met", () => {
    expect(message({ forcedNumbers: [19, 35], requirements: requirement(4) })).toBeUndefined();
  });

  it("uses the singular where there is one of a thing", () => {
    const text = message({ forcedNumbers: [19, 3, 9, 14, 22, 40, 44], requirements: requirement(4) });
    expect(text).toContain("1 of the forced numbers is among");
    expect(text).toContain("only 1 slot is free");
  });

  it("still reports the candidate size as eight in the capacity blockers", () => {
    // These now read the draw rule rather than a literal 8; the wording must not change.
    expect(check({ forcedNumbers: [1, 2, 3, 4, 5, 6, 7, 8, 9] }).blockers[0].message)
      .toContain("cannot fit in an 8-number candidate");
    expect(check({ excludedNumbers: Array.from({ length: 40 }, (_u, i) => i + 1) }).blockers[0].message)
      .toContain("each candidate needs 8 unique numbers");
    expect(check({ excludeUnselected: true, userSelectedNumbers: [1, 2, 3] }).blockers[0].message)
      .toContain("fewer than 8 eligible selected numbers");
  });
});
