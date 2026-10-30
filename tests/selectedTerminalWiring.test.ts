import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("selected terminal rule wiring", () => {
  it("passes a frozen rule through the worker, fallback and batch entry points", () => {
    const app = readFileSync("src/App.tsx", "utf8");
    expect(app.includes("selectedTerminalRule: selectedTerminalTemplate.rule")).toBe(true);
    expect(app.includes("{ ...terminalRunRuleOptions, finalRequested: target },\n      undefined,\n      selectedTerminalTemplate.rule")).toBe(true);
    for (const path of ["src/workers/generateWorker.ts", "src/hooks/useGenerateWorker.ts"]) {
      expect(readFileSync(path, "utf8").includes("args.selectedTerminalRule")).toBe(true);
    }
  });
  it("captures requested controls and the actual template in setup and candidate export records", () => {
    const app = readFileSync("src/App.tsx", "utf8");
    expect(app.includes("selectedTerminalControls: { useShape: useSelectedTerminalShape, useRuns: useSelectedTerminalRuns }")).toBe(true);
    expect(app.includes("setUseSelectedTerminalShape(!!s.selectedTerminalControls?.useShape)")).toBe(true);
    const panel = readFileSync("src/components/candidates/GeneratedCandidatesPanel.tsx", "utf8");
    expect(panel.includes('tag("Selected terminal template", selectedTerminalRuleSummary(es.selectedTerminalRule))')).toBe(true);
    expect(readFileSync("public/user-manual.html", "utf8").includes("Use shape / Use runs (STC-1)")).toBe(true);
  });
});
