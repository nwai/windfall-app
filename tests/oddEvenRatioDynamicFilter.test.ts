import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const readProjectFile = (path: string): string => readFileSync(resolve(process.cwd(), path), "utf8");

describe("dynamic odd/even ratio filter wiring", () => {
  it("shows source evidence separately from the rebalanced active share and quota", () => {
    const appSource = readProjectFile("src/App.tsx");

    expect(appSource).toContain("buildOddEvenRatioActiveShares");
    expect(appSource).toContain("Source: {count} draw");
    expect(appSource).toContain("Active: {activeShare.toFixed(1)}% · quota target {target}/{oddEvenQuotaRequested}");
    expect(appSource).toContain("const oddEvenQuotaRequested = rwr45Enabled ? RWR45_CANDIDATE_COUNT : numCandidates;");
    expect(appSource).toContain("Selected ratios are rebalanced to 100% from their relative WFMQYH draw counts.");
  });

  it("records source, active share, and exact requested quota in Trace", () => {
    const appSource = readProjectFile("src/App.tsx");

    expect(appSource).toContain("ratioSharesForTrace");
    expect(appSource).toContain("ratioQuotasForTrace");
    expect(appSource).toContain("% active, target ${target}/${options.requested}");
  });

  it("documents proportional redistribution and downstream shortfalls", () => {
    const manual = readProjectFile("public/user-manual.html");

    expect(manual).toContain("The <strong>Active</strong> share is recalculated across only the ratios still selected");
    expect(manual).toContain("largest-remainder rounding");
    expect(/later filters can still cause a shortfall/i.test(manual)).toBe(true);
    expect(manual).toContain("7 rows in RwR45/PNUaRW45");
  });

  it("passes active ratios into RwR45 and reports target vs final output without enabling terminal quotas", () => {
    const appSource = readProjectFile("src/App.tsx");
    const start = appSource.indexOf("const rwrOptions =");
    expect(start).toBeGreaterThan(-1);
    const rwrBranch = appSource.slice(start, appSource.indexOf("const entropyThresholdEff = entropyEnabled", start));
    expect(rwrBranch.includes("generateRwR45Candidates(Math.random, rwrOptions)")).toBe(true);
    expect(rwrBranch.includes('attachGenerationExecution(generationSetup, "rwr45", rwrOptions, null)')).toBe(true);
    expect(rwrBranch.includes("oddEvenRatios: useTrickyRule ? [] : selectedRatios")).toBe(true);
    expect(rwrBranch.includes("oddEvenRatioOptions: ratioOptions")).toBe(true);
    expect(rwrBranch.includes("result.oddEvenQuotas")).toBe(true);
    expect(rwrBranch.includes("quota shortfall after readiness/session post-filters")).toBe(true);
    expect(rwrBranch.includes("no active odd/even ratios: original random-coverage construction used")).toBe(true);
    expect(appSource.includes("bypasses odd/even quotas")).toBe(false);
    expect(appSource.includes("terminal quotas bypassed")).toBe(true);
  });
});
