import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Every piece of App state must have a recorded decision about Reset setup.
 *
 * Reset setup replays the shipped snapshot through applySnapshot, so a control is cleared by
 * it exactly when applySnapshot calls that control's setter. Anything else keeps its value
 * across a "clean slate", which is right for results and view state and wrong for a setting.
 *
 * This failed to be obvious twice. Number Trends picks were captured in the snapshot but never
 * restored, so numbers forced in from that panel survived a reset and went on being forced
 * into every candidate. The DGA strip mirror survived too, and because it writes the neighbour
 * builder's numbers from the user's own picks - which a reset keeps on purpose - it refilled
 * what the reset had just cleared.
 *
 * So adding state to App now forces a decision: either applySnapshot restores it, or it is
 * listed below under the reason it is exempt.
 */

const APP = readFileSync(resolve(process.cwd(), "src/App.tsx"), "utf8");

/** Results and derived analysis. A clean slate of settings must not discard the work. */
const OUTPUTS = [
  "activeOGABand", "appliedBucketMixTarget", "batchFreq", "batchSessionAggregate",
  "batchSessionProgress", "batchSessionTopSeries", "batchSummary", "bucketMixBatchMessage",
  "bucketMixBatchProgress", "candidates", "drawBucketPatternInfluenceRows", "forcedRemovalNotice",
  "generationSessionActive", "generationSessionRows", "highlightMsg", "keptGeneratedCandidateRows",
  "latestOutputCapture", "legendCounts", "legendTotal", "monthlyAvgBuckets", "monthlyBucketLabels",
  "monthlyBucketSetsAlways", "monthlyConstraintPayload", "monthlyIdealDrawState",
  "nextDrawEvidenceResultForConfluence", "pasteWeightedPortfolioCandidates",
  "predictionCaptureSession", "predictionCaptureStorageMessage", "predictionCaptureStorageState",
  "probOverlay", "quotaWarning", "ratioSummary", "rwR45Composition", "simulatedDraw",
  "stageIdealDrawState", "trace",
];

/** Loaded data and things computed from it. Not settings at all. */
const DATA = ["history", "presets", "ratioOptions", "dgaDiamonds", "dgaDrawLabels", "dgaGrid", "dgaPredictions"];

/** In-flight flags and request counters. Nothing to reset. */
const TRANSIENT = [
  "isBatchSessionRunning", "isBatching", "isBucketMixBatchRunning", "isGenerating",
  "isSavingManualPrizeCheckAsDraw", "predictionJournalDraftRequest",
  "predictionJournalEntriesRequestId", "startupHistoryChoice", "supplementaryRoleAuditRequest",
  "zpaReloadKey",
];

/** What is open, hovered, focused, scrolled or being looked at. Kept by the user's own choice. */
const VIEW = [
  "activeSetupSummaryExpanded", "dgaGridExpanded", "dgaHeatmapExpanded", "dgaHoveredNumber",
  "dgaSectionOpen", "engineRankingExpanded", "focusNumber", "focusedDgaCol", "hardFiltersExpanded",
  "hiddenDgaTemperatureBuckets", "highlights", "predictionJournalOpen", "recencyLatestDrawExpanded",
  "selectedCandidateIdx", "selectedNumbers", "shapeBucketQuotasExpanded", "showDgaConstraintTargets",
  "showDgaNeighbourAtlasOverlay", "simCandidateIdx", "simScrollOriginY", "simSource",
];

/** Saving and loading presets. Unrelated to what generation does. */
const PRESET_UI = ["includePanelFavoritesInPreset", "newPresetName", "selectedPresetId"];

/**
 * Scopes and switches that change what a diagnostic panel reports, not what generation does.
 * Checked against the worker arguments, not assumed: neighbourRulesEnabled gates a panel's
 * own display and does not appear in latestNeighbourSupportOptions.
 */
const DIAGNOSTIC_SCOPE = ["neighbourRulesEnabled", "previousNeighbourAtlasHistorySource", "previousNeighbourAtlasScope"];

/** The Suggest-from controls for Decade Bias. They propose values; nothing reaches generation
 *  until Apply is pressed, and what Apply writes is restored. */
const SUGGESTION_UI = ["decadeBiasDirection", "decadeBiasSourceId", "decadeBiasStrength", "decadeBiasSuggestion"];

const EXEMPT = new Map<string, string>([
  ...OUTPUTS.map((n) => [n, "output"] as const),
  ...DATA.map((n) => [n, "data"] as const),
  ...TRANSIENT.map((n) => [n, "transient"] as const),
  ...VIEW.map((n) => [n, "view"] as const),
  ...PRESET_UI.map((n) => [n, "preset-ui"] as const),
  ...DIAGNOSTIC_SCOPE.map((n) => [n, "diagnostic-scope"] as const),
  ...SUGGESTION_UI.map((n) => [n, "suggestion-ui"] as const),
]);

const functionBody = (header: string): string => {
  const i = APP.indexOf(header);
  if (i < 0) throw new Error(`not found: ${header}`);
  const open = APP.indexOf("{", i);
  let depth = 0;
  for (let k = open; k < APP.length; k += 1) {
    if (APP[k] === "{") depth += 1;
    else if (APP[k] === "}") { depth -= 1; if (depth === 0) return APP.slice(open, k + 1); }
  }
  throw new Error(`unterminated: ${header}`);
};

const appState = (): { name: string; setter: string }[] =>
  [...APP.matchAll(/const \[(\w+), (set\w+)\] = useState/g)].map((m) => ({ name: m[1], setter: m[2] }));

const restoredSetters = (): Set<string> =>
  new Set([...functionBody("  function applySnapshot(s: AppPresetSnapshot)").matchAll(/\b(set[A-Z]\w+)\s*\(/g)].map((m) => m[1]));

describe("Reset setup coverage", () => {
  it("has a recorded decision for every piece of App state", () => {
    const restored = restoredSetters();
    const undecided = appState()
      .filter(({ name, setter }) => !restored.has(setter) && !EXEMPT.has(name))
      .map(({ name }) => name);
    expect(undecided, "add to applySnapshot, or list under the reason it is exempt").toEqual([]);
  });

  it("does not exempt anything that the reset in fact clears", () => {
    // a stale exemption would read as a documented gap that no longer exists
    const restored = restoredSetters();
    const stale = appState()
      .filter(({ name, setter }) => restored.has(setter) && EXEMPT.has(name))
      .map(({ name }) => `${name} (listed as ${EXEMPT.get(name)})`);
    expect(stale, "these are restored, so remove them from the exempt lists").toEqual([]);
  });

  it("clears all six forced-number sources", () => {
    const restored = restoredSetters();
    const sources = functionBody("  const generationForcedNumbers = useMemo");
    // A source may be spread conditionally - the ±1/±2 builder stops contributing while
    // its count-requirement switch is on - so the pattern accepts that form too. What is
    // being checked is unchanged: every source is found, and every one a reset can clear.
    const names = [...sources.matchAll(/\.\.\.\(?(?:\w+\s*\?\s*\[\]\s*:\s*)?(\w+)\)?,/g)].map((m) => m[1]);
    expect(names.length, "the forced-number sources").toBeGreaterThanOrEqual(6);
    const unreachable = names.filter((n) => !restored.has(`set${n[0].toUpperCase()}${n.slice(1)}`));
    expect(unreachable, "a forced number a reset cannot clear stays forced into every candidate").toEqual([]);
  });

  it("clears the mirror that writes one of those sources", () => {
    // it derives from userSelectedNumbers, which a reset keeps, so leaving it on refills
    // the numbers the reset just cleared
    expect(restoredSetters().has("setMirrorDgaStripToPreviousNeighbour")).toBe(true);
  });

  it("exempts nothing that is not App state", () => {
    const names = new Set(appState().map((s) => s.name));
    const ghosts = [...EXEMPT.keys()].filter((n) => !names.has(n));
    expect(ghosts, "renamed or removed state left behind in an exempt list").toEqual([]);
  });
});
