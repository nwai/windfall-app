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
    expect(sig).toContain("mainGroupBiases?: MainGroupBiases,");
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
    expect(APP).toContain("useState<Record<NumberGroupKey, number>>(defaultMainGroupBiases)");
    expect(APP).toContain("const resetMainGroupBiases");
    expect(APP).toContain("[TRACE] Group bias reset: all five groups of nine returned to 0 (neutral).");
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
    expect(card).toMatch(/no relationship between a\s*\n?\s*group/);
    expect(card).toContain("395 draws");
    expect(card).toContain("8/45");
  });

  it("states each group's fair share, and why decades cannot be read that way", () => {
    const card = APP.slice(APP.indexOf('aria-labelledby="group-bias-title"'), APP.indexOf('aria-labelledby="shape-bucket-quotas-title"'));
    expect(card).toContain("9/45 = 20%");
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
    expect(APP).toContain('{ label: "Group bias (equal ninths)", value: activeMainGroupBiasSummary || "none" },');
    expect(APP).toContain('if (activeMainGroupBiasSummary) fragments.push("group bias");');
  });
});
