import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Reset setup replays the snapshot captured at mount, so a control is restored to its
 * SHIPPED DEFAULT, not to off. Checking that a control is covered by the reset says nothing
 * about what it is reset to: "Match observed +/-1//+/-2 profiles" was covered all along and
 * still came back ticked, because it shipped as true.
 *
 * These pin the shipped defaults of the switches that are meant to start off, so a control
 * cannot be reported as resetting while resetting to on.
 */
const APP = readFileSync(resolve(process.cwd(), "src/App.tsx"), "utf8");
const PANEL = readFileSync(
  resolve(process.cwd(), "src/components/candidates/NeighbourProfileDistributionPanel.tsx"),
  "utf8",
);

const shippedDefault = (declaration: RegExp): string => {
  const match = declaration.exec(APP);
  expect(match, `declaration not found: ${declaration}`).toBeTruthy();
  return match![1];
};

describe("switches that are meant to ship off", () => {
  it("starts Match observed ±1/±2 profiles unticked", () => {
    expect(shippedDefault(
      /const \[latestNeighbourProfileQuotasEnabled, setLatestNeighbourProfileQuotasEnabled\] = useState\((\w+)\)/,
    )).toBe("false");
  });

  it("starts Counted over at None", () => {
    expect(shippedDefault(
      /const \[latestNeighbourCountScope, setLatestNeighbourCountScope\] = useState<[^>]+>\("(\w+)"\)/,
    )).toBe("none");
  });

  it("starts Stage IDM off", () => {
    expect(APP).toContain("useState<StageExpectedDrawCount>(STAGE_EXPECTED_DRAW_COUNT_DEFAULT)");
  });

  it("starts OGA out of candidate scoring", () => {
    const defaults = APP.slice(APP.indexOf("const defaultKnobs"), APP.indexOf("const defaultKnobs") + 600);
    expect(defaults).toContain("enableOGA: false,");
  });
});

describe("Counted over at None keeps profile matching inert", () => {
  it("takes more than the switch: a scope has to be chosen", () => {
    // Without this the switch alone would quietly count the six played numbers, which is a
    // setting the user never picked.
    expect(APP).toContain("const latestNeighbourProfileQuotasActive = latestNeighbourProfileQuotasEnabled\n    && latestNeighbourProfileScope !== null;");
  });

  it("builds no plan while no scope is chosen", () => {
    expect(APP).toContain("if (!latestNeighbourProfileScope) return null;");
  });

  it("tells generation the quotas are off, at both call sites", () => {
    expect(APP.split("profileQuotas: { enabled: latestNeighbourProfileQuotasActive },").length - 1).toBe(2);
    expect(APP).not.toContain("profileQuotas: { enabled: latestNeighbourProfileQuotasEnabled },");
  });

  it("restores as None unless a real scope was saved", () => {
    expect(APP).toContain('setLatestNeighbourCountScope(s.latestNeighbourCountScope === "all8" ? "all8" : s.latestNeighbourCountScope === "mains" ? "mains" : "none");');
  });

  it("says so on screen rather than leaving a ticked box doing nothing", () => {
    expect(PANEL).toContain("Counted over is None, so nothing is matched");
    expect(PANEL).toContain('props.countScope === "none"');
  });

  it("offers None first in the selector", () => {
    const options = PANEL.slice(PANEL.indexOf('<option value="none">'), PANEL.indexOf('<option value="all8">'));
    expect(options).toContain(">None<");
    expect(options).toContain("The six played numbers");
  });

  it("leaves the quota library's own scope type with only its two real scopes", () => {
    // "none" is the absence of a scope, not a scope. It lives at the App boundary so the
    // library never has to answer what "count over nothing" would mean.
    const lib = readFileSync(resolve(process.cwd(), "src/lib/latestNeighbourProfileQuotas.ts"), "utf8");
    expect(lib).toContain('export type NeighbourProfileCountScope = "mains" | "all8";');
  });
});
