import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { analyzeGenerationPreflight } from "../src/lib/generationPreflight";

const RUNS = {
  enabled: true, mode: "allocation" as const, allocationBasis: "equal" as const,
  selectedRuns: ["4-5-6", "0-1-2", "1-2-3", "5-6-7", "9-0-1", "2-3-4"], runOptions: [],
};
const RATIOS = ["4:4", "3:5", "5:3", "6:2", "2:6", "7:1", "1:7", "8:0"];
const RATIO_OPTIONS = [
  { ratio: "4:4", count: 112 }, { ratio: "3:5", count: 94 }, { ratio: "5:3", count: 85 },
  { ratio: "6:2", count: 46 }, { ratio: "2:6", count: 35 }, { ratio: "7:1", count: 11 },
  { ratio: "1:7", count: 5 }, { ratio: "8:0", count: 2 },
];
const pf = (forced: number[], extra: Record<string, unknown> = {}) => analyzeGenerationPreflight({
  mode: "standard", requested: 4, forcedNumbers: forced, excludedNumbers: [],
  ratios: RATIOS, ratioOptions: RATIO_OPTIONS, runs: RUNS, ...extra,
} as Parameters<typeof analyzeGenerationPreflight>[0]);

describe("forced numbers against exact terminal runs", () => {
  it("blocks only because a forced ending extends a selected exact run", () => {
    // Nothing forced: the six selected runs are satisfiable on their own.
    expect(pf([]).blockers).toEqual([]);
    // Forcing a number ending in 1 lengthens 2-3-4 into 1-2-3-4, so that exact run is gone.
    const blocked = pf([11]).blockers;
    expect(blocked).toHaveLength(1);
    expect(blocked[0].target).toBe("terminalRuns");
    expect(blocked[0].message).toContain("forced ending 1 extends this exact run");
  });

  it("is caused by the run rules alone, not by the odd/even ratios", () => {
    // Dropping the ratio named in the stale warning changes nothing.
    const withoutEightZero = pf([11], { ratios: RATIOS.filter(r => r !== "8:0") });
    expect(withoutEightZero.blockers).toHaveLength(1);
    expect(withoutEightZero.blockers[0].target).toBe("terminalRuns");
    // Turning the run rules off clears it for every number on the field.
    for (let n = 1; n <= 45; n += 1) {
      expect(pf([n], { runs: undefined }).blockers, `number ${n}`).toEqual([]);
    }
  });

  it("leaves exactly the endings that extend no selected run", () => {
    const allowed: number[] = [];
    for (let n = 1; n <= 45; n += 1) if (pf([n]).blockers.length === 0) allowed.push(n);
    // These six runs span endings 0,1,2,3,4,5,6,7 and 9, so only an ending of 6 is safe.
    expect(allowed).toEqual([6, 16, 26, 36]);
  });
});

describe("stale quota warning beside a live blocker", () => {
  it("clears the warning once the pre-flight blocks, so one explanation remains", () => {
    const app = readFileSync(resolve(process.cwd(), "src/App.tsx"), "utf8");
    // Generate is disabled while blockers exist, so handleGenerate can never run to replace the
    // warning it set on an earlier press. Without this the user reads a red error about a cause
    // that is no longer current.
    expect(app).toContain("const hasPreflightBlockers = generationPreflight.blockers.length > 0;");
    expect(app).toMatch(/if \(hasPreflightBlockers\) setQuotaWarning\(undefined\);/);
    expect(app).toMatch(/\}, \[hasPreflightBlockers\]\);/);
  });

  it("still disables Generate from the blockers themselves", () => {
    const panel = readFileSync(resolve(process.cwd(), "src/components/candidates/GeneratedCandidatesPanel.tsx"), "utf8");
    expect(panel).toContain("disabled={isGenerating || !!generationPreflight?.blockers.length}");
  });
});
