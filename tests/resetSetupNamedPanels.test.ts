import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Reset setup replays the snapshot captured at mount, so a control is only restored if it is
 * in BOTH buildSnapshot and applySnapshot. Being in one is the failure mode that looks like
 * working code: the value is saved and never put back, or put back and never saved.
 *
 * These pin the four panels asked about, so none of them can quietly fall out of the reset
 * again when the snapshot functions are edited.
 */
const APP = readFileSync(resolve(process.cwd(), "src/App.tsx"), "utf8");

const section = (from: string, to: string): string => {
  const start = APP.indexOf(from);
  expect(start, `${from} not found`).toBeGreaterThan(-1);
  const end = APP.indexOf(to, start);
  return APP.slice(start, end === -1 ? APP.length : end);
};

const buildSnapshot = () => section(
  "function buildSnapshot(options:",
  "function applySnapshot(s: AppPresetSnapshot)",
);
const applySnapshot = () => section("function applySnapshot(s: AppPresetSnapshot)", "\n  function ");

const resetsWith = (key: string, setter: string) => {
  expect(buildSnapshot(), `${key} is not captured by buildSnapshot`).toContain(key);
  expect(applySnapshot(), `${key} is not restored by applySnapshot`).toContain(setter);
};

describe("Reset setup covers the panels it claims to", () => {
  it("restores Monthly bucket construction", () => {
    resetsWith("acceptanceNeedsEnabled", "setAcceptanceNeedsEnabled(");
    resetsWith("acceptanceNeedsCounts", "setAcceptanceNeedsCounts(");
    resetsWith("acceptanceNeedsHardExclude", "setAcceptanceNeedsHardExclude(");
    resetsWith("bucketCoveragePlannerEnabled", "setBucketCoveragePlannerEnabled(");
  });

  it("restores OGA Reference And Ranking, including its new switch", () => {
    // enableOGA lives inside the knobs object, which the snapshot carries whole.
    resetsWith("knobs", "setKnobs(");
    resetsWith("ogaRefMode", "setOgaRefMode(");
    resetsWith("ogaSpokeCount", "setOgaSpokeCount(");
    resetsWith("ogaBaselineMode", "setOGABaselineMode(");
    resetsWith("rankingWeights", "setRankingWeights(");
    resetsWith("enableOGAForecastBias", "setEnableOGAForecastBias(");
  });

  it("restores Match observed ±1/±2 profiles", () => {
    resetsWith("latestNeighbourProfileQuotasEnabled", "setLatestNeighbourProfileQuotasEnabled(");
    resetsWith("latestNeighbourCountScope", "setLatestNeighbourCountScope(");
  });

  it("restores Stage IDM Expected Draw Count", () => {
    resetsWith("stageExpectedDrawCount", "setStageExpectedDrawCount(");
  });
});

describe("the OGA scoring switch", () => {
  it("drives the knob that actually gates OGA in ranking", () => {
    // Not a display toggle: enableOGA is read where the OGA weight is applied, so turning it
    // off stops OGA reordering candidates rather than merely hiding controls.
    expect(APP).toContain("setKnobs((current) => ({ ...current, enableOGA: event.target.checked }))");
    expect(APP).toContain("oga: knobs.enableOGA && rankingWeights.oga > 0,");
  });

  it("is the control on the card, not the terse one in the engine-knob row", () => {
    // A bare "OGA" checkbox already existed among SDE1 and HC3. The card's control is the
    // one asked for, so it is identified by its own label rather than by the shared state
    // expression, which both of them use.
    const card = section('OGA Reference And Ranking', 'windfall-engine-ranking-field-grid');
    expect(card).toContain("Use OGA in candidate scoring");
    expect(card).toContain("checked={knobs.enableOGA}");
  });

  it("leaves the two controls unable to disagree, being views of one flag", () => {
    // Deliberate duplication, recorded so it is not mistaken for an accident: both read
    // knobs.enableOGA, so React keeps them in step. If one ever stops reading it, this fails.
    const reads = APP.split("checked={knobs.enableOGA}").length - 1;
    expect(reads).toBe(2);
    const writes = APP.split(/enableOGA: e(?:vent)?\.target\.checked/).length - 1;
    expect(writes).toBe(2);
  });

  it("ships off", () => {
    const defaults = section("const defaultKnobs", "};");
    expect(defaults).toContain("enableOGA: false,");
  });

  it("says what off means, without claiming a higher score is a better chance", () => {
    expect(APP).toContain("a higher score is not a better chance of winning");
  });
});

describe("the latest-neighbour pill", () => {
  it("names both switches, because profile matching is not the support switch", () => {
    // The pill reported support only, so it read "LD±1 on" with profile matching off and
    // looked wrong. Profile matching requires support, so off support still reads plainly.
    expect(APP).toContain('`${latestNeighbourRuleLabel} ${latestNeighbourSupportEnabled ? `on, profiles ${latestNeighbourProfileQuotasEnabled ? "on" : "off"}` : "off"}`');
  });
});
