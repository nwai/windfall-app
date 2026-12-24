import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (...p: string[]) => readFileSync(join(__dirname, "..", ...p), "utf8");
const APP = read("src", "App.tsx");
const GEN = read("src", "generateCandidates.ts");
const WORKER = read("src", "workers", "generateWorker.ts");
const HOOK = read("src", "hooks", "useGenerateWorker.ts");

describe("group bias reaches generation", () => {
  it("is a trailing parameter, so the existing call sites keep working", () => {
    const sig = GEN.slice(GEN.indexOf("export function generateCandidates("), GEN.indexOf("): GenerateCandidatesResult {"));
    expect(sig).toContain("mainGroupBiases?: MainGroupBiasOptions,");
    // it must come after suppExcludedNumbers, i.e. at the very end
    expect(sig.indexOf("mainGroupBiases?:")).toBeGreaterThan(sig.indexOf("suppExcludedNumbers?:"));
  });

  it("multiplies into the per-number sampling weight alongside the decade factor", () => {
    expect(GEN).toContain("const full = base * digit * decade * group;");
  });

  it("shares the decade clamp, so the two scales cannot drift apart", () => {
    const block = GEN.slice(GEN.indexOf("const normalizedMainGroupBiases"), GEN.indexOf("const getDecadeKey"));
    expect(block).toContain("clampSignedDecadeBias");
  });

  it("takes its boundaries from the shared module rather than restating them", () => {
    expect(GEN).toContain('from "./lib/numberGroupBias"');
    const fn = GEN.slice(GEN.indexOf("const mainGroupBiasMultiplier"), GEN.indexOf("const mainGroupBiasMultiplier") + 400);
    expect(fn).toContain("groupKeyForNumber");
    expect(fn).not.toMatch(/n >= \d+ && n <= \d+/);
  });

  it("appears in the weight trace so a set bias is visible in the receipt", () => {
    expect(GEN).toContain("{ ...components, digit, decade, group }");
    expect(GEN).toContain("[TRACE] Equal group bias enabled:");
  });

  it("says in its own trace that it does not change any number's chance", () => {
    const t = GEN.slice(GEN.indexOf("[TRACE] Equal group bias enabled:"), GEN.indexOf("const activeMainDecadeBiases"));
    expect(t).toContain("8/45");
    expect(t).toContain("never a hard quota");
  });

  it("is passed through both the worker and the in-process fallback", () => {
    expect(WORKER).toContain("mainGroupBiases?: MainGroupBiases;");
    expect(WORKER).toContain("args.mainGroupBiases,");
    expect(HOOK).toContain("args.mainGroupBiases,");
    // and in the same position the generator expects: straight after suppExcludedNumbers
    for (const src of [WORKER, HOOK]) {
      expect(src.indexOf("args.mainGroupBiases,")).toBeGreaterThan(src.indexOf("args.suppExcludedNumbers,"));
    }
  });
});

describe("group bias control", () => {
  it("starts neutral and can be reset", () => {
    expect(APP).toContain('useState<Record<string, number>>(() => defaultBiases("nines"))');
    expect(APP).toContain("const resetMainGroupBiases");
    expect(APP).toContain("setMainGroupBiases(defaultBiases(groupBiasMode));");
    // the reset message names the mode's own group count and size rather than hard-coding five and nine
    expect(APP).toContain("[TRACE] Group bias reset: all ${groupKeys(groupBiasMode).length}");
  });

  it("is a separate control, not a replacement for decade bias", () => {
    // both must still exist and both must still be sent to generation
    expect(APP).toContain("mainDecadeBiases: mainDecadeGenerationBiases,");
    expect(APP).toContain("mainGroupBiases: mainGroupGenerationBiases,");
  });

  it("warns when it overlaps decade bias, only while both are set", () => {
    const card = APP.slice(APP.indexOf('aria-labelledby="group-bias-title"'), APP.indexOf('aria-labelledby="shape-bucket-quotas-title"'));
    expect(card).toContain("{groupBiasOverlap.active && (");
    expect(card).toContain("groupBiasOverlap.summary");
    expect(card).toContain("partly cancel");
  });

  it("offers no suggestion source, and says why", () => {
    const card = APP.slice(APP.indexOf('aria-labelledby="group-bias-title"'), APP.indexOf('aria-labelledby="shape-bucket-quotas-title"'));
    expect(card).not.toContain("Suggest from");
    expect(card).toMatch(/neither[\s\S]{0,80}grouping showed any relationship/);
    expect(card).toContain("395 draws");
    expect(card).toContain("8/45");
  });

  it("states the active mode's fair share, computed rather than written out", () => {
    const card = APP.slice(APP.indexOf('aria-labelledby="group-bias-title"'), APP.indexOf('aria-labelledby="shape-bucket-quotas-title"'));
    // 20% for nines and 11.1% for fives, so the figure cannot be a literal
    expect(card).toContain("fairSharePercent(groupBiasMode).toFixed(1)");
    expect(card).toContain("{GROUP_SIZE_BY_MODE[groupBiasMode]}/45 =");
    expect(card).toContain("only six numbers");
  });

  it("clamps the typed value at both ends, unlike the selected-number boost", () => {
    const card = APP.slice(APP.indexOf('aria-labelledby="group-bias-title"'), APP.indexOf('aria-labelledby="shape-bucket-quotas-title"'));
    expect(card).toContain("Math.max(-5, Math.min(5, Number(event.target.value) || 0))");
  });

  it("survives save and restore of a preset", () => {
    expect(APP).toContain("mainGroupBiases: { ...mainGroupBiases },");
    expect(APP).toContain("setMainGroupBiases(nextMainGroupBiases);");
    const restore = APP.slice(APP.indexOf("const nextMainGroupBiases"), APP.indexOf("setMainGroupBiases(nextMainGroupBiases);"));
    expect(restore).toContain("Math.max(-5, Math.min(5,");
    expect(restore).toContain("if (!(groupKey in nextMainGroupBiases)) return;");
  });

  it("shows up in the active-settings receipt", () => {
    expect(APP).toContain('if (activeMainGroupBiasSummary) fragments.push("group bias");');
  });

  it("chooses the granularity with radio buttons, not checkboxes", () => {
    const card = APP.slice(APP.indexOf('aria-labelledby="group-bias-title"'), APP.indexOf('aria-labelledby="shape-bucket-quotas-title"'));
    expect(card).toContain('role="radiogroup"');
    expect(card).toContain('type="radio"');
    expect(card).toContain('name="windfall-group-bias-mode"');
    expect(card).not.toContain('type="checkbox"');
  });

  it("clears the values of the mode being left, and records them", () => {
    const fn = APP.slice(APP.indexOf("const changeGroupBiasMode"), APP.indexOf("const changeGroupBiasMode") + 1200);
    expect(fn).toContain("setMainGroupBiases(defaultBiases(nextMode));");
    expect(fn).toContain("Cleared on leaving:");
    expect(fn).toContain("The two modes are alternatives; only one is ever applied.");
  });

  it("does nothing when the chosen mode is already active", () => {
    const fn = APP.slice(APP.indexOf("const changeGroupBiasMode"), APP.indexOf("const changeGroupBiasMode") + 1200);
    // otherwise re-selecting the current radio would wipe the values
    expect(fn).toContain("if (prevMode === nextMode) return prevMode;");
  });

  it("drives the grid's band guides from the same choice", () => {
    expect(APP).toContain("guideBandSize={GROUP_SIZE_BY_MODE[groupBiasMode]}");
  });

  it("sends the mode to generation alongside the values", () => {
    expect(APP).toContain("() => ({ mode: groupBiasMode, biases: { ...mainGroupBiases } }),");
  });

  it("carries the mode through a preset round trip", () => {
    expect(APP).toContain("mainGroupBiasMode: groupBiasMode,");
    expect(APP).toContain('const nextGroupBiasMode: GroupMode = s.mainGroupBiasMode === "fives" ? "fives" : "nines";');
    expect(APP).toContain("setGroupBiasMode(nextGroupBiasMode);");
    // restoring must key the defaults to the restored mode, not the current one
    expect(APP).toContain("const nextMainGroupBiases: Record<string, number> = defaultBiases(nextGroupBiasMode);");
  });

  it("names the active mode in the settings receipt", () => {
    expect(APP).toContain('{ label: `Group bias (${GROUP_MODE_LABELS[groupBiasMode].toLowerCase()})`, value: activeMainGroupBiasSummary || "none" },');
  });

  it("tells the user the guides follow the choice and that switching clears", () => {
    const card = APP.slice(APP.indexOf('aria-labelledby="group-bias-title"'), APP.indexOf('aria-labelledby="shape-bucket-quotas-title"'));
    expect(card).toContain("band guides follow this choice");
    expect(card).toContain("Switching clears the values of the mode you leave");
  });

  it("states both tested results on the card, not only the weaker-looking one", () => {
    const card = APP.slice(APP.indexOf('aria-labelledby="group-bias-title"'), APP.indexOf('aria-labelledby="shape-bucket-quotas-title"'));
    expect(card).toContain("neither");
    expect(card).toContain("395 draws");
    expect(card).toContain("corrected for how many cuts had been tried");
  });

  it("shows each group's share of the window as a percentage in its card corner", () => {
    const card = APP.slice(APP.indexOf('aria-labelledby="group-bias-title"'), APP.indexOf('aria-labelledby="shape-bucket-quotas-title"'));
    expect(card).toContain("groupWindowSharePercent(groupBiasMode, key, wfmqyhAllNumberCounts)");
    expect(card).toContain("{share.toFixed(1)}%");
    // one decimal: in a nine-draw window a single appearance is worth 1.4 points, so a
    // second decimal would advertise precision the quantity cannot have
    expect(card).not.toContain("share.toFixed(2)");
    expect(card).toContain('marginLeft: "auto"');
  });


  it("counts supplementaries as well as mains, because that is what the bias weights", () => {
    expect(APP).toContain("buildWfmqyhNumberCounts(realFilteredHistory, { includeSupp: true })");
    const card = APP.slice(APP.indexOf('aria-labelledby="group-bias-title"'), APP.indexOf('aria-labelledby="shape-bucket-quotas-title"'));
    expect(card).toContain("counting mains and supplementaries together,");
    expect(card).toContain("which is what this bias weights.");
  });

  it("leaves the decade cards' mains-only counts alone", () => {
    // the two figures use different scopes, so both must keep their own source
    expect(APP).toContain("const wfmqyhMainNumberCounts");
    expect(APP).toContain("const wfmqyhAllNumberCounts");
    expect(APP).toContain("numberCounts: bucketNumbers.map((number) => ({ number, count: wfmqyhMainNumberCounts.get(number) ?? 0 })),");
  });

  it("follows the chosen granularity", () => {
    expect(APP).toContain("groupWindowHits(groupBiasMode, wfmqyhAllNumberCounts)");
    expect(APP).toContain("groupWindowSharePercent(groupBiasMode, key, wfmqyhAllNumberCounts)");
    expect(APP).toContain("fairGroupSharePercent(groupBiasMode)");
    expect(APP).toContain("typicalSharePercentSwing(groupBiasMode, realFilteredHistory.length)");
  });

  it("shows the departure from fair share, which differs per card", () => {
    // the fair share itself is one figure for the whole mode and belongs in the header, not
    // repeated down every card where it reads as though it should vary
    const card = APP.slice(APP.indexOf('aria-labelledby="group-bias-title"'), APP.indexOf('aria-labelledby="shape-bucket-quotas-title"'));
    expect(card).toContain("const gap = share - groupFairSharePercent;");
    expect(card).toContain("{gap.toFixed(1)}");
    expect(card).not.toContain("groupWfmqyhExpected.toFixed(1)} even");
  });

  it("names the noise scale, so a small gap is not read as a finding", () => {
    const card = APP.slice(APP.indexOf('aria-labelledby="group-bias-title"'), APP.indexOf('aria-labelledby="shape-bucket-quotas-title"'));
    expect(card).toContain("Chance alone moves a share about ${groupTypicalSwing.toFixed(1)} points");
    expect(card).toContain("one appearance is worth");
    expect(card).toContain("still not a finding");
  });


  it("says in the tooltip that the totals carry no claim about the next draw", () => {
    const card = APP.slice(APP.indexOf('aria-labelledby="group-bias-title"'), APP.indexOf('aria-labelledby="shape-bucket-quotas-title"'));
    // counts sitting next to a bias input invite treating a quiet group as due
    expect(card).toContain("says nothing about the next draw");
    expect(card).toContain("every number stays 8/45 whatever its group has done");
  });

  it("names the window size, so a small window is not read as a cold group", () => {
    const card = APP.slice(APP.indexOf('aria-labelledby="group-bias-title"'), APP.indexOf('aria-labelledby="shape-bucket-quotas-title"'));
    expect(card).toContain("in the active WFMQYH window");
    expect(card).toContain("realFilteredHistory.length");
  });
});
