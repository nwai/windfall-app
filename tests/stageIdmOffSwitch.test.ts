import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  STAGE_EXPECTED_DRAW_COUNT_DEFAULT,
  normalizeStageExpectedDrawCount,
} from "../src/components/MonthlyDrawsSummaryPanel";

/**
 * Stage IDM's Expected Draw Count gained a "None" option, which is now the shipped default
 * and means Stage IDM contributes nothing: the panel publishes no state, so nothing
 * downstream receives target bucket counts from it.
 *
 * The behaviour that matters is what reaches generation, and that is wiring rather than
 * rendering, so it is asserted against the sources. The lesson being followed: when the
 * count-requirement switch was added, removing its one real effect passed every test.
 */
const PANEL = readFileSync(resolve(process.cwd(), "src/components/MonthlyDrawsSummaryPanel.tsx"), "utf8");
const APP = readFileSync(resolve(process.cwd(), "src/App.tsx"), "utf8");

describe("the Expected Draw Count value", () => {
  it("ships as None, so Stage IDM starts off", () => {
    expect(STAGE_EXPECTED_DRAW_COUNT_DEFAULT).toBe("none");
  });

  it("keeps Auto and a pinned month length as the other two choices", () => {
    expect(normalizeStageExpectedDrawCount("auto")).toBe("auto");
    expect(normalizeStageExpectedDrawCount(21)).toBe(21);
  });

  it("falls back to None for anything it cannot read", () => {
    for (const value of [undefined, null, "none", "", "21", 0, -3, 2.5, Number.NaN, {}, []]) {
      expect(normalizeStageExpectedDrawCount(value)).toBe("none");
    }
  });
});

describe("while Stage IDM is off", () => {
  it("publishes nothing, so nothing downstream takes bucket counts from it", () => {
    // The single most important line: without it the panel keeps feeding the paste-weighted
    // panel's target counts and "off" would be a label with no effect.
    expect(PANEL).toContain("onStageIdealDrawStateChange(stageIdmOff ? null : stageIdealDrawState)");
  });

  it("re-publishes when the switch is flipped, rather than being held back by its own guard", () => {
    // The publish effect returns early when the signature is unchanged. Switching off does
    // not alter the analysis, so the off state has to be part of the signature or the null
    // is never sent and generation goes on using the old counts.
    expect(PANEL).toContain('(stageIdmOff ? "off" : stageIdealDrawStateSignature(stageIdealDrawState))');
    expect(PANEL).toContain("[stageIdealDrawState, stageIdmOff],");
  });

  it("never passes None down to the analysis, which does not accept it", () => {
    expect(PANEL).not.toMatch(/expectedDrawCountOverride: stageExpectedDrawCount,/);
    expect(PANEL.split('expectedDrawCountOverride: stageIdmOff ? "auto" : stageExpectedDrawCount,').length - 1)
      .toBe(3);
  });

  it("says it is off in place of an analysis nothing is using", () => {
    expect(PANEL).toContain("Stage IDM is off and contributes nothing");
  });

  it("offers None as the first choice in the selector", () => {
    const select = PANEL.slice(PANEL.indexOf('<option value="none">'), PANEL.indexOf('<option value="auto">'));
    expect(select).toContain("None (off)");
  });
});

describe("Stage IDM and Reset setup", () => {
  it("is owned by App, not the panel, so Reset setup can reach it", () => {
    expect(APP).toContain("const [stageExpectedDrawCount, setStageExpectedDrawCount] = useState<StageExpectedDrawCount>(STAGE_EXPECTED_DRAW_COUNT_DEFAULT);");
    expect(APP).toContain("stageExpectedDrawCount={stageExpectedDrawCount}");
    expect(APP).toContain("onStageExpectedDrawCountChange={setStageExpectedDrawCount}");
  });

  it("is captured by buildSnapshot and restored by applySnapshot", () => {
    // Reset replays the mount-time snapshot, so a control resets only if it is in both.
    expect(APP).toContain("        stageExpectedDrawCount,\n");
    expect(APP).toContain("setStageExpectedDrawCount(normalizeStageExpectedDrawCount(s.stageExpectedDrawCount));");
  });
});

describe("the Stage IDM pill", () => {
  it("reads off when the user switched it off, and unavailable when there is no data", () => {
    // Two different facts: a choice the user made, and a lack of comparable months. The pill
    // said "unavailable" for both before, which gave the user no way to tell them apart.
    expect(APP).toContain('`Stage IDM ${stageExpectedDrawCount === "none" ? "off" : stageIdealDrawState ? `${stageIdealDrawState.comparableMonthCount} comps` : "unavailable"}`');
  });
});
