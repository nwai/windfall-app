import { describe, expect, it } from "vitest";
import { buildSelectedTerminalRule, matchesSelectedTerminalRule, selectedTerminalRuleError } from "./selectedTerminalRule";
import { generateRwR45Candidates } from "./rwr45Candidates";
import { seededRandom } from "./settingsTransparency";
import { analyzeGenerationPreflight } from "./generationPreflight";
import { createEmptyMonthlyBucketSets } from "./monthlyDrawSummary";

const source = [2, 12, 7, 17, 21, 33, 34, 40];
const both = buildSelectedTerminalRule(source, true, true).rule!;
describe("selected terminal templates", () => {
  it("is default-off, empty selections are inert, and partial selections explain the issue", () => {
    expect(buildSelectedTerminalRule(source, false, false).rule).toBeUndefined();
    expect(buildSelectedTerminalRule([], true, true)).toEqual({ rule: undefined, error: undefined });
    expect(buildSelectedTerminalRule([1, 2, 3], true, false).error).toContain("currently 3");
    expect(buildSelectedTerminalRule(source, true, true, [40]).error).toContain("currently 7");
    expect(buildSelectedTerminalRule([...source, source[0], 46], true, true).rule).toEqual(both);
  });
  it("keeps shape and exact-run controls independent without forcing source numbers", () => {
    expect(both.shape).toBe("2+2+1+1+1+1"); expect(both.exactRuns).toEqual(["0-1-2-3-4"]);
    expect(matchesSelectedTerminalRule([10, 11, 22, 32, 3, 13, 24, 27], both)).toBe(true);
    expect(matchesSelectedTerminalRule([2, 12, 7, 17, 21, 33, 34, 45], both)).toBe(false);
    expect(matchesSelectedTerminalRule([2, 12, 7, 17, 21, 33, 34, 45], buildSelectedTerminalRule(source, true, false).rule)).toBe(true);
    expect(matchesSelectedTerminalRule([10, 11, 12, 13, 14, 22, 32, 42], buildSelectedTerminalRule(source, false, true).rule)).toBe(true);
    expect(matchesSelectedTerminalRule([10, 11, 12, 13, 14, 22, 32, 42], both)).toBe(false);
    expect(selectedTerminalRuleError({ ...both, shape: "5+3" })).toBeTruthy();
  });
  it("treats no runs as an explicit condition and rejects merged or additional runs", () => {
    const none = buildSelectedTerminalRule([2, 12, 22, 32, 7, 17, 27, 37], false, true).rule!;
    expect(none.exactRuns).toEqual([]);
    expect(matchesSelectedTerminalRule([1, 11, 21, 31, 5, 15, 25, 35], none)).toBe(true);
    expect(matchesSelectedTerminalRule(source, none)).toBe(false);
    const split = buildSelectedTerminalRule([9, 10, 11, 19, 4, 5, 14, 15], false, true).rule!;
    expect(split.exactRuns).toEqual(["4-5", "9-0-1"]);
    expect(matchesSelectedTerminalRule([9, 10, 11, 12, 4, 5, 14, 15], split)).toBe(false);
  });
  it("keeps RwR45 unchanged when the template is inactive", () => {
    expect(generateRwR45Candidates(seededRandom(42), { selectedTerminalRule: buildSelectedTerminalRule([], true, true).rule }))
      .toEqual(generateRwR45Candidates(seededRandom(42)));
  });
  it("constructs seven valid RwR45 rows with templates, ratios, hard numbers and monthly counts jointly", () => {
    const buckets = createEmptyMonthlyBucketSets();
    buckets.undrawn = new Set(Array.from({ length: 22 }, (_, i) => i + 1));
    buckets.times1 = new Set(Array.from({ length: 23 }, (_, i) => i + 23));
    for (let seed = 1; seed <= 20; seed++) {
      const result = generateRwR45Candidates(seededRandom(seed), {
        selectedTerminalRule: both, oddEvenRatios: ["3:5", "4:4"], forcedNumbers: [2], excludedNumbers: [40],
        monthlyAcceptanceNeeds: { buckets, constraints: { undrawn: 3, times1: 2, times2: 0, times3: 0, times4: 0, times5: 0, times6: 0, times7: 0, times8: 0 } },
      });
      expect(result.error).toBeUndefined(); expect(result.candidates).toHaveLength(7);
      expect(result.oddEvenQuotas).toEqual({ "3:5": 4, "4:4": 3 });
      for (const row of result.candidates) {
        const numbers = [...row.main, ...row.supp];
        expect(matchesSelectedTerminalRule(numbers, both)).toBe(true);
        expect(row.main).toContain(2); expect(numbers).not.toContain(40);
        expect(row.main).toHaveLength(6); expect(row.supp).toHaveLength(2); expect(new Set(numbers).size).toBe(8);
        expect(numbers.filter((n) => buckets.undrawn.has(n)).length).toBeGreaterThanOrEqual(3);
        expect(numbers.filter((n) => buckets.times1.has(n)).length).toBeGreaterThanOrEqual(2);
      }
      expect(result.candidates.filter((row) => [...row.main, ...row.supp].filter((n) => n % 2).length === 3)).toHaveLength(4);
      expect(result.traceLines.join(" ")).toContain("actual final coverage");
    }
  });
  it("constructs rare 5+3 and no-run templates without rejection sampling", () => {
    for (const numbers of [[1, 11, 21, 31, 41, 3, 13, 23], [2, 12, 22, 32, 7, 17, 27, 37]]) {
      const rule = buildSelectedTerminalRule(numbers, true, true).rule!;
      const result = generateRwR45Candidates(seededRandom(85), { selectedTerminalRule: rule });
      expect(result.candidates).toHaveLength(7);
      expect(result.candidates.every((row) => matchesSelectedTerminalRule([...row.main, ...row.supp], rule))).toBe(true);
    }
  });
  it("blocks incompatible templates at preflight and in RwR45 rather than relaxing them", () => {
    const rule = buildSelectedTerminalRule([1, 11, 21, 31, 41, 2, 12, 22], true, true).rule!;
    const result = generateRwR45Candidates(seededRandom(1), { selectedTerminalRule: rule, oddEvenRatios: ["0:8"] });
    expect(result.candidates).toEqual([]); expect(result.error).toContain("conflicts");
    for (const mode of ["rwr45", "standard"] as const) {
      const check = analyzeGenerationPreflight({ mode, requested: 7, forcedNumbers: [], excludedNumbers: [], ratios: ["0:8"], selectedTerminalRule: rule });
      expect(check.blockers[0].target).toBe("selectedTerminal");
      expect(analyzeGenerationPreflight({ mode, requested: 7, forcedNumbers: [], excludedNumbers: [], selectedTerminalError: "Need eight selected numbers" }).blockers[0].message).toBe("Need eight selected numbers");
    }
  });
});
