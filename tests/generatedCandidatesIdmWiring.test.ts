import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { jsxOpeningTagText } from "./helpers/jsxSource";

describe("Generated Candidates IDM wiring", () => {
  it("keeps Generated Candidates connected to the Monthly Draws Summary ideal state", () => {
    const appSource = readFileSync(resolve(process.cwd(), "src/App.tsx"), "utf8");
    const monthlySummaryCall = jsxOpeningTagText(appSource, "MonthlyDrawsSummaryPanel");
    const generatedCandidatesCall = jsxOpeningTagText(appSource, "GeneratedCandidatesPanel");

    expect(appSource).toContain("monthlyIdealDrawState");
    expect(appSource).toContain("setMonthlyIdealDrawState");
    expect(appSource).toContain("handleMonthlyIdealDrawStateChange");
    expect(monthlySummaryCall).toContain("onIdealDrawStateChange={handleMonthlyIdealDrawStateChange}");
    expect(generatedCandidatesCall).toContain("monthlyIdealDrawState={monthlyIdealDrawState}");
    expect(appSource).toContain("stageIdealDrawState");
    expect(appSource).toContain("setStageIdealDrawState");
    expect(appSource).toContain("handleStageIdealDrawStateChange");
    expect(monthlySummaryCall).toContain("onStageIdealDrawStateChange={handleStageIdealDrawStateChange}");
    expect(generatedCandidatesCall).toContain("stageIdealDrawState={stageIdealDrawState}");
    expect(appSource).toContain("appliedBucketMixTarget");
    expect(appSource).toContain("handleAppliedBucketMixTargetChange");
    expect(monthlySummaryCall).toContain("onAppliedBucketMixTargetChange={handleAppliedBucketMixTargetChange}");
    expect(generatedCandidatesCall).toContain("idmTargetComposition={activeReadinessIdmTarget?.composition ?? null}");
    expect(generatedCandidatesCall).toContain("idmTargetSourceLabel={activeReadinessIdmTarget?.sourceLabel}");
  });
});
