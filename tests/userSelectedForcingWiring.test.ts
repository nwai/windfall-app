import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * "Force selected" is only worth having if the selected numbers actually reach generation
 * and actually count against the shared eight-slot budget. Both are App wiring rather than
 * component behaviour, so they are asserted against App.tsx itself: a panel test cannot see
 * whether the numbers were ever handed to the generator.
 *
 * The lesson this follows: when the count-requirement switch was added, removing its one
 * real effect passed every test, because nothing covered the central behaviour.
 */
const APP = readFileSync(resolve(process.cwd(), "src/App.tsx"), "utf8");

const forcedPoolBody = (): string => {
  const start = APP.indexOf("const generationForcedNumbers = useMemo(");
  expect(start, "generationForcedNumbers not found").toBeGreaterThan(-1);
  const end = APP.indexOf("const sortedGenerationForcedNumbers", start);
  return APP.slice(start, end);
};

describe("Force selected reaches generation", () => {
  it("adds the user's selected numbers to the forced pool, gated by the switch", () => {
    expect(forcedPoolBody())
      .toContain("...(forceUserSelectedNumbers ? normalizedUserSelectedNumbersForGeneration : [])");
  });

  it("gates them on the switch rather than forcing every selection always", () => {
    // Without the gate every user selection would silently become a forced inclusion, which
    // is the behaviour the panel had before the checkbox existed and must not come back.
    const body = forcedPoolBody();
    expect(body).not.toMatch(/\.\.\.normalizedUserSelectedNumbersForGeneration,/);
  });

  it("recomputes when the switch or the selection changes", () => {
    const body = forcedPoolBody();
    expect(body).toContain("forceUserSelectedNumbers,");
    expect(body).toContain("normalizedUserSelectedNumbersForGeneration,");
  });

  it("is named among the forced-inclusion holders, so its slots are attributable", () => {
    expect(APP).toContain('{ label: "User Selected Numbers", numbers: forceUserSelectedNumbers ? normalizedUserSelectedNumbersForGeneration : []');
  });

  it("hands the panel the pooled total, not just its own numbers", () => {
    // The readout must count every panel's forced numbers: the cap is shared, and a panel
    // that counted only its own would tell the user there was room when there was none.
    expect(APP).toContain("pooledForcedNumbers={generationForcedNumbers}");
  });

  it("names the other holders to the panel, excluding itself", () => {
    expect(APP).toContain('source.label !== "User Selected Numbers" && source.numbers.length > 0');
  });
});

describe("Force selected is a setting, not a result", () => {
  it("is cleared by Reset setup through applySnapshot", () => {
    const start = APP.indexOf("  function applySnapshot(s: AppPresetSnapshot)");
    const body = APP.slice(start, start + 20000);
    expect(body).toContain("setForceUserSelectedNumbers(s.forceUserSelectedNumbers === true);");
  });

  it("is carried in both snapshot builders, not just one", () => {
    // The count-requirement switch needed both; one of them is the autosave.
    expect(APP.split("forceUserSelectedNumbers,").length - 1).toBeGreaterThanOrEqual(3);
  });
});

describe("Clearing it from the forced-inclusion review", () => {
  it("turns the forcing off and keeps the numbers", () => {
    // Unlike every other source, clearing this one must not delete the selection: those
    // numbers also feed highlights, weighted targets, boosts and simulation.
    expect(APP).toContain('clear: () => setForceUserSelectedNumbers(false)');
  });

  it("says so, rather than taking the generic wording about clearing selections", () => {
    expect(APP).toContain("Turn off Force selected. The selected numbers themselves are kept");
  });
});
