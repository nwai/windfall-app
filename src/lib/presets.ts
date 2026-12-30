// State Presets storage helpers (localStorage) for windfall-app
// v1 keeps data purely client-side and exportable/importable.

import { normalizeBatesParameters, type BatesParameterSet } from "./batesWeightsCore";
import { normalizeHotColdRankingSettings, type HotColdRankingSettings } from "./hotColdRanking";
import { normalizeFavoritePanelIds } from "./panelFavorites";
import type { GroupMode } from "./numberGroupBias";
import {
  normalizeRepeatedTerminalDigitFamilyMode,
  normalizeRepeatedTerminalDigitFamilyScope,
  repeatedTerminalDigitFamilyMaxForScope,
  type RepeatedTerminalDigitFamilyMode,
  type RepeatedTerminalDigitFamilyScope,
} from "./repeatedTerminalDigitFamilies";
import type { SelectionInsightsSnapshot } from "./selectionInsights";
import type { SelectedTerminalRule } from "./selectedTerminalRule";
import { normalizeTerminalShapeSelectionMode, type TerminalShapeSelectionMode } from "./terminalShapeQuotas";
import { normalizeMonthlyOriginTargetMode, type MonthlyOriginScope, type MonthlyOriginTargetMode, type monthlyOriginSnapshot } from "./monthlyBucketOriginProfile";
import type { PreviousNeighbourAtlasEvidenceSnapshot } from "./previousNeighbourAtlasEvidence";
import { normalizeLatestNeighbourCountSettings, type LatestNeighbourCountSettings } from "./latestNeighbourExactCounts";
import { normalizeDroughtEvidenceGovernorMode, normalizeDroughtEvidenceGovernorSettings, type DroughtEvidenceGovernorMode, type DroughtEvidenceGovernorSettings } from "./droughtEvidenceGovernor";
import { normalizeTerminalDigitSelectionBoost, type TerminalDigitSelectionBoost } from "./terminalDigitSelectionBoost";
import { normalizeWeightedTargetNumbers, normalizeWeightedTargets } from "./weightedTargets";
import { normalizeMonthlyBucketTransitionGovernorMode, type MonthlyBucketTransitionGovernorMode } from "./monthlyBucketTransitionGovernor";

export type UUID = string;
export type PresetVersion = 1;
type MainEndingDigitBucketKey = "main0" | "main1" | "main2" | "main3" | "main4" | "main5" | "main6" | "main7" | "main8" | "main9";
type MainDecadeBucketKey = "decade0x" | "decade1x" | "decade2x" | "decade3x" | "decade4x";
type MonthlyFrequencyBucketKey = "undrawn" | "times1" | "times2" | "times3" | "times4" | "times5" | "times6" | "times7" | "times8";
type PresetPickSixSource = "manual" | "manualSim" | "dgaSim";

export type PresetMonthlyFrequencyConstraints = Record<MonthlyFrequencyBucketKey, number>;
export type PresetMRBBucketBoosts = Record<MonthlyFrequencyBucketKey, number>;

export interface PresetProbabilityOverlay {
  pAtLeastRaw: number;
  pAtLeastWeighted: number;
  targetRaw: number;
  targetWeighted: number;
}

interface MainBucketBoostSnapshot {
  singleDigit?: number;
  twoDigit?: number;
}

const PRESET_MONTHLY_BUCKET_KEYS: MonthlyFrequencyBucketKey[] = [
  "undrawn",
  "times1",
  "times2",
  "times3",
  "times4",
  "times5",
  "times6",
  "times7",
  "times8",
];

export const DEFAULT_PRESET_ACCEPTANCE_NEEDS_COUNTS: PresetMonthlyFrequencyConstraints = {
  undrawn: 0,
  times1: 0,
  times2: 0,
  times3: 0,
  times4: 0,
  times5: 0,
  times6: 0,
  times7: 0,
  times8: 0,
};

export const DEFAULT_PRESET_MRB_BUCKET_BOOSTS: PresetMRBBucketBoosts = {
  undrawn: 1,
  times1: 1,
  times2: 1,
  times3: 1,
  times4: 1,
  times5: 1,
  times6: 1,
  times7: 1,
  times8: 1,
};

export const DEFAULT_PRESET_PICK_SIX_MANUAL = [1, 2, 3, 4, 5, 6, 7, 8];

const DEFAULT_NUM_CANDIDATES = 8;
const DEFAULT_BATCH_SIZE = 200;
const DEFAULT_BATCH_SESSION_RUNS = 10;
const DEFAULT_OCTAGONAL_TOP = 9;
const DEFAULT_LAST_DRAW_MATCH_CAP = 3;
const DEFAULT_TREND_LOOKBACK = 4;
const DEFAULT_TREND_THRESHOLD = 0.02;
const MRB_BUDGET = 9;

export interface AppPreset {
  id: UUID;
  name: string;
  version: PresetVersion;
  createdAt: string;
  updatedAt: string;
  // Put your snapshot here
  state: AppPresetSnapshot;
}

export interface AppPresetSnapshot {
  automaticSetupContext?: import("./automaticSetupReceipt").AutomaticSetupContext;
  generationExecution?: import("./automaticSetupReceipt").GenerationExecutionReceipt;
  rwr45Enabled?: boolean;
  generationContext?: Record<string, unknown>;
  effectiveSettingsLedger?: import("./settingsTransparency").EffectiveSettingsLedger;
  lastWorkerGenerationSeed?: number | null;
  // Window / range
  drawWindowMode: "lastN" | "range";
  rangeFrom: number;
  rangeTo: number;
  windowEnabled: boolean;
  windowMode: "W" | "F" | "M" | "Q" | "Y" | "H" | "Custom";
  customDrawCount: number;

  // Core toggles and thresholds
  knobs: Record<string, any>;
  entropyEnabled: boolean;
  entropyThreshold: number;
  hammingEnabled: boolean;
  hammingThreshold: number;
  jaccardEnabled: boolean;
  jaccardThreshold: number;

  // Lambda
  lambdaEnabled: boolean;
  lambda: number;

  // GPWF
  gpwfEnabled: boolean;
  gpwf_window_size: number;
  gpwf_bias_factor: number;
  gpwf_floor: number;
  gpwf_scale_multiplier: number;

  // Odd/Even ratios and tricky rule
  selectedRatios: string[];
  selectedTerminalControls?: { useShape: boolean; useRuns: boolean };
  monthlyOriginControls?: { enabled: boolean; scope: MonthlyOriginScope; targetMode?: MonthlyOriginTargetMode };
  monthlyOriginProfile?: ReturnType<typeof monthlyOriginSnapshot>;
  selectedTerminalRule?: SelectedTerminalRule;
  terminalShapeQuotaEnabled?: boolean;
  terminalShapeAllocationBasis?: "history" | "equal";
  selectedTerminalShapes?: string[];
  terminalRunShapeLinkEnabled?: boolean;
  terminalShapeIndependentSettings?: { enabled: boolean; selectedShapes: string[]; allocationBasis?: "history" | "equal"; selectionMode?: TerminalShapeSelectionMode };
  terminalShapeLinkEvidence?: {
    modelVersion: string;
    sourceDraws: number;
    matchingDraws: number;
    mode: "allocation" | "requireAll";
    selectedRuns: string[];
    rows: { shape: string; count: number; percent: number }[];
    error: string | null;
  };
  terminalRunRuleEnabled?: boolean;
  terminalRunMode?: "allocation" | "requireAll";
  terminalRunUseAllObserved?: boolean;
  terminalRunAllocationBasis?: "history" | "equal";
  terminalRunManualSettings?: { mode: "allocation" | "requireAll"; selectedRuns: string[]; allocationBasis: "history" | "equal" };
  selectedTerminalRuns?: string[];
  terminalRunEvidence?: {
    modelVersion: string;
    validDraws: number;
    rows: { run: string; count: number; occurrencePercent: number; exactRandomPercent: number; candidateTarget: number | null }[];
  };
  useTrickyRule: boolean;

  // User and system exclusions
  excludedNumbers: number[];
  hotColdForcedNumbers?: number[];
  hotColdRankingSettings?: HotColdRankingSettings;
  hotColdExcludedNumbers?: number[];
  droughtBreakSelectedNumbers?: number[];
  pasteWeightedForcedNumbers?: number[];
  signalConfluenceForcedNumbers?: number[];
  // Derived prediction-provenance evidence captured only when requested.
  // These describe what generation saw at snapshot time; they are not restored as controls.
  autoExcludedFromSelection?: number[];
  mainConstraintAutoExcludedNumbers?: number[];
  effectiveExcludedNumbers?: number[];
  generationForcedNumbers?: number[];
  generationExcludedNumbers?: number[];
  allExcludedNumbers?: number[];
  dgaSuggestedMainNumbers?: number[];
  dgaSuggestedSuppNumbers?: number[];
  dgaSuggestedSuppPair?: number[];
  dgaSuggestedSuppPairActiveCount?: number;
  dgaSuggestedSuppPairFullCount?: number;
  dgaSuggestedSuppPairActiveDrawCount?: number;
  dgaSuggestedSuppPairFullDrawCount?: number;
  dgaSuggestedSuppPairActiveGap?: number | null;
  dgaSuggestedSuppPairFullGap?: number | null;
  dgaSuppPairActiveCoverage?: number;
  dgaSuppPairFullCoverage?: number;
  dgaSuppPairTotalCoverage?: number;
  sde1Exclusions?: number[];
  hc3Exclusions?: number[];
  droughtBreakStrictShortlistNumbers?: number[];
  droughtBreakEmpiricalHazardNumbers?: number[];
  droughtBreakShortlistTop?: number;
  droughtBreakStrictThreshold?: number;
  selectionInsightsSnapshot?: SelectionInsightsSnapshot;
  neighbourAtlasEvidence?: PreviousNeighbourAtlasEvidenceSnapshot;

  // Trend settings
  trendLookback: number;
  trendThreshold: number;
  allowedTrendRatios: string[];
  trendSelectedNumbers: number[];

  // Ranking / targets
  rankingWeights: {
    oga: number;
    selHitsEnabled?: boolean;
    sel: number;
    recentHitsEnabled?: boolean;
    recent: number;
    selBonusThreshold?: number;
    selBonusWeight?: number;
  };
  weightedTargets: Record<number, number>;

  // Candidate zone bias (ranking)
  applyZoneBias: boolean;
  zoneGamma: number;

  // ZPA (Zone Pattern Analysis) persisted settings
  zpa: {
    selectedZones: boolean[];   // 9 length
    normalizeMode: "all" | "selected";
    groups: number[][];
    // Optional: when added to storage (future extensibility)
    weightMode?: "boostUp" | "boostDown";
    strength?: number;
    pMin?: number;
  };

  // TTP (Temperature Transition Panel) (optional, best-effort keys for future use)
  ttp?: {
    applyZoneWeights?: boolean;
    gamma?: number;
    metric?: "ema" | "recency" | "hybrid";
  };

  // MLND backtest panel settings (optional)
  mlndBacktest?: {
    windowSize?: number;
    mode?: "heuristic" | "calibrated";
    randomTrials?: number;
    bootstrapIters?: number;
  };

  // Main ending-digit constraints
  mainZeroSetEnabled?: boolean;
  mainZeroSetCount?: number;
  mainZeroSetMode?: "off" | "atLeast" | "exactly" | "atMost";
  mainFiveSetEnabled?: boolean;
  mainFiveSetCount?: number;
  mainFiveSetMode?: "off" | "atLeast" | "exactly" | "atMost";
  mainDiv5Enabled?: boolean;
  mainDiv5Count?: number;
  mainOneSetEnabled?: boolean;
  mainOneSetCount?: number;
  mainOneSetMode?: "off" | "atLeast" | "exactly" | "atMost";
  mainTwoSetEnabled?: boolean;
  mainTwoSetCount?: number;
  mainTwoSetMode?: "off" | "atLeast" | "exactly" | "atMost";
  mainThreeSetEnabled?: boolean;
  mainThreeSetCount?: number;
  mainThreeSetMode?: "off" | "atLeast" | "exactly" | "atMost";
  mainFourSetEnabled?: boolean;
  mainFourSetCount?: number;
  mainFourSetMode?: "off" | "atLeast" | "exactly" | "atMost";
  mainSixSetEnabled?: boolean;
  mainSixSetCount?: number;
  mainSixSetMode?: "off" | "atLeast" | "exactly" | "atMost";
  mainSevenSetEnabled?: boolean;
  mainSevenSetCount?: number;
  mainSevenSetMode?: "off" | "atLeast" | "exactly" | "atMost";
  mainEightSetEnabled?: boolean;
  mainEightSetCount?: number;
  mainEightSetMode?: "off" | "atLeast" | "exactly" | "atMost";
  mainNineSetEnabled?: boolean;
  mainNineSetCount?: number;
  mainNineSetMode?: "off" | "atLeast" | "exactly" | "atMost";
  mainBucketBoosts?: Partial<Record<MainEndingDigitBucketKey, number | MainBucketBoostSnapshot>>;
  mainDecadeBiases?: Partial<Record<MainDecadeBucketKey, number>>;
  /** Whether the DGA strip mirrors its selection into the Latest Draw neighbour builder. */
  mirrorDgaStripToPreviousNeighbour?: boolean;
  mainGroupBiasMode?: GroupMode;
  mainGroupBiases?: Partial<Record<string, number>>;
  terminalDigitBoost?: TerminalDigitSelectionBoost;
  digitWidthConstraintEnabled?: boolean;
  digitWidthSingleDigitPercent?: number;
  digitWidthScope?: "main" | "mainAndSupp";
  repeatedTerminalFamiliesEnabled?: boolean;
  repeatedTerminalFamiliesMode?: RepeatedTerminalDigitFamilyMode;
  repeatedTerminalFamiliesCount?: number;
  repeatedTerminalFamiliesScope?: RepeatedTerminalDigitFamilyScope;
  // Legacy fields kept for backward-compatible imports
  requireDiv5?: boolean;
  maxDiv5?: number;

  // Attempt budget multiplier
  attemptMultiplier?: number;

  // Over-generation pool multiplier (pool = Count × overgenFactor)
  overgenFactor?: number;

  // Scoring System Diagnostics generation evidence weighting
  scoringGenerationInfluence?: "off" | "light" | "normal" | "strong";
  droughtEvidenceGovernorMode?: DroughtEvidenceGovernorMode;
  droughtEvidenceGovernorSettings?: DroughtEvidenceGovernorSettings;
  droughtEvidenceGovernorNumberMultipliers?: Record<number, number>;
  droughtEvidenceGovernorActive?: boolean;
  droughtEvidenceGovernorSummaryLabel?: string;
  droughtEvidenceGovernorActiveFamilies?: Array<"strict" | "empirical">;
  droughtEvidenceGovernorBoostedNumbers?: number[];
  droughtEvidenceGovernorTraceLabel?: string;
  monthlyBucketTransitionGovernorMode?: MonthlyBucketTransitionGovernorMode;
  monthlyBucketTransitionGovernorActive?: boolean;
  monthlyBucketTransitionGovernorSummaryLabel?: string;
  monthlyBucketTransitionGovernorInternalStrength?: "off" | "light" | "normal" | "strong";
  monthlyBucketTransitionGovernorBoostedNumbers?: number[];
  monthlyBucketTransitionGovernorTraceLabel?: string;
  monthlyBucketTransitionGovernorNumberMultipliers?: Record<number, number>;
  drawBucketPatternInfluenceEnabled?: boolean;
  d1TerminalMomentumSgiEnabled?: boolean;
  d1TerminalMomentumInternalStrength?: "off" | "light" | "normal" | "strong";
  d1TerminalMomentumStageMode?: "early-unique" | "terminal-momentum" | "closed-review" | "unavailable";
  d1TerminalMomentumMonthLabel?: string;
  d1TerminalMomentumTargetDrawNumber?: number | null;
  d1TerminalMomentumTraceLabel?: string;
  d1TerminalMomentumActiveDigits?: number[];

  // MiAN hard-exclusion toggle
  acceptanceNeedsEnabled?: boolean;
  acceptanceNeedsCounts?: Partial<PresetMonthlyFrequencyConstraints>;
  acceptanceNeedsHardExclude?: boolean;
  bucketCoveragePlannerEnabled?: boolean;
  bucketCoveragePlannerIgnoreUndrawn?: boolean;

  // Generation-time boost for user selected numbers
  selectedBoostEnabled?: boolean;
  selectedBoostFactor?: number;
  ogaSpokeCount?: number;
  numCandidates?: number;
  batchSize?: number;
  batchSessionRuns?: number;
  octagonalTop?: number;

  // Additional UI state to persist toggles/inputs
  autoExcludeUnselected?: boolean;
  stageExpectedDrawCount?: number | "auto" | "none";
  forceUserSelectedNumbers?: boolean;
  userSelectedNumbers?: number[];
  manualSimSelected?: number[];
  minRecentMatches?: number;
  recentMatchBias?: number;
  previousNeighbourConstraintNumbers?: number[];
  /** When true the builder's targets are a count requirement, not forced inclusions. */
  previousNeighbourCountRequirementEnabled?: boolean;
  latestNeighbourSupportEnabled?: boolean;
  latestNeighbourSupportMode?: "pm1" | "pm1pm2";
  latestNeighbourCountSettings?: LatestNeighbourCountSettings;
  latestNeighbourProfileQuotasEnabled?: boolean;
  latestNeighbourCountScope?: "mains" | "all8" | "none";
  suppExcludedNumbers?: number[];
  strictDroughtQuotaMode?: "off" | "manual" | "advised";
  strictDroughtQuotaManualMin?: number;
  strictDroughtQuotaEffectiveMin?: number;
  strictDroughtQuotaEligibleNumbers?: number[];
  strictDroughtQuotaAdviceShouldApply?: boolean;
  strictDroughtQuotaAdviceRecommendedMin?: number;
  strictDroughtQuotaAdviceConfidence?: "low" | "moderate" | "strong";
  strictDroughtQuotaAdviceSource?: "exact-stage" | "draw-ordinal" | "all-baseline" | "insufficient";
  strictDroughtQuotaAdviceSourceLabel?: string;
  strictDroughtQuotaAdviceReason?: string;
  strictDroughtQuotaAdviceTraceLabel?: string;
  strictDroughtQuotaAdviceTrials?: number;
  strictDroughtQuotaAdviceAverageHits?: number;
  strictDroughtQuotaAdviceExpectedRandomAverageHits?: number;
  strictDroughtQuotaAdviceOneToThreeHitRate?: number;
  strictDroughtQuotaAdviceExpectedRandomOneToThreeHitRate?: number;
  strictDroughtQuotaAdviceOneToThreeLift?: number;
  strictDroughtQuotaAdviceZeroHitRate?: number;
  strictDroughtQuotaAdviceExpectedRandomZeroHitRate?: number;
  empiricalDroughtQuotaMode?: "off" | "manual" | "advised";
  empiricalDroughtQuotaManualMin?: number;
  empiricalDroughtQuotaEffectiveMin?: number;
  empiricalDroughtQuotaEligibleNumbers?: number[];
  empiricalDroughtQuotaAdviceShouldApply?: boolean;
  empiricalDroughtQuotaAdviceRecommendedMin?: number;
  empiricalDroughtQuotaAdviceConfidence?: "low" | "moderate" | "strong";
  empiricalDroughtQuotaAdviceSourceLabel?: string;
  empiricalDroughtQuotaAdviceReason?: string;
  empiricalDroughtQuotaAdviceTraceLabel?: string;
  empiricalDroughtQuotaAdviceTrials?: number;
  empiricalDroughtQuotaAdviceAverageHits?: number;
  empiricalDroughtQuotaAdviceExpectedRandomAverageHits?: number;
  empiricalDroughtQuotaAdviceOneToThreeHitRate?: number;
  empiricalDroughtQuotaAdviceExpectedRandomOneToThreeHitRate?: number;
  empiricalDroughtQuotaAdviceOneToThreeLift?: number;
  empiricalDroughtQuotaAdviceZeroHitRate?: number;
  empiricalDroughtQuotaAdviceExpectedRandomZeroHitRate?: number;
  maxLastDrawMatchesEnabled?: boolean;
  maxLastDrawMatchesValue?: number;
  repeatWindowSizeW?: number;
  repeatWindowAuto?: boolean;
  minFromRecentUnionM?: number;
  sumFilter?: { enabled: boolean; min: number; max: number; includeSupp: boolean };
  patternConstraintMode?: "boost" | "restrict";
  patternBoostFactor?: number;
  patternSumTolerance?: number;
  selectedWindowPatterns?: { low: number; high: number; odd: number; even: number; sum: number }[];
  insightsEnabled?: boolean;
  dgaHeatmapView?: "temperature" | "monthlyBucketState";
  tempMetric?: "ema" | "recency" | "hybrid";
  monthlyBucketTemperatureOverlayMode?: "off" | "compact" | "detailed";
  monthlyBucketTemperatureMetric?: "ema" | "recency" | "hybrid";
  showHeatmapLetters?: boolean;
  showHeatmapHoverLabels?: boolean;
  showMbsHoverSparkline?: boolean;
  dgaMonthlyBucketStateOpacity?: number;
  ogaRefMode?: "window" | "all";
  enableOGAForecastBias?: boolean;
  ogaBaselineMode?: "window" | "all";
  ogaPreferredBand?: "auto" | "low" | "mid" | "high";
  ogaPreferredDeciles?: { index: number; weight: number }[];
  traceVerbose?: boolean;
  monthEndCarryOverBiasEnabled?: boolean;
  monthEndCarryOverAutoEnabled?: boolean;
  latestNeighbourBoostEnabled?: boolean;
  droughtQuotaBoostEnabled?: boolean;
  monthEndCarryOverStrength?: "light" | "normal" | "strong";
  monthEndCarryOverIncludeMonthEndUndrawn?: boolean;
  monthEndCarryOverIncludeBoundaryRepeats?: boolean;
  selectedCarryOverBoostNumbers?: number[];
  selectedCarryOverBoostMode?: "normal" | "strong" | "nearForced";
  // Readiness (Rdy) score weights
  rdyWeights?: { idm: number; conv: number; oga: number };
  rdyWeightOffState?: Partial<Record<"idm" | "conv" | "oga", boolean>>;
  readinessHardFilters?: Partial<Record<"idm" | "conv" | "oga", { enabled?: boolean; thresholdPercent?: number }>>;

  // Parameter search and probability overlay
  batesParams?: Partial<BatesParameterSet>;
  probOverlay?: PresetProbabilityOverlay | null;

  // Monthly constructive constraints and repeat-bias controls
  monthlyConstructiveEnabled?: boolean;
  mrbEnabled?: boolean;
  mrbIncludeSupp?: boolean;
  mrbBucketBoosts?: Partial<PresetMRBBucketBoosts>;

  // Pick-Six conversion panel
  pickSixSource?: PresetPickSixSource;
  pickSixManual?: number[];

  // Attention / favorites
  favoritePanelIds?: string[];
}

const KEY = "app:presets:v1";

function finiteNumber(value: unknown, fallback: number): number {
  const numeric = typeof value === "number" ? value : Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}

function clampInteger(value: unknown, min: number, max: number, fallback: number): number {
  return Math.max(min, Math.min(max, Math.round(finiteNumber(value, fallback))));
}

function clampIntegerOrFallback(value: unknown, min: number, max: number, fallback: number): number {
  const numeric = finiteNumber(value, fallback);
  if (numeric < min || numeric > max) return fallback;
  return Math.max(min, Math.min(max, Math.round(numeric)));
}

function normalizeMonthlyCounts(input: Partial<PresetMonthlyFrequencyConstraints> | undefined): PresetMonthlyFrequencyConstraints {
  return PRESET_MONTHLY_BUCKET_KEYS.reduce<PresetMonthlyFrequencyConstraints>((next, key) => {
    next[key] = clampInteger(input?.[key], 0, 8, DEFAULT_PRESET_ACCEPTANCE_NEEDS_COUNTS[key]);
    return next;
  }, { ...DEFAULT_PRESET_ACCEPTANCE_NEEDS_COUNTS });
}

function normalizeMRBBoosts(input: Partial<PresetMRBBucketBoosts> | undefined): PresetMRBBucketBoosts {
  const raw = PRESET_MONTHLY_BUCKET_KEYS.reduce<PresetMRBBucketBoosts>((next, key) => {
    next[key] = Math.max(1, Math.min(10, finiteNumber(input?.[key], DEFAULT_PRESET_MRB_BUCKET_BOOSTS[key])));
    return next;
  }, { ...DEFAULT_PRESET_MRB_BUCKET_BOOSTS });

  const usedBudget = PRESET_MONTHLY_BUCKET_KEYS.reduce((sum, key) => sum + Math.max(0, raw[key] - 1), 0);
  if (usedBudget <= MRB_BUDGET) return raw;

  const scale = MRB_BUDGET / usedBudget;
  return PRESET_MONTHLY_BUCKET_KEYS.reduce<PresetMRBBucketBoosts>((next, key) => {
    next[key] = 1 + Math.max(0, raw[key] - 1) * scale;
    return next;
  }, { ...DEFAULT_PRESET_MRB_BUCKET_BOOSTS });
}

function isTrendRatioTag(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const parts = value.split("-");
  if (parts.length !== 3) return false;
  const counts = parts.map((part) => Number(part));
  return counts.every((count) => Number.isInteger(count) && count >= 0) && counts.reduce((sum, count) => sum + count, 0) === 8;
}

function normalizeTrendRatios(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  return Array.from(new Set(input.filter(isTrendRatioTag)));
}

function normalizePickSixSource(value: unknown): PresetPickSixSource {
  return value === "manualSim" || value === "dgaSim" ? value : "manual";
}

function normalizePickSixManual(values: unknown): number[] {
  const seen = new Set<number>();
  const output: number[] = [];
  if (Array.isArray(values)) {
    for (const value of values) {
      const numeric = Math.round(finiteNumber(value, Number.NaN));
      if (!Number.isFinite(numeric) || numeric < 1 || numeric > 45 || seen.has(numeric)) continue;
      seen.add(numeric);
      output.push(numeric);
      if (output.length === 8) return output;
    }
  }

  for (let n = 1; output.length < 8 && n <= 45; n += 1) {
    if (seen.has(n)) continue;
    seen.add(n);
    output.push(n);
  }
  return output;
}

function normalizeProbabilityOverlay(value: unknown): PresetProbabilityOverlay | null {
  if (!value || typeof value !== "object") return null;
  const overlay = value as Partial<Record<keyof PresetProbabilityOverlay, unknown>>;
  const pAtLeastRaw = finiteNumber(overlay.pAtLeastRaw, Number.NaN);
  const pAtLeastWeighted = finiteNumber(overlay.pAtLeastWeighted, Number.NaN);
  const targetRaw = finiteNumber(overlay.targetRaw, Number.NaN);
  const targetWeighted = finiteNumber(overlay.targetWeighted, Number.NaN);
  if (![pAtLeastRaw, pAtLeastWeighted, targetRaw, targetWeighted].every(Number.isFinite)) return null;
  return { pAtLeastRaw, pAtLeastWeighted, targetRaw, targetWeighted };
}

function normalizeMainDigitCountMode(value: unknown): "off" | "atLeast" | "exactly" | "atMost" {
  return value === "off" || value === "atLeast" || value === "exactly" || value === "atMost"
    ? value
    : "atMost";
}

function normalizeTemperatureMetricMode(
  value: unknown,
  fallback: "ema" | "recency" | "hybrid" = "hybrid",
): "ema" | "recency" | "hybrid" {
  return value === "ema" || value === "recency" || value === "hybrid" ? value : fallback;
}

function normalizeTemperatureOverlayMode(value: unknown): "off" | "compact" | "detailed" {
  return value === "compact" || value === "detailed" ? value : "off";
}

export function normalizeAppPresetSnapshot(snapshot: AppPresetSnapshot): AppPresetSnapshot {
  const userSelectedNumbers = normalizeWeightedTargetNumbers(snapshot.userSelectedNumbers);
  const repeatedTerminalFamiliesScope = normalizeRepeatedTerminalDigitFamilyScope(snapshot.repeatedTerminalFamiliesScope);
  const repeatedTerminalFamiliesMode = normalizeRepeatedTerminalDigitFamilyMode(snapshot.repeatedTerminalFamiliesMode);

  const normalized: AppPresetSnapshot = {
    ...snapshot,
    ...(snapshot.terminalDigitBoost ? { terminalDigitBoost: normalizeTerminalDigitSelectionBoost(snapshot.terminalDigitBoost) } : {}),
    userSelectedNumbers,
    hotColdRankingSettings: snapshot.hotColdRankingSettings
      ? normalizeHotColdRankingSettings(snapshot.hotColdRankingSettings) : undefined,
    terminalShapeQuotaEnabled: !!snapshot.terminalShapeQuotaEnabled,
    terminalShapeAllocationBasis: snapshot.terminalShapeAllocationBasis === "equal" ? "equal" : "history",
    selectedTerminalShapes: Array.isArray(snapshot.selectedTerminalShapes)
      ? [...new Set(snapshot.selectedTerminalShapes.filter((shape) => typeof shape === "string"))] : [],
    terminalRunShapeLinkEnabled: !!snapshot.terminalRunShapeLinkEnabled,
    terminalShapeIndependentSettings: snapshot.terminalShapeIndependentSettings ? {
      enabled: !!snapshot.terminalShapeIndependentSettings.enabled,
      selectionMode: normalizeTerminalShapeSelectionMode(snapshot.terminalShapeIndependentSettings.selectionMode),
      allocationBasis: snapshot.terminalShapeIndependentSettings.allocationBasis === "equal" ? "equal" : "history",
      selectedShapes: Array.isArray(snapshot.terminalShapeIndependentSettings.selectedShapes)
        ? [...new Set(snapshot.terminalShapeIndependentSettings.selectedShapes.filter((shape) => typeof shape === "string"))] : [],
    } : undefined,
    terminalRunRuleEnabled: !!snapshot.terminalRunRuleEnabled,
    terminalRunMode: snapshot.terminalRunMode === "requireAll" ? "requireAll" : "allocation",
    terminalRunUseAllObserved: !!snapshot.terminalRunUseAllObserved,
    terminalRunAllocationBasis: snapshot.terminalRunAllocationBasis === "equal" ? "equal" : "history",
    terminalRunManualSettings: snapshot.terminalRunManualSettings ? {
      mode: snapshot.terminalRunManualSettings.mode === "requireAll" ? "requireAll" : "allocation",
      selectedRuns: Array.isArray(snapshot.terminalRunManualSettings.selectedRuns)
        ? [...new Set(snapshot.terminalRunManualSettings.selectedRuns.filter((run) => typeof run === "string"))] : [],
      allocationBasis: snapshot.terminalRunManualSettings.allocationBasis === "equal" ? "equal" : "history",
    } : undefined,
    selectedTerminalRuns: Array.isArray(snapshot.selectedTerminalRuns)
      ? [...new Set(snapshot.selectedTerminalRuns.filter((run) => typeof run === "string"))] : [],
    weightedTargets: normalizeWeightedTargets(userSelectedNumbers, snapshot.weightedTargets),
    trendLookback: clampIntegerOrFallback(snapshot.trendLookback, 1, 52, DEFAULT_TREND_LOOKBACK),
    trendThreshold: Math.max(0, Math.min(1, finiteNumber(snapshot.trendThreshold, DEFAULT_TREND_THRESHOLD))),
    allowedTrendRatios: normalizeTrendRatios(snapshot.allowedTrendRatios),
    rankingWeights: {
      oga: Math.max(0, finiteNumber(snapshot.rankingWeights?.oga, 0.7)),
      selHitsEnabled: !!snapshot.rankingWeights?.selHitsEnabled,
      sel: Math.max(0, finiteNumber(snapshot.rankingWeights?.sel, 0.2)),
      recentHitsEnabled: !!snapshot.rankingWeights?.recentHitsEnabled,
      recent: Math.max(0, finiteNumber(snapshot.rankingWeights?.recent, 0.1)),
      selBonusThreshold: Math.max(0, Math.floor(finiteNumber(snapshot.rankingWeights?.selBonusThreshold, 3))),
      selBonusWeight: Math.max(0, finiteNumber(snapshot.rankingWeights?.selBonusWeight, 0)),
    },
    acceptanceNeedsEnabled: !!snapshot.acceptanceNeedsEnabled,
    acceptanceNeedsCounts: normalizeMonthlyCounts(snapshot.acceptanceNeedsCounts),
    acceptanceNeedsHardExclude: !!snapshot.acceptanceNeedsHardExclude,
    bucketCoveragePlannerEnabled: !!snapshot.bucketCoveragePlannerEnabled,
    bucketCoveragePlannerIgnoreUndrawn: snapshot.bucketCoveragePlannerIgnoreUndrawn !== false,
    mainZeroSetMode: normalizeMainDigitCountMode(snapshot.mainZeroSetMode),
    mainOneSetMode: normalizeMainDigitCountMode(snapshot.mainOneSetMode),
    mainTwoSetMode: normalizeMainDigitCountMode(snapshot.mainTwoSetMode),
    mainThreeSetMode: normalizeMainDigitCountMode(snapshot.mainThreeSetMode),
    mainFourSetMode: normalizeMainDigitCountMode(snapshot.mainFourSetMode),
    mainFiveSetMode: normalizeMainDigitCountMode(snapshot.mainFiveSetMode),
    mainSixSetMode: normalizeMainDigitCountMode(snapshot.mainSixSetMode),
    mainSevenSetMode: normalizeMainDigitCountMode(snapshot.mainSevenSetMode),
    mainEightSetMode: normalizeMainDigitCountMode(snapshot.mainEightSetMode),
    mainNineSetMode: normalizeMainDigitCountMode(snapshot.mainNineSetMode),
    hotColdForcedNumbers: normalizeWeightedTargetNumbers(snapshot.hotColdForcedNumbers),
    hotColdExcludedNumbers: normalizeWeightedTargetNumbers(snapshot.hotColdExcludedNumbers),
    droughtBreakSelectedNumbers: normalizeWeightedTargetNumbers(snapshot.droughtBreakSelectedNumbers).slice(0, 3),
    pasteWeightedForcedNumbers: normalizeWeightedTargetNumbers(snapshot.pasteWeightedForcedNumbers),
    signalConfluenceForcedNumbers: normalizeWeightedTargetNumbers(snapshot.signalConfluenceForcedNumbers),
    previousNeighbourConstraintNumbers: normalizeWeightedTargetNumbers(snapshot.previousNeighbourConstraintNumbers).slice(0, 8),
    previousNeighbourCountRequirementEnabled: snapshot.previousNeighbourCountRequirementEnabled === true,
    forceUserSelectedNumbers: snapshot.forceUserSelectedNumbers === true,
    latestNeighbourSupportEnabled: !!snapshot.latestNeighbourSupportEnabled,
    latestNeighbourSupportMode: snapshot.latestNeighbourSupportMode === "pm1pm2" ? "pm1pm2" : "pm1",
    latestNeighbourCountSettings: normalizeLatestNeighbourCountSettings(snapshot.latestNeighbourCountSettings),
    suppExcludedNumbers: normalizeWeightedTargetNumbers(snapshot.suppExcludedNumbers),
    latestNeighbourProfileQuotasEnabled: !!snapshot.latestNeighbourProfileQuotasEnabled,
    latestNeighbourCountScope: snapshot.latestNeighbourCountScope === "all8" ? "all8" : "mains",
    strictDroughtQuotaMode: snapshot.strictDroughtQuotaMode === "manual" || snapshot.strictDroughtQuotaMode === "advised"
      ? snapshot.strictDroughtQuotaMode
      : "off",
    strictDroughtQuotaManualMin: clampInteger(snapshot.strictDroughtQuotaManualMin, 0, 8, 1),
    empiricalDroughtQuotaMode: snapshot.empiricalDroughtQuotaMode === "manual" || snapshot.empiricalDroughtQuotaMode === "advised"
      ? snapshot.empiricalDroughtQuotaMode
      : "off",
    empiricalDroughtQuotaManualMin: clampInteger(snapshot.empiricalDroughtQuotaManualMin, 0, 8, 1),
    maxLastDrawMatchesEnabled: !!snapshot.maxLastDrawMatchesEnabled,
    maxLastDrawMatchesValue: clampInteger(snapshot.maxLastDrawMatchesValue, 0, 8, DEFAULT_LAST_DRAW_MATCH_CAP),
    numCandidates: clampInteger(snapshot.numCandidates, 1, 1000, DEFAULT_NUM_CANDIDATES),
    batchSize: clampInteger(snapshot.batchSize, 1, 100000, DEFAULT_BATCH_SIZE),
    batchSessionRuns: clampInteger(snapshot.batchSessionRuns, 1, 200, DEFAULT_BATCH_SESSION_RUNS),
    octagonalTop: clampInteger(snapshot.octagonalTop, 1, 45, DEFAULT_OCTAGONAL_TOP),
    probOverlay: normalizeProbabilityOverlay(snapshot.probOverlay),
    batesParams: normalizeBatesParameters(snapshot.batesParams),
    monthlyConstructiveEnabled: !!snapshot.monthlyConstructiveEnabled,
    monthlyOriginControls: { enabled: snapshot.monthlyOriginControls?.enabled === true,
      targetMode: normalizeMonthlyOriginTargetMode(snapshot.monthlyOriginControls?.targetMode),
      scope: ["all", 12, 13, 14].includes(snapshot.monthlyOriginControls?.scope ?? "target") ? snapshot.monthlyOriginControls!.scope : "target" },
    mrbEnabled: !!snapshot.mrbEnabled,
    mrbIncludeSupp: snapshot.mrbIncludeSupp ?? true,
    mrbBucketBoosts: normalizeMRBBoosts(snapshot.mrbBucketBoosts),
    repeatedTerminalFamiliesEnabled: !!snapshot.repeatedTerminalFamiliesEnabled,
    repeatedTerminalFamiliesMode,
    repeatedTerminalFamiliesCount: clampInteger(
      snapshot.repeatedTerminalFamiliesCount,
      0,
      repeatedTerminalDigitFamilyMaxForScope(repeatedTerminalFamiliesScope),
      1,
    ),
    repeatedTerminalFamiliesScope,
    scoringGenerationInfluence: snapshot.scoringGenerationInfluence === "light" || snapshot.scoringGenerationInfluence === "normal" || snapshot.scoringGenerationInfluence === "strong"
      ? snapshot.scoringGenerationInfluence
      : "off",
    droughtEvidenceGovernorMode: normalizeDroughtEvidenceGovernorMode(snapshot.droughtEvidenceGovernorMode),
    droughtEvidenceGovernorSettings: normalizeDroughtEvidenceGovernorSettings(snapshot.droughtEvidenceGovernorSettings),
    monthlyBucketTransitionGovernorMode: normalizeMonthlyBucketTransitionGovernorMode(snapshot.monthlyBucketTransitionGovernorMode),
    drawBucketPatternInfluenceEnabled: !!snapshot.drawBucketPatternInfluenceEnabled,
    d1TerminalMomentumSgiEnabled: !!snapshot.d1TerminalMomentumSgiEnabled,
    d1TerminalMomentumInternalStrength: snapshot.d1TerminalMomentumInternalStrength === "light" || snapshot.d1TerminalMomentumInternalStrength === "normal" || snapshot.d1TerminalMomentumInternalStrength === "strong"
      ? snapshot.d1TerminalMomentumInternalStrength
      : "off",
    d1TerminalMomentumStageMode: snapshot.d1TerminalMomentumStageMode === "early-unique" || snapshot.d1TerminalMomentumStageMode === "terminal-momentum" || snapshot.d1TerminalMomentumStageMode === "closed-review"
      ? snapshot.d1TerminalMomentumStageMode
      : "unavailable",
    d1TerminalMomentumActiveDigits: Array.from(new Set((snapshot.d1TerminalMomentumActiveDigits ?? [])
      .map((value) => Number(value))
      .filter((value) => Number.isInteger(value) && value >= 0 && value <= 9)))
      .sort((left, right) => left - right),
    dgaHeatmapView: snapshot.dgaHeatmapView === "monthlyBucketState" ? "monthlyBucketState" : "temperature",
    tempMetric: normalizeTemperatureMetricMode(snapshot.tempMetric),
    monthlyBucketTemperatureOverlayMode: normalizeTemperatureOverlayMode(snapshot.monthlyBucketTemperatureOverlayMode),
    monthlyBucketTemperatureMetric: normalizeTemperatureMetricMode(snapshot.monthlyBucketTemperatureMetric, "recency"),
    showHeatmapLetters: !!snapshot.showHeatmapLetters,
    showHeatmapHoverLabels: snapshot.showHeatmapHoverLabels ?? true,
    showMbsHoverSparkline: snapshot.showMbsHoverSparkline ?? true,
    pickSixSource: normalizePickSixSource(snapshot.pickSixSource),
    pickSixManual: normalizePickSixManual(snapshot.pickSixManual),
  };

  if (Array.isArray(snapshot.favoritePanelIds)) {
    normalized.favoritePanelIds = normalizeFavoritePanelIds(snapshot.favoritePanelIds);
  }

  return normalized;
}

function uid(): UUID {
  // Simple unique ID
  return "p_" + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function listPresets(): AppPreset[] {
  try {
    const s = localStorage.getItem(KEY);
    if (!s) return [];
    const arr = JSON.parse(s);
    if (!Array.isArray(arr)) return [];
    return arr as AppPreset[];
  } catch {
    return [];
  }
}

export function saveNewPreset(name: string, snapshot: AppPresetSnapshot): AppPreset {
  const now = new Date().toISOString();
  const preset: AppPreset = {
    id: uid(),
    name,
    version: 1,
    createdAt: now,
    updatedAt: now,
    state: normalizeAppPresetSnapshot(snapshot),
  };
  const all = listPresets();
  all.push(preset);
  localStorage.setItem(KEY, JSON.stringify(all));
  return preset;
}

export function updatePreset(id: UUID, snapshot: AppPresetSnapshot, name?: string): AppPreset | null {
  const all = listPresets();
  const idx = all.findIndex(p => p.id === id);
  if (idx === -1) return null;
  all[idx] = {
    ...all[idx],
    name: name ?? all[idx].name,
    updatedAt: new Date().toISOString(),
    state: normalizeAppPresetSnapshot(snapshot),
  };
  localStorage.setItem(KEY, JSON.stringify(all));
  return all[idx];
}

export function deletePreset(id: UUID): boolean {
  const all = listPresets();
  const next = all.filter(p => p.id !== id);
  localStorage.setItem(KEY, JSON.stringify(next));
  return next.length !== all.length;
}

export function getPreset(id: UUID): AppPreset | null {
  return listPresets().find(p => p.id === id) ?? null;
}

export function exportPresetJSON(id: UUID): string | null {
  const p = getPreset(id);
  if (!p) return null;
  return JSON.stringify(p, null, 2);
}

export function importPresetJSON(json: string): AppPreset | null {
  try {
    const p = JSON.parse(json) as AppPreset;
    if (!p || !p.state || !p.name) return null;
    // Save as new copy with a new id/timestamps/version
    const now = new Date().toISOString();
    const imported: AppPreset = {
      id: uid(),
      name: p.name + " (import)",
      version: 1,
      createdAt: now,
      updatedAt: now,
      state: normalizeAppPresetSnapshot(p.state),
    };
    const all = listPresets();
    all.push(imported);
    localStorage.setItem(KEY, JSON.stringify(all));
    return imported;
  } catch {
    return null;
  }
}
