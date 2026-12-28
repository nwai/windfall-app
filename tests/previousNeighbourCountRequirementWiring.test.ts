import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const app = readFileSync(resolve(process.cwd(), "src/App.tsx"), "utf8");
const body = (declaration: string): string => {
  const at = app.indexOf(declaration);
  expect(at, `${declaration} not found`).toBeGreaterThan(-1);
  return app.slice(at, app.indexOf("\n  }, [", at));
};

describe("the builder's count-requirement switch", () => {
  it("takes the builder out of the forced pool while it is on", () => {
    // The whole point of the switch: the ticked targets become a quantity, so they must
    // not also be forced. Leaving them forced would ask for both at once and keep the
    // eight-slot ceiling that the switch exists to escape.
    expect(body("const generationForcedNumbers = useMemo"))
      .toContain("...(previousNeighbourCountRequirementActive ? [] : previousNeighbourConstraintNumbers),");
  });

  it("leaves every other forced source untouched", () => {
    const forced = body("const generationForcedNumbers = useMemo");
    for (const source of [
      "...trendSelectedNumbers,", "...hotColdForcedNumbers,", "...droughtBreakSelectedNumbers,",
      "...pasteWeightedForcedNumbers,", "...signalConfluenceForcedNumbers,",
    ]) {
      expect(forced, source).toContain(source);
    }
  });

  it("is only active when something is actually ticked", () => {
    expect(app).toContain("previousNeighbourCountRequirementEnabled\n    && previousNeighbourConstraintNumbers.length > 0;");
  });

  it("drives the existing exact-count constraint rather than a parallel one", () => {
    const at = app.indexOf("const latestNeighbourExactCounts =");
    const declaration = app.slice(at, app.indexOf(";", app.indexOf("latestNeighbourCountSettings : undefined", at)));
    expect(declaration).toContain("previousNeighbourCountRequirementActive");
    expect(declaration).toContain("{ enabled: true, ...previousNeighbourCountRequirement }");
    // and the manual control still works when the switch is off
    expect(declaration).toContain("latestNeighbourCountSettings.enabled ? latestNeighbourCountSettings : undefined");
  });

  it("does nothing at all unless latest neighbour support is on, and says so", () => {
    expect(app).toContain("const latestNeighbourExactCounts = !latestNeighbourSupportEnabled");
    expect(app).toContain("Latest-draw neighbour support is switched off, so this count is not reaching the generator.");
  });

  it("is cleared by Reset setup, like every other generation control", () => {
    expect(app).toContain("setPreviousNeighbourCountRequirementEnabled(s.previousNeighbourCountRequirementEnabled === true);");
  });

  it("is carried in both snapshots, so an export round-trips it", () => {
    // the shorthand property on its own line, which is the snapshot form; the useState
    // destructure mentions the same name and is not one of them
    expect([...app.matchAll(/^\s+previousNeighbourCountRequirementEnabled,$/gm)]).toHaveLength(2);
  });

  it("shows the shared budget where the ticking happens", () => {
    expect(app).toContain('data-testid="previous-neighbour-forced-budget"');
    expect(app).toContain("of 8 forced");
    expect(app).toContain("Other panels hold slots too");
    expect(app).toContain("a ninth disables Generate in Generated Candidates");
  });
});
