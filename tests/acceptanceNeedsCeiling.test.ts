import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { MONTHLY_SELECTION_CEILING } from "../src/lib/monthlyDrawSummary";

const read = (relative: string) => readFileSync(resolve(process.cwd(), relative), "utf8");

describe("Acceptance Needs selection ceiling", () => {
  const panel = read("src/components/MonthlyDrawsSummaryPanel.tsx");

  it("is one draw's worth of numbers", () => {
    expect(MONTHLY_SELECTION_CEILING).toBe(8);
  });

  it("blocks a click that would exceed the ceiling, but never blocks a removal", () => {
    expect(panel).toContain("const isRemoval = selectedByBucket[bucketKey].includes(n);");
    expect(panel).toContain("if (!isRemoval && selectionAtCeiling) {");
    expect(panel).toContain("setSelectionCeilingNotice(");
  });

  it("counts the ceiling across every bucket, not per bucket", () => {
    expect(panel).toContain("const selectedTotal = allSelected.length;");
    expect(panel).toContain("const selectionAtCeiling = selectedTotal >= MONTHLY_SELECTION_CEILING;");
  });

  it("shows the running total and clears the notice once back under the ceiling", () => {
    expect(panel).toContain('data-testid="acceptance-needs-total"');
    expect(panel).toContain("Selected {selectedTotal}/{MONTHLY_SELECTION_CEILING} numbers");
    expect(panel).toContain("if (!selectionAtCeiling && selectionCeilingNotice) setSelectionCeilingNotice(\"\");");
  });
});

describe("prize model takes a six-number entry only", () => {
  const lib = read("src/lib/prizeDivisions.ts");

  it("has no parameter for player supplementary numbers", () => {
    expect(lib).not.toContain("playerSupp");
    expect(lib).toContain("export const WEEKDAY_WINDFALL_ENTRY_SIZE = 6;");
    expect(lib).toContain("Array.from(new Set(entry)).slice(0, WEEKDAY_WINDFALL_ENTRY_SIZE)");
  });

  it("leaves no call site passing a fourth argument or a player supp list", () => {
    for (const file of [
      "src/App.tsx",
      "src/components/PredictionJournalPanel.tsx",
      "src/components/candidates/GeneratedCandidatesPanel.tsx",
      "src/lib/predictionCapture.ts",
      "src/lib/settingsSensitivityReplay.ts",
      "src/lib/generatedCandidates.ts",
      "src/lib/evidencePortfolio.ts",
    ]) {
      const source = read(file);
      expect(source, file).not.toMatch(/computeWeekdayWindfallPrize(Division|Score)\([^)]*,\s*\[\]\s*,/);
      expect(source, file).not.toMatch(/computeWeekdayWindfallPrizeDivision\(\s*\w+\.main,\s*\w+\.supp/);
    }
  });
});

describe("odd/even scope comparison is visible in the generation setup", () => {
  const app = read("src/App.tsx");

  it("shows the mains-only distribution beside the eight-number quota source", () => {
    expect(app).toContain('data-testid="odd-even-mains-comparison"');
    expect(app).toContain("The same {realFilteredHistory.length} draws measured over the six drawn mains");
    expect(app).toContain('computeOddEvenRatioOptions(realFilteredHistory, "mains")');
  });

  it("names the unit the quotas use rather than leaving it implied", () => {
    expect(app).toContain("measured over all eight drawn numbers (mains + supps)");
    expect(app).toContain("becomes a 3:3, 4:2 or 2:4 line once its two supplementary slots are set aside");
  });
});
