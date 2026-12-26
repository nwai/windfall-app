import { CandidateSet, Draw, Knobs } from "./types";
import { groupKeys, groupKeyForNumber, type GroupMode } from "./lib/numberGroupBias";
import { describeDrawRuleFailure } from "./lib/windfallDrawRule";
import {
  buildMonthlyBucketQuotaRule, drawMeetsMonthlyQuotas, monthlyQuotaShortfalls,
  monthlyQuotasSatisfiable,
} from "./lib/monthlyBucketQuotas";
import {
  CompositionQuotaCollector, buildTerminalShapeQuotas, compositionFeasibleCount,
  terminalRepetitionShape, terminalShapeSelectionError, applyCompositionQuotas,
  type TerminalShapeQuotaOptions,
} from "./lib/terminalShapeQuotas";
import { buildTerminalRunQuotas, selectedMaximalRuns, satisfiesTerminalRunRule, terminalRunSelectionError, terminalRunAvailabilityError, type TerminalRunRuleOptions } from "./lib/terminalDigitRuns";
import { matchesSelectedTerminalRule, matchesSelectedTerminalVector, selectedTerminalRuleError, selectedTerminalRuleSummary, type SelectedTerminalRule } from "./lib/selectedTerminalRule";
import { RunCompositionQuotaCollector } from "./lib/terminalRunQuotas";
import { normalizeMainDigitCountRule, violatesMainDigitCountRule, formatMainDigitCountRule, type MainDigitConstraintOptions } from "./lib/endingDigitRules";
import { lastDrawBiasMultiplier } from "./lib/settingsTransparency";
import { countCandidateWindowPatternMatches } from "./lib/windowPatternMatching";
import { buildOgaDecileGate, ogaDecileAcceptance, ogaForecastBiasSummary, type OgaForecastBiasOptions } from "./lib/ogaDecileAcceptance";
import { entropy, precomputeHistoryBitmasks, minHammingBit, maxJaccardBit, toBitmask } from "./analytics";
import { getSDE1FilteredPool } from "./sde1";
import { getHC3OverlapNumbers, getMostRecentDraw } from "./lib/recentDraws";
import { computeOGA, DEFAULT_OGA_SPOKES, getOGAPercentile } from "./utils/oga";
import {
  countSingleDigitNumbers,
  deriveDigitWidthTargets,
  formatDigitWidthScopeLabel,
  type DigitWidthConstraintConfig,
} from "./lib/digitWidthConstraint";
import { scoreMonthEndCarryOverCandidate } from "./lib/monthEndCarryOver";
import { MONTHLY_BUCKET_KEYS, type MonthlyBucketKey, type MonthlyBucketSets } from "./lib/monthlyDrawSummary";
import { weightedSampleWithoutReplacement } from "./lib/weightedSample";
import { terminalDigitBoostTrace, terminalDigitSelectionFactor, type TerminalDigitSelectionBoost } from "./lib/terminalDigitSelectionBoost";
import {
  analyzeBucketCoveragePlanner,
  buildBucketCoverageGenerationPlan,
  formatBucketCoveragePlannerTrace,
} from "./lib/monthlyBucketCoveragePlanner";
import {
  buildOddEvenRatioQuotas,
  summarizeOddEvenRatios,
  type OddEvenRatioOption,
  type OddEvenRatioSummary,
} from "./lib/oddEvenRatios";
import {
  scoreCandidateWithScoringProfile,
  scoringInfluenceMultiplier,
  type ScoringGenerationProfile,
} from "./lib/scoringGenerationInfluence";
import {
  d1TerminalMomentumMultiplier,
  scoreD1TerminalMomentumCandidate,
  type D1TerminalMomentumGenerationProfile,
} from "./lib/d1TerminalMomentumInfluence";
import {
  droughtEvidenceGovernorMultiplier,
  type DroughtEvidenceGovernorProfile,
} from "./lib/droughtEvidenceGovernor";
import {
  monthlyBucketTransitionGovernorMultiplier,
  type MonthlyBucketTransitionGovernorProfile,
} from "./lib/monthlyBucketTransitionGovernor";
import {
  analyzeLatestNeighbourSupport,
  candidateSatisfiesLatestNeighbourSupport,
  latestNeighbourSupportTraceTag,
  type LatestNeighbourSupportOptions,
} from "./lib/latestNeighbourSupport";
import { buildLatestNeighbourExactCountPlan, formatLatestNeighbourExactCounts } from "./lib/latestNeighbourExactCounts";
import { buildOddEvenRatioFeasibility } from "./lib/oddEvenRatioFeasibility";
import {
  buildNeighbourProfileCloud,
  buildNeighbourProfileQuotaPlan,
  neighbourProfileCloudTargets,
  nextNeighbourProfileTarget,
  NEIGHBOUR_PROFILE_ENTRY_SIZE,
  neighbourProfileForNumbers,
  neighbourProfileKey,
  neighbourProfileNumbersForScope,
  neighbourProfileScopeLabel,
  summarizeNeighbourProfileQuotas,
  type NeighbourProfileCountScope,
} from "./lib/latestNeighbourProfileQuotas";
import {
  formatRepeatedTerminalDigitFamilyRule,
  normalizeRepeatedTerminalDigitFamilyRule,
  summarizeRepeatedTerminalDigitFamilies,
  violatesRepeatedTerminalDigitFamilyRule,
  type RepeatedTerminalDigitFamilyOptions,
} from "./lib/repeatedTerminalDigitFamilies";
export {
  applyOddEvenRatioQuotas,
  buildOddEvenRatioActiveShares,
  buildOddEvenRatioQuotas,
  candidateOddEvenRatio,
  summarizeOddEvenRatios,
} from "./lib/oddEvenRatios";
export type {
  OddEvenRatioOption as GenerateCandidateRatioOption,
  OddEvenRatioSummary as GenerateCandidateRatioSummary,
} from "./lib/oddEvenRatios";

/** Trend classification union (avoid missing type) */
export type TrendClass = 'UP' | 'DOWN' | 'FLAT';

export interface DroughtQuotaGenerationOptions {
  enabled?: boolean;
  minCount?: number;
  shortlist?: number[];
  rankMultipliers?: Record<number, number>;
  sourceLabel?: string;
}

export interface StrictDroughtQuotaGenerationOptions extends DroughtQuotaGenerationOptions {}
export interface EmpiricalDroughtQuotaGenerationOptions extends DroughtQuotaGenerationOptions {}

export interface GenerateCandidatesResult {
  candidates: CandidateSet[];
  ratioSummary: OddEvenRatioSummary;
  quotaWarning?: string;
  rejectionStats: {
    entropy: number;
    hamming: number;
    jaccard: number;
    oddEven: number;
    tricky: number;
    minRecent: number;
    maxLastDraw: number;
    recentBias: number;
    repeatUnion: number;
    latestNeighbourSupport: number;
    latestNeighbourProfile: number;
    suppExcluded: number;
    strictDroughtQuota: number;
    empiricalDroughtQuota: number;
    trendRatio: number;
    sumRange: number;
    patternConstraint: number;
    ogaBias: number;
    div5: number;
    mainZeroSet: number;
    mainFiveSet: number;
    mainOneSet: number;
    mainTwoSet: number;
    mainThreeSet: number;
    mainFourSet: number;
    mainSixSet: number;
    mainSevenSet: number;
    mainEightSet: number;
    mainNineSet: number;
    digitWidth: number;
    /** Rejected because the played six exceeded the Acceptance Needs caps. */
    monthlyCaps: number;
    repeatedTerminalFamilies: number;
    terminalShapes?: number;
    terminalRuns?: number;
    exclusions: number;
    totalAttempts: number;
    accepted: number;
  };
}

export type GenerateCandidatesProgressSetter = (result: GenerateCandidatesResult) => void;

/** An audit-only caller can test fixed sampling weights without enabling a live control. */
export interface GeneratorSamplingAuditOptions {
  label: string;
  numberMultipliers: Record<number, number>;
}

type MainDecadeBiases = Partial<Record<'decade0x' | 'decade1x' | 'decade2x' | 'decade3x' | 'decade4x', number>>;
/**
 * The mode travels with the values, so the generator cannot apply two granularities at
 * once even if a caller sent both sets. Exclusivity is structural here, not a convention
 * the UI is trusted to keep.
 */
type MainGroupBiasOptions = {
  mode: GroupMode;
  biases?: Partial<Record<string, number>>;
};

const DEBUG = false;
const MONTHLY_SELECTED_NUMBER_BIAS_REPEATS = 3;

/**
 * Generate candidate draw sets with layered rejection filters.
 */
export function generateCandidates(
  num: number,
  history: Draw[],
  knobs: Knobs,
  traceSetter: (msg: string) => void,
  excludedNumbers: number[],
  selectedOddEvenRatios: string[],
  useTrickyRule: boolean,
  minOGAPercentile: number,
  pastOGAScores: number[],
  forcedNumbers: number[],
  selectedNumbersForBoost: number[],
  selectedBoostOptions: { enabled?: boolean; factor?: number } | undefined,
  entropyThreshold: number,
  hammingThreshold: number,
  jaccardThreshold: number,
  lambda: number,
  ratioOptions?: OddEvenRatioOption[],
  minRecentMatches: number = 0,
  recentMatchBias: number = 0,
  repeatWindowSizeW: number = 0,
  minFromRecentUnionM: number = 0,
  trendMap?: Map<number, TrendClass>,
  allowedTrendRatios?: string[],
  // NEW: optional sum filter
  sumFilter?: { enabled?: boolean; min?: number; max?: number; includeSupp?: boolean },
  // NEW: optional pattern constraints (low/high/odd/even + sum tolerance)
  patternOptions?: {
    constraints?: { low: number; high: number; odd: number; even: number; sum: number }[];
    mode?: 'boost' | 'restrict';
    boostFactor?: number;
    sumTolerance?: number;  // default 0 means exact sum
  },
  // NEW: OGA forecast bias options
  ogaBiasOptions?: OgaForecastBiasOptions,
  // NEW: divisible-by-5 constraint options
  div5Options?: {
    /** Maximum count allowed in the 6 main numbers only; undefined = off */
    maxMainCount?: number;
  },
  mainZeroOptions?: MainDigitConstraintOptions,
  mainFiveOptions?: MainDigitConstraintOptions,
  mainOneOptions?: MainDigitConstraintOptions,
  mainTwoOptions?: MainDigitConstraintOptions,
  mainThreeOptions?: MainDigitConstraintOptions,
  mainFourOptions?: MainDigitConstraintOptions,
  mainSixOptions?: MainDigitConstraintOptions,
  mainSevenOptions?: MainDigitConstraintOptions,
  mainEightOptions?: MainDigitConstraintOptions,
  mainNineOptions?: MainDigitConstraintOptions,
  digitWidthConstraint?: DigitWidthConstraintConfig,
  // NEW: constructive monthly bucket fill (from latest month buckets)
  monthlyBucketOptions?: {
    /**
     * "entry" (default): the counts are caps on the six numbers played, and the fill never
     * touches the supplementary slots. "draw": the counts describe a whole eight-number draw and
     * are filled across all eight slots, which is what the Monthly Origin replay needs.
     */
    fillScope?: "entry" | "draw";
    constraints: { undrawn: number; times1: number; times2: number; times3: number; times4: number; times5: number; times6: number; times7: number; times8: number };
    buckets: { undrawn: Set<number>; times1: Set<number>; times2: Set<number>; times3: Set<number>; times4: Set<number>; times5: Set<number>; times6: Set<number>; times7: Set<number>; times8: Set<number> };
    allowShortfall?: boolean;
    /** When true, exclude undrawn numbers and boost drawn numbers' weights */
    boostPenalize?: boolean;
    selectedNumbersByBucket?: { undrawn: number[]; times1: number[]; times2: number[]; times3: number[]; times4: number[]; times5: number[]; times6: number[]; times7: number[]; times8: number[] };
    selectedNumberBiasEnabled?: boolean;
    bucketCoveragePlanner?: {
      enabled?: boolean;
      ignoredBucketKeys?: MonthlyBucketKey[];
      maxFullCoverage?: number;
      maxSampledCoverage?: number;
    };
  },
  attemptMultiplier?: number,
  ogaSpokeCount?: number,
  /** When set, reject candidates with more than this many numbers matching the last draw. */
  maxLastDrawMatches?: number,
  /** Per-number boost weights from monthly repeat bias (once-drawn numbers get boosted). */
  monthlyRepeatBiasWeights?: Record<number, number>,
  mainDecadeBiases?: MainDecadeBiases,
  /** Per-number month-end carry-over weighting for active early-month candidates. */
  monthEndCarryOverWeights?: Record<number, number>,
  /** Optional diagnostic scoring profile used as evidence weighting during construction. */
  scoringGenerationProfile?: ScoringGenerationProfile,
  /** User-enabled D1 terminal momentum soft generation influence. */
  d1TerminalMomentumProfile?: D1TerminalMomentumGenerationProfile,
  /** Optional progress callback used by the worker to expose accepted partial results. */
  progressSetter?: GenerateCandidatesProgressSetter,
  /** Default-off latest-draw neighbour support: minimum one or separate exact counts. */
  latestNeighbourSupportOptions?: LatestNeighbourSupportOptions,
  /** Default-off strict drought-break shortlist quota, optionally advised by SDSR. */
  strictDroughtQuotaOptions?: StrictDroughtQuotaGenerationOptions,
  /** Default-off empirical drought-hazard shortlist quota. */
  empiricalDroughtQuotaOptions?: EmpiricalDroughtQuotaGenerationOptions,
  /** Default-off Auto or Manual drought weighting. Soft boost only; never a hard quota. */
  droughtEvidenceGovernorProfile?: DroughtEvidenceGovernorProfile,
  /** Default-off Auto or manual monthly bucket transition weighting. Soft boost only; never a hard quota. */
  monthlyBucketTransitionGovernorProfile?: MonthlyBucketTransitionGovernorProfile,
  /** Default-off hard rule for repeated terminal digit families. */
  repeatedTerminalDigitFamiliesOptions?: RepeatedTerminalDigitFamilyOptions,
  rng: () => number = Math.random,
  terminalShapeQuotaOptions?: TerminalShapeQuotaOptions,
  terminalRunRuleOptions?: TerminalRunRuleOptions,
  samplingAuditOptions?: GeneratorSamplingAuditOptions,
  selectedTerminalRule?: SelectedTerminalRule,
  terminalDigitBoost?: TerminalDigitSelectionBoost,
  /**
   * Numbers the user has barred from the two supplementary slots only. They remain fully
   * available to the played six. Manual only, never applied automatically: a number's chance of
   * being drawn as a supplementary is 2/45 in every draw whatever it did earlier, so the app
   * makes no claim here and simply honours the setting.
   */
  suppExcludedNumbers?: readonly number[],
  /**
   * Default-off signed weighting across five equal groups of nine. Same scale and the same
   * soft-weight mechanism as the decade bias above; equal group sizes mean a setting means
   * the same thing in every group, which is not true of decades.
   */
  mainGroupBiases?: MainGroupBiasOptions,
): GenerateCandidatesResult {
  if (terminalDigitBoost) traceSetter(terminalDigitBoostTrace("Main generator", terminalDigitBoost, "sampling weight for eligible mains and supps"));

  if (DEBUG) {
    console.log('[generateCandidates] args snapshot', {
      num,
      excludedNumbers,
      forcedNumbers,
      selectedOddEvenRatios,
      useTrickyRule,
      minRecentMatches,
      recentMatchBias,
      repeatWindowSizeW,
      minFromRecentUnionM,
      hasTrendMap: !!trendMap,
      allowedTrendRatios,
      sumFilter,
      patternOptions
    });
  }

  let candidates: CandidateSet[] = [];
  const seenKeys = new Set<string>();
  let attempts = 0;
  const oddEvenQuotas = selectedOddEvenRatios.length > 0
    ? buildOddEvenRatioQuotas(num, selectedOddEvenRatios, ratioOptions)
    : {};
  const oddEvenQuotaCounts: Record<string, number> = {};
  const shapeQuotas = terminalShapeQuotaOptions?.enabled ? buildTerminalShapeQuotas(num, terminalShapeQuotaOptions) : {};
  const runAllocation = terminalRunRuleOptions?.enabled && terminalRunRuleOptions.mode === "allocation";
  const runQuotas = runAllocation ? buildTerminalRunQuotas(num, terminalRunRuleOptions) : {};
  const compositionCollector = runAllocation
    ? new RunCompositionQuotaCollector<CandidateSet>(num, oddEvenQuotas, shapeQuotas, runQuotas, terminalRunRuleOptions)
    : terminalShapeQuotaOptions?.enabled
    ? new CompositionQuotaCollector<CandidateSet>(num, oddEvenQuotas, shapeQuotas) : null;
  const acceptedCount = () => compositionCollector?.size ?? candidates.length;

  const selectedBoostSet = new Set<number>((selectedNumbersForBoost ?? []).filter(n => n >= 1 && n <= 45));
  const boostFactorRaw = selectedBoostOptions?.factor ?? 1;
  const boostFactor = Math.max(1, Number.isFinite(boostFactorRaw) ? boostFactorRaw : 1);
  const boostEnabled = !!selectedBoostOptions?.enabled && boostFactor > 1 && selectedBoostSet.size > 0;
  const spokeCount = Math.max(1, Math.floor(ogaSpokeCount ?? DEFAULT_OGA_SPOKES));
  const finitePastOGAScores = (pastOGAScores ?? []).filter(Number.isFinite);
  const normalizedMinOGAPercentile = Math.max(0, Math.min(100, Number.isFinite(minOGAPercentile) ? minOGAPercentile : 0));
  const minOGAFloorEnabled = normalizedMinOGAPercentile > 0 && finitePastOGAScores.length > 0;
  if (minOGAFloorEnabled) {
    traceSetter(
      `[TRACE] OGA percentile floor enabled: minimum=${normalizedMinOGAPercentile.toFixed(1)}% reference=${finitePastOGAScores.length} scores`
    );
  }

  const stats = {
    entropy: 0,
    hamming: 0,
    jaccard: 0,
    oddEven: 0,
    tricky: 0,
    minRecent: 0,
    maxLastDraw: 0,
    recentBias: 0,
    repeatUnion: 0,
    latestNeighbourSupport: 0,
    latestNeighbourProfile: 0,
    suppExcluded: 0,
    strictDroughtQuota: 0,
    empiricalDroughtQuota: 0,
    trendRatio: 0,
    sumRange: 0,
    patternConstraint: 0,
    ogaBias: 0,
    div5: 0,
    mainZeroSet: 0,
    mainFiveSet: 0,
    mainOneSet: 0,
    mainTwoSet: 0,
    mainThreeSet: 0,
    mainFourSet: 0,
    mainSixSet: 0,
    mainSevenSet: 0,
    mainEightSet: 0,
    mainNineSet: 0,
    digitWidth: 0,
    monthlyCaps: 0,
    drawRule: 0,
    repeatedTerminalFamilies: 0,
    terminalShapes: 0,
    terminalRuns: 0,
    exclusions: 0,
    totalAttempts: 0,
    accepted: 0
  };

  let lastProgressAt = 0;
  let lastProgressAccepted = 0;
  const buildResultSnapshot = (): GenerateCandidatesResult => {
    if (compositionCollector) candidates = compositionCollector.values();
    stats.totalAttempts = attempts;
    stats.accepted = candidates.length;
    const acceptedCandidates = candidates.slice(0, num);
    return {
      candidates: acceptedCandidates,
      ratioSummary: summarizeOddEvenRatios(
        acceptedCandidates,
        num,
        attempts,
        selectedOddEvenRatios.length > 0 ? oddEvenQuotas : undefined
      ),
      rejectionStats: { ...stats },
    };
  };
  const maybeEmitProgress = (force = false) => {
    if (!progressSetter || acceptedCount() === 0) return;
    const now = Date.now();
    const acceptedSinceLast = acceptedCount() - lastProgressAccepted;
    if (!force && acceptedCount() !== 1 && now - lastProgressAt < 500
      && (compositionCollector || acceptedSinceLast < 25)) return;
    progressSetter(buildResultSnapshot());
    lastProgressAt = now;
    lastProgressAccepted = candidates.length;
  };

  const warnings: string[] = [];
  const blocked = (message: string): GenerateCandidatesResult => {
    traceSetter(`[TRACE] Generation blocked: ${message}. Requested constraints were not relaxed.`);
    return { ...buildResultSnapshot(), quotaWarning: `${message}. Requested constraints were not relaxed.` };
  };
  const selectedTerminalError = selectedTerminalRuleError(selectedTerminalRule);
  if (selectedTerminalError) return blocked(selectedTerminalError);
  if (selectedTerminalRule) traceSetter(`[TRACE] Selected terminal rules: ${selectedTerminalRuleSummary(selectedTerminalRule)}.`);
  if (samplingAuditOptions) {
    if (Object.keys(samplingAuditOptions.numberMultipliers).length !== 45 || Array.from({ length: 45 }, (_, i) => samplingAuditOptions.numberMultipliers[i + 1])
      .some(weight => !Number.isFinite(weight) || weight <= 0)) return blocked("Sampling audit requires 45 finite, positive multipliers; no neutral fallback was substituted");
    traceSetter(`[TRACE] ${samplingAuditOptions.label}: audit-only sampling multipliers active before hard filters; not a calibrated next-draw probability.`);
  }
  const ogaDecileGate = buildOgaDecileGate(ogaBiasOptions);
  if (ogaBiasOptions?.enabled && ogaDecileGate.error) return blocked(ogaDecileGate.error);
  const ogaDecileChecks = { unselectedOrZero: 0, weightedRejects: 0, passed: 0 };
  if (ogaBiasOptions?.enabled) {
    traceSetter(`[TRACE] OGA acceptance bias: ${ogaForecastBiasSummary(ogaBiasOptions)}; reference ${ogaBiasOptions.baselineLabel ?? "active generation history"}; evidence ${ogaBiasOptions.evidenceDrawCount ?? "not supplied"}. Band weights control algorithm acceptance, not candidate quotas or draw probabilities.`);
    if (ogaDecileGate.selected) traceSetter(`[TRACE] OGA exact decile cutoffs: ${JSON.stringify(ogaDecileGate.thresholds)}; cutoff ties belong to the lower interval.`);
  }
  const hasSplitFiveBucketConstraint = normalizeMainDigitCountRule(mainZeroOptions) !== null || normalizeMainDigitCountRule(mainFiveOptions) !== null;
  const repeatedTerminalDigitFamilyRule = normalizeRepeatedTerminalDigitFamilyRule(repeatedTerminalDigitFamiliesOptions);
  if (terminalShapeQuotaOptions?.enabled) {
    const error = terminalShapeSelectionError(terminalShapeQuotaOptions);
    if (error) return blocked(error);
  }
  if (terminalRunRuleOptions?.enabled) {
    const error = terminalRunSelectionError(terminalRunRuleOptions);
    if (error) return blocked(error);
  }
  const clampMainDigitBoost = (boost: number | undefined): number => {
    const numericBoost = typeof boost === "number" ? boost : Number(boost);
    return Math.max(0, Math.min(5, Number.isFinite(numericBoost) ? numericBoost : 0));
  };
  const clampSignedDecadeBias = (bias: number | undefined): number => {
    const numericBias = typeof bias === "number" ? bias : Number(bias);
    return Math.max(-5, Math.min(5, Number.isFinite(numericBias) ? numericBias : 0));
  };
  const normalizeMainDigitBoosts = (options?: MainDigitConstraintOptions) => {
    const legacyBoost = clampMainDigitBoost(options?.boost);
    const singleDigitBoost = options?.singleDigitBoost === undefined
      ? legacyBoost
      : clampMainDigitBoost(options.singleDigitBoost);
    const twoDigitBoost = options?.twoDigitBoost === undefined
      ? legacyBoost
      : clampMainDigitBoost(options.twoDigitBoost);
    return { singleDigitBoost, twoDigitBoost };
  };
  const mainDigitBoosts: Record<number, { singleDigitBoost: number; twoDigitBoost: number }> = {
    0: normalizeMainDigitBoosts(mainZeroOptions),
    1: normalizeMainDigitBoosts(mainOneOptions),
    2: normalizeMainDigitBoosts(mainTwoOptions),
    3: normalizeMainDigitBoosts(mainThreeOptions),
    4: normalizeMainDigitBoosts(mainFourOptions),
    5: normalizeMainDigitBoosts(mainFiveOptions),
    6: normalizeMainDigitBoosts(mainSixOptions),
    7: normalizeMainDigitBoosts(mainSevenOptions),
    8: normalizeMainDigitBoosts(mainEightOptions),
    9: normalizeMainDigitBoosts(mainNineOptions),
  };
  const mainDigitBoostMultiplier = (n: number): number => {
    const boosts = mainDigitBoosts[n % 10] ?? { singleDigitBoost: 0, twoDigitBoost: 0 };
    const boost = n >= 1 && n <= 9 ? boosts.singleDigitBoost : boosts.twoDigitBoost;
    return boost > 0 ? 1 + boost * 0.5 : 1;
  };
  const hasActiveTerminalCoordinationRule = (options?: MainDigitConstraintOptions): boolean => (
    normalizeMainDigitCountRule(options) !== null ||
    clampMainDigitBoost(options?.boost) > 0 ||
    clampMainDigitBoost(options?.singleDigitBoost) > 0 ||
    clampMainDigitBoost(options?.twoDigitBoost) > 0
  );
  const normalizedMainDecadeBiases: Record<'decade0x' | 'decade1x' | 'decade2x' | 'decade3x' | 'decade4x', number> = {
    decade0x: clampSignedDecadeBias(mainDecadeBiases?.decade0x),
    decade1x: clampSignedDecadeBias(mainDecadeBiases?.decade1x),
    decade2x: clampSignedDecadeBias(mainDecadeBiases?.decade2x),
    decade3x: clampSignedDecadeBias(mainDecadeBiases?.decade3x),
    decade4x: clampSignedDecadeBias(mainDecadeBiases?.decade4x),
  };
  const groupBiasMode: GroupMode = mainGroupBiases?.mode === "fives" ? "fives" : "nines";
  const normalizedMainGroupBiases: Record<string, number> = Object.fromEntries(
    groupKeys(groupBiasMode).map((key) => [key, clampSignedDecadeBias(mainGroupBiases?.biases?.[key])]),
  );
  const getDecadeKey = (n: number): keyof typeof normalizedMainDecadeBiases => {
    if (n >= 1 && n <= 9) return 'decade0x';
    if (n >= 10 && n <= 19) return 'decade1x';
    if (n >= 20 && n <= 29) return 'decade2x';
    if (n >= 30 && n <= 39) return 'decade3x';
    return 'decade4x';
  };
  const signedBiasMultiplier = (bias: number): number => {
    if (bias > 0) return 1 + bias * 0.5;
    if (bias < 0) return 1 / (1 + Math.abs(bias) * 0.5);
    return 1;
  };
  const mainDecadeBiasMultiplier = (n: number): number => {
    const bias = normalizedMainDecadeBiases[getDecadeKey(n)] ?? 0;
    return signedBiasMultiplier(bias);
  };
  const mainGroupBiasMultiplier = (n: number): number => {
    const key = groupKeyForNumber(groupBiasMode, n);
    return signedBiasMultiplier(key ? normalizedMainGroupBiases[key] ?? 0 : 0);
  };

  // Configure sum filter defaults (keeps backwards compatibility when not provided)
  const sumCfg = {
    enabled: false,
    min: 0,
    max: 9999,
    includeSupp: true,
    ...(sumFilter || {})
  };

  // Build repeat-mode union (for minFromRecentUnionM)
  let recentUnion: Set<number> | null = null;
  if (repeatWindowSizeW > 0 && history.length > 0 && minFromRecentUnionM > 0) {
    const W = Math.min(repeatWindowSizeW, history.length);
    recentUnion = new Set<number>();
    const slice = history.slice(history.length - W);
    for (const d of slice) {
      [...d.main, ...d.supp].forEach(n => recentUnion!.add(n));
    }
    traceSetter(`[TRACE] Repeat-mode W=${W} unionSize=${recentUnion!.size}`);
  }

  // HC3 overlap (numbers that appear in both last two draws)
  let hc3Numbers: number[] = [];
  if (knobs.enableHC3 && history.length >= 2) {
    hc3Numbers = getHC3OverlapNumbers(history);
    traceSetter(`[TRACE] HC3 enabled: overlap with last two draws -> count=${hc3Numbers.length}${hc3Numbers.length > 0 ? ` [${hc3Numbers.join(", ")}]` : ""}`);
  }

  // SDE1 filtering (primary pool & SDE1 exclusions)
  let mainPool = Array.from({ length: 45 }, (_, i) => i + 1);
  let sde1ExcludedNumbers: number[] = [];
  if (knobs.enableSDE1) {
    const { pool, trace, excludedNumbers: sdeExcl } = getSDE1FilteredPool(history);
    mainPool = pool;
    sde1ExcludedNumbers = sdeExcl;
    traceSetter(`[TRACE] ${trace}`);
  }

  // Combine all exclusions (user + SDE1 + HC3)
  const fullExcludedNumbers = Array.from(
    new Set<number>([...excludedNumbers, ...sde1ExcludedNumbers, ...hc3Numbers])
  ).sort((a, b) => a - b);
  const fullExcludedSet = new Set(fullExcludedNumbers);

  // Trace combined exclusions
  const exclusionSources: string[] = [];
  if (excludedNumbers.length > 0) exclusionSources.push(`User=${excludedNumbers.length}`);
  if (sde1ExcludedNumbers.length > 0) exclusionSources.push(`SDE1=${sde1ExcludedNumbers.length}`);
  if (hc3Numbers.length > 0) exclusionSources.push(`HC3=${hc3Numbers.length}`);
  if (fullExcludedNumbers.length > 0) {
    traceSetter(`[TRACE] Combined exclusions: ${exclusionSources.join(" + ")} -> total=${fullExcludedNumbers.length} [${fullExcludedNumbers.join(", ")}]`);
  }

  // Filter mainPool accordingly
  mainPool = mainPool.filter(n => !fullExcludedSet.has(n));
  if (minFromRecentUnionM > 0 && (!recentUnion || [...recentUnion].filter(n => !fullExcludedSet.has(n)).length < minFromRecentUnionM)) {
    return blocked(`Newest-draw pool minimum ${minFromRecentUnionM} exceeds available eligible numbers`);
  }

  const strictDroughtQuotaRawMin = Math.max(
    0,
    Math.min(8, Math.floor(Number(strictDroughtQuotaOptions?.minCount ?? 0))),
  );
  const strictDroughtQuotaNumbers = Array.from(
    new Set((strictDroughtQuotaOptions?.shortlist ?? [])
      .map((number) => Math.round(Number(number)))
      .filter((number) => number >= 1 && number <= 45 && !fullExcludedSet.has(number)))
  );
  const strictDroughtQuotaMin = strictDroughtQuotaOptions?.enabled
    ? strictDroughtQuotaRawMin
    : 0;
  if (strictDroughtQuotaMin > strictDroughtQuotaNumbers.length) return blocked(`Strict drought minimum ${strictDroughtQuotaMin}, eligible ${strictDroughtQuotaNumbers.length}`);
  const strictDroughtQuotaActive = strictDroughtQuotaMin > 0 && strictDroughtQuotaNumbers.length > 0;
  const strictDroughtQuotaSet = new Set(strictDroughtQuotaNumbers);
  const strictDroughtQuotaMultiplier = (n: number): number => {
    if (!strictDroughtQuotaActive) return 1;
    const raw = strictDroughtQuotaOptions?.rankMultipliers?.[n] ?? 1;
    return Math.max(0.1, Math.min(4, Number.isFinite(raw) ? raw : 1));
  };
  if (strictDroughtQuotaOptions?.enabled) {
    if (strictDroughtQuotaRawMin > strictDroughtQuotaMin) {
      traceSetter(
        `[TRACE] Strict drought quota requested minimum ${strictDroughtQuotaRawMin}, effective minimum ${strictDroughtQuotaMin} after exclusions/current shortlist size.`
      );
    }
    if (strictDroughtQuotaActive) {
      traceSetter(
        `[TRACE] Strict drought quota active: minimum ${strictDroughtQuotaMin} from current shortlist ${strictDroughtQuotaNumbers.length}${strictDroughtQuotaOptions.sourceLabel ? ` (${strictDroughtQuotaOptions.sourceLabel})` : ""} [${strictDroughtQuotaNumbers.join(", ")}]`
      );
    } else {
      traceSetter("[TRACE] Strict drought quota enabled but inactive: no eligible shortlist numbers or quota is 0.");
    }
  }

  const empiricalDroughtQuotaRawMin = Math.max(
    0,
    Math.min(8, Math.floor(Number(empiricalDroughtQuotaOptions?.minCount ?? 0))),
  );
  const empiricalDroughtQuotaNumbers = Array.from(
    new Set((empiricalDroughtQuotaOptions?.shortlist ?? [])
      .map((number) => Math.round(Number(number)))
      .filter((number) => number >= 1 && number <= 45 && !fullExcludedSet.has(number)))
  );
  const empiricalDroughtQuotaMin = empiricalDroughtQuotaOptions?.enabled
    ? empiricalDroughtQuotaRawMin
    : 0;
  if (empiricalDroughtQuotaMin > empiricalDroughtQuotaNumbers.length) return blocked(`Empirical drought minimum ${empiricalDroughtQuotaMin}, eligible ${empiricalDroughtQuotaNumbers.length}`);
  const empiricalDroughtQuotaActive = empiricalDroughtQuotaMin > 0 && empiricalDroughtQuotaNumbers.length > 0;
  const empiricalDroughtQuotaSet = new Set(empiricalDroughtQuotaNumbers);
  const empiricalDroughtQuotaMultiplier = (n: number): number => {
    if (!empiricalDroughtQuotaActive) return 1;
    const raw = empiricalDroughtQuotaOptions?.rankMultipliers?.[n] ?? 1;
    return Math.max(0.1, Math.min(4, Number.isFinite(raw) ? raw : 1));
  };
  if (empiricalDroughtQuotaOptions?.enabled) {
    if (empiricalDroughtQuotaRawMin > empiricalDroughtQuotaMin) {
      traceSetter(
        `[TRACE] Empirical drought quota requested minimum ${empiricalDroughtQuotaRawMin}, effective minimum ${empiricalDroughtQuotaMin} after exclusions/current shortlist size.`
      );
    }
    if (empiricalDroughtQuotaActive) {
      traceSetter(
        `[TRACE] Empirical drought quota active: minimum ${empiricalDroughtQuotaMin} from current shortlist ${empiricalDroughtQuotaNumbers.length}${empiricalDroughtQuotaOptions.sourceLabel ? ` (${empiricalDroughtQuotaOptions.sourceLabel})` : ""} [${empiricalDroughtQuotaNumbers.join(", ")}]`
      );
    } else {
      traceSetter("[TRACE] Empirical drought quota enabled but inactive: no eligible shortlist numbers or quota is 0.");
    }
  }

  const latestNeighbourExactCounts = latestNeighbourSupportOptions?.enabled ? latestNeighbourSupportOptions.exactCounts : undefined;
  const latestNeighbourSupport = analyzeLatestNeighbourSupport(history, monthlyBucketOptions?.buckets, {
    ...latestNeighbourSupportOptions,
    supportBoostFactor: latestNeighbourExactCounts ? 1 : latestNeighbourSupportOptions?.supportBoostFactor,
    terminalRuleActive: {
      0: hasActiveTerminalCoordinationRule(mainZeroOptions),
      5: hasActiveTerminalCoordinationRule(mainFiveOptions),
    },
    excludedNumbers: fullExcludedNumbers,
  });
  const latestNeighbourSupportSet = new Set(latestNeighbourSupport.targetNumbers);
  const latestNeighbourTraceTag = latestNeighbourSupportTraceTag(latestNeighbourSupport.mode);
  if (latestNeighbourSupport.enabled) {
    traceSetter(`[TRACE] ${latestNeighbourSupport.traceSummary}`);
    for (const warning of latestNeighbourSupport.warnings) {
      traceSetter(`[TRACE] ${latestNeighbourTraceTag} warning: ${warning}`);
    }
  }

  // Which of a candidate's numbers the neighbour rules count. The played six by default: a
  // neighbour sitting in a supplementary slot is not on the line the user buys.
  const neighbourCountScope: NeighbourProfileCountScope = latestNeighbourSupportOptions?.countScope ?? "mains";
  // The cloud is always sourced from all eight of the latest draw's numbers, which were all
  // really drawn. Only the counting side is scoped.
  const neighbourProfileCloud = latestNeighbourSupport.latestDrawNumbers.length > 0
    ? buildNeighbourProfileCloud(latestNeighbourSupport.latestDrawNumbers)
    : null;
  // Exact counts name one profile; the distribution mode spreads across many. Both at once would
  // have the exact-count construction build eight-slot rows that the profile filter then rejects,
  // ending a run short for no stated reason. Exact counts are the more specific instruction, so
  // they win and the skip is traced rather than left to be inferred from a short result.
  const neighbourProfileRequested = !!latestNeighbourSupportOptions?.enabled
    && !!latestNeighbourSupportOptions.profileQuotas?.enabled;
  if (neighbourProfileRequested && latestNeighbourExactCounts) {
    traceSetter(`[TRACE] ${latestNeighbourTraceTag} profile distribution skipped: separate exact counts are set and take precedence. Clear the exact counts to allocate across observed profiles instead.`);
  }
  const neighbourProfilePlan = neighbourProfileRequested
    && !latestNeighbourExactCounts
    && neighbourProfileCloud
    ? buildNeighbourProfileQuotaPlan(num, history, {
      countScope: neighbourCountScope,
      cloud: neighbourProfileCloud,
      availableNumbers: mainPool,
      // The screen decides what counts as a usable neighbour; the quotas follow it rather than
      // allocating to a profile only a disqualified number could satisfy.
      eligibleNeighbours: latestNeighbourSupport.enabled ? latestNeighbourSupport.targetNumbers : null,
    })
    : null;
  const neighbourProfileQuotas = neighbourProfilePlan?.quotas ?? {};
  const neighbourProfileQuotaCounts: Record<string, number> = {};
  if (neighbourProfilePlan) {
    traceSetter(`[TRACE] ${latestNeighbourTraceTag} profile quotas: ${neighbourProfilePlan.summary}.`);
    traceSetter(`[TRACE] ${latestNeighbourTraceTag} profile allocation: ${summarizeNeighbourProfileQuotas(neighbourProfileQuotas)}.`);
    for (const [, reason] of neighbourProfilePlan.droppedProfiles) {
      traceSetter(`[TRACE] ${latestNeighbourTraceTag} profile dropped: ${reason}.`);
    }
    if (neighbourProfilePlan.screenedByEligibility) {
      traceSetter(`[TRACE] ${latestNeighbourTraceTag} profile cloud narrowed to the ${latestNeighbourSupport.targetNumbers.length} screened-eligible neighbour${latestNeighbourSupport.targetNumbers.length === 1 ? "" : "s"} [${latestNeighbourSupport.targetNumbers.join(", ") || "none"}], so quotas and eligibility count the same numbers.`);
    }
    if (neighbourProfilePlan.capacity.size > 0) {
      traceSetter(`[TRACE] ${latestNeighbourTraceTag} profile capacity: ${[...neighbourProfilePlan.capacity.values()].map((row) => `${row.profile}:${row.rows}`).join(", ")} · ${neighbourProfilePlan.totalCapacity} rows in total. Counted from the pool, not sampled; other active quotas can only lower it.`);
    }
    for (const [key, capped] of neighbourProfilePlan.cappedProfiles) {
      traceSetter(`[TRACE] ${latestNeighbourTraceTag} profile capped: ${key} allocated ${capped.requested} by observed share but the pool holds only ${capped.capacity} row${capped.capacity === 1 ? "" : "s"}; lowered to ${capped.capacity} rather than back-filled from another profile.`);
    }
    if (neighbourProfilePlan.unallocated > 0) {
      traceSetter(`[TRACE] ${latestNeighbourTraceTag} profile shortfall: ${neighbourProfilePlan.unallocated} of ${num} could not be allocated to any observed, reachable profile.`);
    }
    if (neighbourProfilePlan.distribution.skipped > 0) {
      traceSetter(`[TRACE] ${latestNeighbourTraceTag} profile distribution skipped ${neighbourProfilePlan.distribution.skipped} draw pair(s) without a full set of valid numbers.`);
    }
  }

  // Monthly bucket boost/penalize: exclude undrawn numbers, boost drawn numbers
  const monthlyBoostMap = new Map<number, number>(); // number -> boost multiplier
  if (monthlyBucketOptions?.boostPenalize && monthlyBucketOptions.buckets) {
    const { buckets } = monthlyBucketOptions;
    // Exclude undrawn numbers from mainPool
    const undrawnSet = buckets.undrawn;
    const beforeSize = mainPool.length;
    mainPool = mainPool.filter(n => !undrawnSet.has(n));
    const excluded = beforeSize - mainPool.length;
    if (excluded > 0) {
      traceSetter(`[TRACE] Monthly boost/penalize: excluded ${excluded} undrawn numbers from pool`);
    }
    // Assign boost multipliers based on bucket frequency (higher frequency = stronger boost)
    // times1 → 1.2x, times2 → 1.4x, times3 → 1.6x, ... times8 → 2.0x
    const boostTiers: [keyof typeof buckets, number][] = [
      ['times1', 1.2], ['times2', 1.4], ['times3', 1.6], ['times4', 1.8],
      ['times5', 2.0], ['times6', 2.2], ['times7', 2.4], ['times8', 2.6],
    ];
    let boostedCount = 0;
    for (const [key, mult] of boostTiers) {
      for (const n of buckets[key]) {
        if (!fullExcludedSet.has(n)) {
          monthlyBoostMap.set(n, mult);
          boostedCount++;
        }
      }
    }
    if (boostedCount > 0) {
      traceSetter(`[TRACE] Monthly boost/penalize: boosted ${boostedCount} drawn numbers (1.2x–2.6x by frequency tier)`);
    }
  }

  // Recency weighting (lambda): more recent appearances get higher weight
  const recencyScores = Array(46).fill(0);
  if (lambda > 0 && history.length) {
    for (let age = 0; age < history.length; age++) {
      const w = Math.pow(lambda, age);
      const draw = history[history.length - 1 - age];
      [...draw.main, ...draw.supp].forEach((n) => {
        if (n >= 1 && n <= 45) recencyScores[n] += w;
      });
    }
  }
  const maxRecency = Math.max(...recencyScores);
  if (lambda > 0 && history.length) {
    traceSetter(`[TRACE] Lambda weighting enabled: λ=${lambda.toFixed(2)} maxWeight=${maxRecency.toFixed(2)} (recent numbers get higher sampling weight)`);
  } else {
    traceSetter(`[TRACE] Lambda weighting disabled or no history; sampling is uniform aside from boosts.`);
  }
  const recencyFactor = (n: number) => {
    if (maxRecency <= 0) return 1;
    const norm = recencyScores[n] / maxRecency;
    // Keep floor >0 so unseen numbers still possible
    return 0.5 + 0.5 * norm;
  };

  const gpwfFactors = Array(46).fill(1);
  if (knobs.enableGPWF && history.length > 0) {
    const gpwfWindow = Math.max(0, Math.min(knobs.gpwf_window_size, history.length));
    const gpwfCounts = Array(46).fill(0);
    for (const draw of history.slice(-gpwfWindow)) {
      [...draw.main, ...draw.supp].forEach((n) => {
        if (n >= 1 && n <= 45) gpwfCounts[n] += 1;
      });
    }
    const maxGPWFCount = Math.max(...gpwfCounts);
    for (let n = 1; n <= 45; n++) {
      const norm = maxGPWFCount > 0 ? gpwfCounts[n] / maxGPWFCount : 0;
      const raw = knobs.gpwf_floor + knobs.gpwf_scale_multiplier * (norm + knobs.gpwf_bias_factor);
      gpwfFactors[n] = Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 1));
    }
    traceSetter(`[TRACE] GPWF weighting enabled: window=${gpwfWindow}, maxRecentFrequency=${maxGPWFCount}`);
  }

  // Remove excluded numbers from boost set (guardrail)
  if (boostEnabled) {
    for (const n of Array.from(selectedBoostSet)) {
      if (fullExcludedSet.has(n)) selectedBoostSet.delete(n);
    }
    if (selectedBoostSet.size === 0) {
      traceSetter("[TRACE] Selected boost disabled: all selected numbers are excluded.");
    } else {
      traceSetter(`[TRACE] Selected boost enabled: factor ${boostFactor} on ${selectedBoostSet.size} numbers`);
    }
  }

  // Prevent forced numbers from re-introducing excluded numbers
  const forcedClean = forcedNumbers.filter(n => !fullExcludedSet.has(n));
  if (forcedClean.length !== forcedNumbers.length) {
    const removed = forcedNumbers.filter(n => fullExcludedSet.has(n));
    traceSetter(`[TRACE] Forced numbers intersected exclusions; removed: [${removed.join(", ")}]`);
  }

  /** Whether the monthly counts describe the six played numbers or a whole eight-number draw. */
  /**
   * The counts come from the Monthly Draws Summary, which describes a whole draw, so the fill
   * works across all eight numbers and may use the supplementary slots. It used to work on the
   * six mains alone, which made a selection totalling more than six unreachable and silently
   * short; see lib/monthlyBucketQuotas.ts for the reversal and its reason.
   */
  const monthlySlots = 8;

  const bucketCoveragePreview = analyzeBucketCoveragePlanner({
    enabled: !!monthlyBucketOptions?.bucketCoveragePlanner?.enabled,
    constraints: monthlyBucketOptions?.constraints,
    buckets: monthlyBucketOptions?.buckets,
    ignoredBucketKeys: monthlyBucketOptions?.bucketCoveragePlanner?.ignoredBucketKeys,
    excludedNumbers: fullExcludedNumbers,
    forcedNumbers: forcedClean,
    requestedPoolSize: num,
    candidateSlots: monthlySlots,
    maxFullCoverage: monthlyBucketOptions?.bucketCoveragePlanner?.maxFullCoverage,
    maxSampledCoverage: monthlyBucketOptions?.bucketCoveragePlanner?.maxSampledCoverage,
  });
  const bucketCoveragePlan = buildBucketCoverageGenerationPlan(bucketCoveragePreview);
  let bucketCoveragePlannedAttempts = 0;
  let bucketCoverageFallbacks = 0;
  const bucketCoverageAcceptedSignatures = new Set<string>();
  const recordBucketCoverageAcceptedSignature = (nums: readonly number[]) => {
    if (!bucketCoveragePlan || !monthlyBucketOptions?.constraints || !monthlyBucketOptions.buckets) return;
    const bucketSignature = MONTHLY_BUCKET_KEYS
      .filter((key) => {
        const row = bucketCoveragePreview.rows.find((previewRow) => previewRow.key === key);
        return (monthlyBucketOptions.constraints[key] ?? 0) > 0 && !row?.ignoredForCoverage;
      })
      .map((key) => {
        const picked = nums
          .filter((n) => monthlyBucketOptions.buckets[key].has(n))
          .sort((a, b) => a - b);
        return `${key}:${picked.join("-")}`;
      })
      .join("|");
    if (bucketSignature) bucketCoverageAcceptedSignatures.add(bucketSignature);
  };
  if (bucketCoveragePreview.enabled) {
    traceSetter(`[TRACE] ${formatBucketCoveragePlannerTrace(bucketCoveragePreview)}`);
    if (!bucketCoveragePlan) {
      traceSetter("[TRACE] Bucket Coverage Planner disabled for this run; standard random monthly constructive fill will be used.");
    }
  }

  // Pre-calc last draw for quick overlap metrics
  const lastDraw = getMostRecentDraw(history);
  const lastDrawSet = lastDraw
    ? new Set([...lastDraw.main, ...lastDraw.supp])
    : null;

  // Soft construction weight only; explicit overlap bounds decide acceptance.
  const recentMultiplier = lastDrawBiasMultiplier(recentMatchBias, minRecentMatches);
  if (lastDrawSet && recentMultiplier !== 1) traceSetter(`[TRACE] Last-draw soft bias ${recentMatchBias}: ${recentMultiplier.toFixed(3)}x sampling weight; overlap hard limits unchanged.`);

  if (monthlyRepeatBiasWeights) {
    const boostedEntries = Object.entries(monthlyRepeatBiasWeights)
      .filter(([, v]) => v > 1)
      .sort(([a], [b]) => Number(a) - Number(b));
    const boostedNums = boostedEntries.map(([k]) => Number(k));
    // Group by factor for a compact summary
    const byFactor = new Map<number, number[]>();
    for (const [k, v] of boostedEntries) {
      const list = byFactor.get(v) ?? [];
      list.push(Number(k));
      byFactor.set(v, list);
    }
    const summary = Array.from(byFactor.entries())
      .sort(([a], [b]) => b - a)
      .map(([factor, nums]) => `${factor}x → [${nums.join(', ')}]`)
      .join(' | ');
    traceSetter(
      `[TRACE] Monthly repeat bias enabled: ${boostedNums.length} numbers boosted | ${summary}`
    );
  }
  const activeMonthEndCarryOverEntries = Object.entries(monthEndCarryOverWeights ?? {})
    .map(([key, value]) => ({ number: Number(key), factor: Number(value) }))
    .filter(({ number, factor }) => number >= 1 && number <= 45 && Number.isFinite(factor) && Math.abs(factor - 1) > 1e-9)
    .sort((left, right) => right.factor - left.factor || left.number - right.number);
  if (activeMonthEndCarryOverEntries.length > 0) {
    traceSetter(
      `[TRACE] Month-end carry-over weighting enabled: ${activeMonthEndCarryOverEntries.length} active number${activeMonthEndCarryOverEntries.length === 1 ? "" : "s"} | ${activeMonthEndCarryOverEntries
        .slice(0, 12)
        .map(({ number, factor }) => `${number}×${factor.toFixed(2)}`)
        .join(", ")}`
    );
  }
  if (scoringGenerationProfile?.enabled) {
    traceSetter(`[TRACE] ${scoringGenerationProfile.traceLabel}`);
  }
  if (droughtEvidenceGovernorProfile?.userEnabled) {
    traceSetter(`[TRACE] ${droughtEvidenceGovernorProfile.traceLabel}`);
  }
  if (monthlyBucketTransitionGovernorProfile?.userEnabled) {
    traceSetter(`[TRACE] ${monthlyBucketTransitionGovernorProfile.traceLabel}`);
  }
  if (d1TerminalMomentumProfile?.userEnabled) {
    traceSetter(`[TRACE] ${d1TerminalMomentumProfile.traceLabel}`);
  }

  const activeMainDigitBoosts = Object.entries(mainDigitBoosts)
    .flatMap(([digit, boosts]) => {
      const activeBoosts: Array<{ digit: number; scope: 'single-digit' | 'two-digit'; boost: number }> = [];
      if (boosts.singleDigitBoost > 0) activeBoosts.push({ digit: Number(digit), scope: 'single-digit', boost: boosts.singleDigitBoost });
      if (boosts.twoDigitBoost > 0) activeBoosts.push({ digit: Number(digit), scope: 'two-digit', boost: boosts.twoDigitBoost });
      return activeBoosts;
    })
    .sort((a, b) => a.digit - b.digit || a.scope.localeCompare(b.scope));
  if (activeMainDigitBoosts.length > 0) {
    traceSetter(
      `[TRACE] Ending-digit boosts enabled: ${activeMainDigitBoosts
        .map(({ digit, scope, boost }) => `bucket ${digit} ${scope} +${boost}`)
        .join(", ")} (affects main + supp picks; 1–5 = 1.5x–3.5x weight)`
    );
  }
  const activeMainGroupBiases = Object.entries(normalizedMainGroupBiases)
    .filter(([, bias]) => bias !== 0);
  if (activeMainGroupBiases.length > 0) {
    traceSetter(
      `[TRACE] Equal group bias enabled: ${activeMainGroupBiases
        .map(([key, bias]) => `${key}:${bias > 0 ? "+" : ""}${bias}`)
        .join(", ")}; soft sampling weight only, never a hard quota.`
      + ` Mode ${groupBiasMode === "fives" ? "nine groups of five" : "five groups of nine"}:`
      + ` each group holds ${groupBiasMode === "fives" ? "five" : "nine"} of the 45, so a setting means the same`
      + " thing in every group. Does not change any number's 8/45 chance of being drawn.",
    );
  }
  const activeMainDecadeBiases = Object.entries(normalizedMainDecadeBiases)
    .map(([bucketKey, bias]) => ({ bucketKey, bias }))
    .filter(({ bias }) => bias !== 0);
  if (activeMainDecadeBiases.length > 0) {
    traceSetter(
      `[TRACE] Digit decade bias enabled: ${activeMainDecadeBiases
        .map(({ bucketKey, bias }) => `${bucketKey.replace('decade', '')}:${bias > 0 ? `+${bias}` : bias}`)
        .join(', ')} (affects main + supp picks; positive boosts, negative punishes)`
    );
  }
  const digitWidthTargets = deriveDigitWidthTargets(digitWidthConstraint);
  if (digitWidthTargets.enabled) {
    traceSetter(
      `[TRACE] Digit-width rule enabled: ${digitWidthTargets.singleDigitPercent}% single-digit / ${digitWidthTargets.twoDigitPercent}% two-digit | ${formatDigitWidthScopeLabel(digitWidthTargets.scope)} | strict target ${digitWidthTargets.singleDigitCount} single-digit + ${digitWidthTargets.twoDigitCount} two-digit`
    );
  }
  /** Acceptance Needs read as caps on the six played numbers; not used in draw scope. */
  const monthlyQuotaShortfallTotals: Partial<Record<MonthlyBucketKey, number>> = {};
  let monthlyQuotaShortfallKept = 0;
  const monthlyQuotaRule = monthlyBucketOptions?.constraints
    ? buildMonthlyBucketQuotaRule(monthlyBucketOptions.constraints)
    : null;
  /** When set, a candidate short of the clicked minimums is kept and counted rather than rejected. */
  const monthlyAllowShortfallRequested = monthlyBucketOptions?.allowShortfall === true;
  /**
   * A selection can ask for something no draw could satisfy - more than eight in total, or more
   * from a bucket than the bucket holds. Enforcing a minimum that cannot be met would return
   * nothing and look like a broken generator, which is what the caps workaround was avoiding.
   * So an impossible selection is reported in the trace and not enforced; a possible one is.
   */
  const monthlyQuotaSatisfiable = monthlyQuotaRule && monthlyBucketOptions?.buckets
    ? monthlyQuotasSatisfiable(monthlyBucketOptions.buckets, monthlyQuotaRule, fullExcludedSet)
    : true;
  const monthlyAllowShortfall = monthlyAllowShortfallRequested || !monthlyQuotaSatisfiable;
  const monthlySelectedNumbersByBucket = monthlyBucketOptions?.selectedNumbersByBucket;
  const monthlySelectedNumberBiasEnabled = !!monthlyBucketOptions?.selectedNumberBiasEnabled && !!monthlySelectedNumbersByBucket;
  if (monthlySelectedNumberBiasEnabled && monthlySelectedNumbersByBucket) {
    const bucketTraceLabels: Record<MonthlyBucketKey, string> = {
      undrawn: "und",
      times1: "1x",
      times2: "2x",
      times3: "3x",
      times4: "4x",
      times5: "5x",
      times6: "6x",
      times7: "7x",
      times8: "8x+",
    };
    const selectionSummary = MONTHLY_BUCKET_KEYS
      .map((bucketKey) => ({ bucketKey, count: monthlySelectedNumbersByBucket[bucketKey]?.length ?? 0 }))
      .filter(({ count }) => count > 0)
      .map(({ bucketKey, count }) => `${bucketTraceLabels[bucketKey]}:${count}`)
      .join(" ");
    if (selectionSummary) {
      traceSetter(
        `[TRACE] Monthly constructive selected-number bias enabled: ${MONTHLY_SELECTED_NUMBER_BIAS_REPEATS}x weight for clicked bucket numbers | ${selectionSummary} | favoured, not forced`
      );
    }
  }

  // All factors are fixed for this run; calculate once, not for every attempted row.
  const weightTrace: string[] = [];
  const weightLedger = Array.from({ length: 45 }, (_, index) => {
    const n = index + 1;
    const components: Record<string, number> = {
      lambda: recencyFactor(n),
      GPWF: gpwfFactors[n] ?? 1,
      selected: boostEnabled && selectedBoostSet.has(n) ? Math.max(1, boostFactor) : 1,
      monthly: monthlyBoostMap.get(n) ?? 1,
      lastDraw: lastDrawSet?.has(n) ? recentMultiplier : 1,
      monthlyRepeat: monthlyRepeatBiasWeights?.[n] ?? 1,
      carryOver: monthEndCarryOverWeights?.[n] ?? 1,
      numbersDiagnostic: scoringInfluenceMultiplier(n, scoringGenerationProfile),
      droughtGovernor: droughtEvidenceGovernorMultiplier(n, droughtEvidenceGovernorProfile),
      monthlyGovernor: monthlyBucketTransitionGovernorMultiplier(n, monthlyBucketTransitionGovernorProfile),
      D1: d1TerminalMomentumMultiplier(n, d1TerminalMomentumProfile),
      selectedEnding: terminalDigitSelectionFactor(n, terminalDigitBoost),
      neighbour: latestNeighbourSupport.active && latestNeighbourSupportSet.has(n) ? latestNeighbourSupport.supportBoostFactor : 1,
      strictQuota: strictDroughtQuotaActive && strictDroughtQuotaSet.has(n) ? strictDroughtQuotaMultiplier(n) : 1,
      empiricalQuota: empiricalDroughtQuotaActive && empiricalDroughtQuotaSet.has(n) ? empiricalDroughtQuotaMultiplier(n) : 1,
      ...(samplingAuditOptions ? { samplingAudit: samplingAuditOptions.numberMultipliers[n] } : {}),
    };
    const base = Object.values(components).reduce((product, factor) => product * factor, 1);
    const digit = mainDigitBoostMultiplier(n);
    const decade = mainDecadeBiasMultiplier(n);
    const group = mainGroupBiasMultiplier(n);
    const full = base * digit * decade * group;
    const safeWeight = (value: number) => Number.isFinite(value) ? Math.max(0, value) : 0;
    const details = Object.entries({ ...components, digit, decade, group }).filter(([, value]) => value !== 1)
      .map(([name, value]) => `${name}=${value.toPrecision(6)}x`).join(", ") || "neutral 1x";
    const excluded = fullExcludedSet.has(n) || (monthlyBucketOptions?.boostPenalize && monthlyBucketOptions.buckets.undrawn.has(n));
    weightTrace.push(`[TRACE] Sampling weight ${n}: ${excluded ? "EXCLUDED" : `${safeWeight(full).toPrecision(6)}x`} | ${details} | before row-specific pool normalization and hard filters; not a draw probability`);
    return { base: safeWeight(base), full: safeWeight(full) };
  });
  traceSetter(weightTrace.join("\n"));
  const buildSamplingWeights = (pool: number[], applyMainDigitBoosts = false): number[] =>
    pool.map(n => weightLedger[n - 1]?.[applyMainDigitBoosts ? "full" : "base"] ?? 0);

  const sampleWithWeights = (pool: number[], weights: number[], needed: number): number[] => {
    const eligible = pool.map((number, index) => ({ number, weight: weights[index] }))
      .filter((item) => Number.isFinite(item.weight) && item.weight > 0);
    return weightedSampleWithoutReplacement(eligible.map((item) => item.number), eligible.map((item) => item.weight), needed, rng);
  };

  // Preserve fractional boosts such as 1.17x instead of rounding them to one copy.
  const drawWeightedUnique = (pool: number[], needed: number, applyMainDigitBoosts: boolean = false): number[] => {
    if (needed <= 0 || pool.length === 0) return [];
    return sampleWithWeights(pool, buildSamplingWeights(pool, applyMainDigitBoosts), needed);
  };

  /**
   * Draws the remaining mains while honouring the Acceptance Needs caps. A number is skipped when
   * its bucket has no ceiling room left, and when the rule is strict, when its bucket was never
   * selected. Returns fewer than asked for when the caps leave nothing legal, so the caller can
   * reject the attempt.
   */
  const drawMainsWithinMonthlyCaps = (
    pool: number[],
    needed: number,
    seededMains: readonly number[],
    buckets: MonthlyBucketSets,
    rule: ReturnType<typeof buildMonthlyBucketQuotaRule>,
  ): number[] => {
    if (needed <= 0) return [];
    const used = {} as Record<MonthlyBucketKey, number>;
    for (const key of MONTHLY_BUCKET_KEYS) {
      used[key] = seededMains.filter((n) => buckets[key]?.has(n)).length;
    }
    const allows = (n: number) => MONTHLY_BUCKET_KEYS.every((key) => {
      if (!buckets[key]?.has(n)) return true;
      // Used only when the selection fills a whole draw, where each minimum is also a ceiling:
      // taking an extra from one bucket necessarily leaves another short.
      if (rule.required[key] > 0) return used[key] < rule.required[key];
      return !rule.clickedBucketsOnly;
    });
    const picked: number[] = [];
    const taken = new Set<number>();
    for (let slot = 0; slot < needed; slot += 1) {
      const allowed = pool.filter((n) => !taken.has(n) && allows(n));
      if (allowed.length === 0) break;
      const [pick] = drawWeightedUnique(allowed, 1, true);
      if (pick === undefined) break;
      picked.push(pick);
      taken.add(pick);
      for (const key of MONTHLY_BUCKET_KEYS) if (buckets[key]?.has(pick)) used[key] += 1;
    }
    return picked;
  };

  const drawDigitWidthConstrainedUnique = (
    pool: number[],
    singleDigitNeeded: number,
    twoDigitNeeded: number,
    applyMainDigitBoosts: boolean = false,
  ): number[] | null => {
    if (singleDigitNeeded < 0 || twoDigitNeeded < 0) return null;
    const singleDigitPool = pool.filter((n) => n >= 1 && n <= 9);
    const twoDigitPool = pool.filter((n) => n >= 10 && n <= 45);
    if (singleDigitPool.length < singleDigitNeeded || twoDigitPool.length < twoDigitNeeded) return null;

    const singleDigitPicks = drawWeightedUnique(singleDigitPool, singleDigitNeeded, applyMainDigitBoosts);
    if (singleDigitPicks.length !== singleDigitNeeded) return null;

    const twoDigitPicks = drawWeightedUnique(twoDigitPool, twoDigitNeeded, applyMainDigitBoosts);
    if (twoDigitPicks.length !== twoDigitNeeded) return null;

    return [...singleDigitPicks, ...twoDigitPicks];
  };

  const shuffledIntegerRange = (min: number, max: number): number[] => {
    const values = Array.from({ length: Math.max(0, max - min + 1) }, (_, index) => min + index);
    for (let i = values.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [values[i], values[j]] = [values[j], values[i]];
    }
    return values;
  };

  const sampleMonthlyBucketWithSelectionBias = (
    pool: number[],
    k: number,
    preferredSet: ReadonlySet<number>
  ): number[] => {
    if (k <= 0 || pool.length === 0) return [];
    const weights = buildSamplingWeights(pool, true).map((weight, index) => (
      weight * (preferredSet.has(pool[index]) ? MONTHLY_SELECTED_NUMBER_BIAS_REPEATS : 1)
    ));
    return sampleWithWeights(pool, weights, k);
  };

  // Pre-compute supp base pool: 1-45 minus static exclusions (constant across iterations)
  // Also exclude monthly-undrawn numbers when boostPenalize is active
  const monthlyUndrawnSet = monthlyBucketOptions?.boostPenalize ? monthlyBucketOptions.buckets.undrawn : null;
  const suppBasePool = Array.from({ length: 45 }, (_, i) => i + 1)
    .filter(n => !fullExcludedSet.has(n) && !(monthlyUndrawnSet?.has(n)));

  // Barred from the supplementary slots only. Kept separate from suppBasePool because that pool
  // doubles as the general availability pool for feasibility checks and for the exact-count plan,
  // where these numbers are still perfectly eligible.
  const suppExcludedSet = new Set((suppExcludedNumbers ?? []).filter(
    n => Number.isInteger(n) && n >= 1 && n <= 45,
  ));
  if (suppExcludedSet.size > 0) {
    traceSetter(`[TRACE] Supp-only exclusions: ${[...suppExcludedSet].sort((a, b) => a - b).join(", ")} barred from the two supplementary slots, still available to the played six. The eight numbers are now drawn from one pool, so the bar is enforced by rejecting a candidate that lands a barred number in a supp slot rather than by withholding it from a separate supplementary pool. Manual setting: a number is a supplementary with chance 2/45 in every draw regardless of what it did earlier.`);
  }

  const exactNeighbourPlan = latestNeighbourExactCounts
    ? buildLatestNeighbourExactCountPlan(latestNeighbourSupport, latestNeighbourExactCounts, suppBasePool) : null;
  const initialNeighbourAllocation = exactNeighbourPlan?.allocationsFor(forcedClean);
  if (exactNeighbourPlan && latestNeighbourExactCounts && initialNeighbourAllocation) {
    const error = exactNeighbourPlan.errorFor(forcedClean, initialNeighbourAllocation.allocations.length > 0);
    if (error) return blocked(error);
    const { pm1, pm2, both, neither } = exactNeighbourPlan.availability;
    traceSetter(`[TRACE] Latest neighbour separate counts: ${formatLatestNeighbourExactCounts(latestNeighbourExactCounts)}; eligible ±1 ${pm1}, ±2 ${pm2}, both ${both}, neither ${neither}; ${digitWidthTargets.enabled ? "hard count check after digit-width construction" : "constructive fill after monthly/drought seeds"}. A shared target counts at both distances and uses one slot. Neighbour boost not applied.`);
  }

  // Pre-compute history bitmasks for fast Hamming/Jaccard checks in the hot loop
  const histBitmasks = precomputeHistoryBitmasks(history);

  // Main generation loop
  const effectiveAttemptMultiplier = Math.max(1, Math.floor(attemptMultiplier ?? 400));
  const maxAttempts = num * effectiveAttemptMultiplier; // user-tunable cap (was num * 120, then 400)
  if (terminalRunRuleOptions?.enabled) {
    const error = terminalRunAvailabilityError(terminalRunRuleOptions, suppBasePool, forcedClean);
    if (error) return blocked(error);
    traceSetter(`[TRACE] Terminal run rules ON: ${terminalRunRuleOptions.mode}; ${terminalRunRuleOptions.useAllObservedRuns ? "all observed runs" : "manual selection"}; ${runAllocation ? terminalRunRuleOptions.allocationBasis === "equal" ? "equal user allocation, not historical support; " : "real WFMQYH count shares; " : ""}exact maximal circular runs ${terminalRunRuleOptions.selectedRuns.join(", ")}; ${runAllocation
      ? `assigned targets ${Object.entries(runQuotas).map(([run, count]) => `${run}=${count}`).join(", ")}; one allocation per candidate; bounded joint odd/even/shape/run solver`
      : "every selected run required in each candidate"}. Sub-runs are never counted separately; other filters remain enforced.`);
  }
  if (terminalShapeQuotaOptions?.enabled || terminalRunRuleOptions?.enabled || selectedTerminalRule) {
    const digitOptions = [mainZeroOptions, mainOneOptions, mainTwoOptions, mainThreeOptions, mainFourOptions,
      mainFiveOptions, mainSixOptions, mainSevenOptions, mainEightOptions, mainNineOptions];
    const bounds = digitOptions.map((options) => {
      const rule = normalizeMainDigitCountRule(options);
      return { min: rule && rule.mode !== "atMost" ? rule.count : 0, max: rule && rule.mode !== "atLeast" ? rule.count : 8 };
    });
    const repeatedAllowed = repeatedTerminalDigitFamilyRule?.scope === "mainAndSupp"
      ? (count: number) => !violatesRepeatedTerminalDigitFamilyRule(count, repeatedTerminalDigitFamilyRule) : undefined;
    // Only the count the user actually asked for is a hard requirement. `num` is that count
    // multiplied by the over-generation factor, which is an internal sampling convenience: a pool
    // of 8000 asks for 8000 distinct quota slots, and the joint odd/even x run composition space
    // may hold fewer. Treating that as a conflict aborted runs whose real request of 4 was
    // comfortably feasible, so a short pool is now traced and sampled rather than blocked.
    const finalTarget = terminalRunRuleOptions?.finalRequested ?? terminalShapeQuotaOptions?.finalRequested ?? num;
    for (const requested of new Set([num, finalTarget])) {
      const poolOnly = requested !== finalTarget;
      const ratios = buildOddEvenRatioQuotas(requested, selectedOddEvenRatios, ratioOptions);
      const shapes: Record<string, number> = terminalShapeQuotaOptions?.enabled ? buildTerminalShapeQuotas(requested, terminalShapeQuotaOptions) : { "*": requested };
      const vectorNumbers = (vector: number[]) => vector.flatMap((count, digit) => count ? [digit || 10] : []);
      const feasible = compositionFeasibleCount(requested, ratios, shapes, suppBasePool, forcedClean, bounds, repeatedAllowed,
        (vector) => matchesSelectedTerminalVector(vector, selectedTerminalRule)
          && (!terminalRunRuleOptions?.enabled || satisfiesTerminalRunRule(vectorNumbers(vector), terminalRunRuleOptions)));
      if (feasible < requested) {
        const detail = `Joint odd/even and terminal ${terminalRunRuleOptions?.enabled ? "run/shape" : "shape"} quotas are structurally incompatible for ${requested} candidates (${feasible}/${requested} feasible), considering exclusions, forced numbers, ending-digit counts and full-eight repeated-family rules`;
        if (!poolOnly) return blocked(detail);
        traceSetter(`[TRACE] Over-generation pool capped by the composition space: ${detail}. The requested ${finalTarget} ${finalTarget === 1 ? "candidate is" : "candidates are"} unaffected; only the internal pool is smaller than the ${num} requested by the over-generation factor.`);
      }
      if (runAllocation && terminalRunRuleOptions) {
        const targets = buildTerminalRunQuotas(requested, terminalRunRuleOptions);
        const runFeasible = compositionFeasibleCount(requested, ratios, targets, suppBasePool, forcedClean, bounds, repeatedAllowed,
          (vector) => matchesSelectedTerminalVector(vector, selectedTerminalRule)
            && (!terminalShapeQuotaOptions?.enabled || !!shapes[vector.filter(Boolean).sort((a, b) => b - a).join("+")]),
          (vector) => selectedMaximalRuns(vectorNumbers(vector), terminalRunRuleOptions));
        if (runFeasible < requested) {
          const detail = `Odd/even and exact terminal run allocations are structurally incompatible for ${requested} candidates (${runFeasible}/${requested} feasible). Review selected runs, ratios and hard number rules`;
          if (!poolOnly) return blocked(detail);
          traceSetter(`[TRACE] Over-generation pool capped by the run allocation space: ${detail}. The requested ${finalTarget} ${finalTarget === 1 ? "candidate is" : "candidates are"} unaffected.`);
        }
      }
    }
    if (terminalShapeQuotaOptions?.enabled) traceSetter(`[TRACE] Terminal shape quotas ON: ${Object.entries(shapeQuotas).map(([shape, count]) => `${shape}=${count}`).join(", ")}; all 8 numbers; ${terminalShapeQuotaOptions.allocationBasis === "equal" ? "equal manual shares (not historical support)" : "real WFMQYH count shares"}; jointly allocated with odd/even. Other filters may still cause shortfalls.`);
  }
  /**
   * A candidate has to satisfy every active quota system at once, so once ONE system has every
   * bucket at a limit it cannot pass, nothing further can ever be accepted and the remaining
   * attempts are spent proving it. Your run on 2026-12-09 spent four million attempts that way.
   *
   * Each bucket's limit is the lower of its quota and the rows the pool can actually form at it.
   * Both are hard: a quota rejects beyond itself, and a count cannot exceed what exists. The row
   * figures come from counting the pool, and because supplementaries are drawn from a subset of
   * the main pool they can only ever over-state what is reachable - so this stops a run later
   * than strictly necessary, never earlier than is safe.
   *
   * Deliberately narrow. Only the systems counted in this loop are considered, and only when no
   * composition collector is in play; that collector runs its own allocation and is left alone.
   * A run where every system still has room but no candidate can satisfy the combination is a
   * different problem and still runs to the attempt budget.
   */
  const quotaSystemLimits: { label: string; limits: Map<string, number>; counts: Record<string, number> }[] = [];
  if (!compositionCollector) {
    if (selectedOddEvenRatios.length > 0 && Object.keys(oddEvenQuotas).length > 0) {
      const feasibility = buildOddEvenRatioFeasibility(mainPool, Object.keys(oddEvenQuotas), {
        candidateSize: 8, supplementarySlots: 2,
      });
      const capacityByRatio = new Map(feasibility.rows.map((row) => [row.ratio, row.rows]));
      quotaSystemLimits.push({
        label: "odd/even ratio quotas",
        counts: oddEvenQuotaCounts,
        limits: new Map(Object.entries(oddEvenQuotas).map(([ratio, quota]) => [
          ratio, Math.min(quota, capacityByRatio.get(ratio) ?? Number.POSITIVE_INFINITY),
        ])),
      });
    }
    if (neighbourProfilePlan && Object.keys(neighbourProfileQuotas).length > 0) {
      quotaSystemLimits.push({
        label: `${latestNeighbourTraceTag} profile quotas`,
        counts: neighbourProfileQuotaCounts,
        limits: new Map(Object.entries(neighbourProfileQuotas).map(([key, quota]) => [
          key, Math.min(quota, neighbourProfilePlan.capacity.get(key)?.rows ?? Number.POSITIVE_INFINITY),
        ])),
      });
    }
  }
  const exhaustedQuotaSystem = (): string | null => {
    for (const system of quotaSystemLimits) {
      if (system.limits.size === 0) continue;
      let full = true;
      for (const [key, limit] of system.limits) {
        if ((system.counts[key] ?? 0) < limit) { full = false; break; }
      }
      if (full) return system.label;
    }
    return null;
  };
  let exhaustedSystem: string | null = exhaustedQuotaSystem();

  while (acceptedCount() < num && attempts < maxAttempts && exhaustedSystem === null) {
    attempts++;

    // Start candidate with forced seeds
    const forced = forcedClean.slice(0, 8);
    const forcedMain = forced.slice(0, 6);
    const forcedSupp = forced.slice(6, 8);

    let main: number[] = [...forcedMain];
    let supp: number[] = [...forcedSupp];
    const plannedBucketPicks = bucketCoveragePlan?.next(attempts - 1, rng) ?? null;
    let usedPlannedBucketPick = false;

    // Constructive bucket fill (monthly) — pick as many as available up to requested counts
    if (monthlyBucketOptions?.constraints && monthlyBucketOptions?.buckets) {
      const { constraints, buckets } = monthlyBucketOptions;
      // Acceptance Needs describes a whole draw, so the fill works across all eight numbers and
      // uses the supplementary slots once the six mains are taken. Confining it to the mains made
      // any selection totalling more than six silently short of what it asked for.
      const maxSlots = monthlySlots;
      const tryFill = (bucketKey: MonthlyBucketKey, needed: number) => {
        if (needed <= 0) return;
        const usedSlots = main.length + supp.length;
        if (usedSlots >= maxSlots) return;
        const scopeNumbers = [...main, ...supp];
        const currentBucketHits = scopeNumbers.filter((n) => buckets[bucketKey].has(n)).length;
        const remainingNeed = Math.max(0, needed - currentBucketHits);
        if (remainingNeed <= 0) return;
        const avail = Array.from(buckets[bucketKey]).filter((n) =>
          !fullExcludedSet.has(n) && !main.includes(n) && !supp.includes(n)
        );
        const take = Math.min(remainingNeed, avail.length, maxSlots - usedSlots);
        if (take <= 0) return;
        const planned = plannedBucketPicks?.[bucketKey] ?? [];
        const plannedValid = planned.filter((n) => avail.includes(n));
        let picks: number[];
        if (plannedValid.length >= take) {
          picks = plannedValid.slice(0, take);
          usedPlannedBucketPick = true;
        } else {
          if (plannedBucketPicks && planned.length > 0) bucketCoverageFallbacks += 1;
          picks = [];
        }
        const preferredSet = monthlySelectedNumberBiasEnabled
          ? new Set((monthlySelectedNumbersByBucket?.[bucketKey] ?? []).filter((n) => avail.includes(n)))
          : new Set<number>();
        if (picks.length < take) {
          picks = sampleMonthlyBucketWithSelectionBias(avail, take, preferredSet);
        }
        for (const n of picks) {
          if (main.length < 6) main.push(n);
          else if (supp.length < 2) supp.push(n);
        }
      };
      // A selection totalling more than eight cannot all be drawn, so which buckets lose numbers
      // must vary between candidates: a fixed key order would always drop the same buckets and
      // every candidate would carry the same shape. Within eight the order makes no difference.
      const fillOrder = MONTHLY_BUCKET_KEYS.filter((key) => (constraints[key] ?? 0) > 0);
      const constraintTotal = fillOrder.reduce((sum, key) => sum + (constraints[key] ?? 0), 0);
      if (constraintTotal > maxSlots) {
        for (let i = fillOrder.length - 1; i > 0; i--) {
          const j = Math.floor(rng() * (i + 1));
          [fillOrder[i], fillOrder[j]] = [fillOrder[j], fillOrder[i]];
        }
      }
      for (const bucketKey of fillOrder) {
        tryFill(bucketKey, constraints[bucketKey]);
      }
      if (usedPlannedBucketPick) {
        bucketCoveragePlannedAttempts += 1;
      }
    }

    if (strictDroughtQuotaActive) {
      const seededHits = main.filter((n) => strictDroughtQuotaSet.has(n)).length;
      const remainingNeeded = strictDroughtQuotaMin - seededHits;
      if (remainingNeeded > 0) {
        const availableSlots = monthlySlots - (main.length + supp.length);
        if (availableSlots < remainingNeeded) {
          stats.strictDroughtQuota++;
          continue;
        }
        const strictPool = strictDroughtQuotaNumbers.filter((n) => !main.includes(n) && !supp.includes(n));
        const strictPicks = drawWeightedUnique(strictPool, remainingNeeded, true);
        if (strictPicks.length < remainingNeeded) {
          stats.strictDroughtQuota++;
          continue;
        }
        for (const n of strictPicks) {
          if (main.length < 6) main.push(n);
          else if (supp.length < 2) supp.push(n);
        }
      }
    }

    if (empiricalDroughtQuotaActive) {
      const seededHits = main.filter((n) => empiricalDroughtQuotaSet.has(n)).length;
      const remainingNeeded = empiricalDroughtQuotaMin - seededHits;
      if (remainingNeeded > 0) {
        const availableSlots = monthlySlots - (main.length + supp.length);
        if (availableSlots < remainingNeeded) {
          stats.empiricalDroughtQuota++;
          continue;
        }
        const empiricalPool = empiricalDroughtQuotaNumbers.filter((n) => !main.includes(n) && !supp.includes(n));
        const empiricalPicks = drawWeightedUnique(empiricalPool, remainingNeeded, true);
        if (empiricalPicks.length < remainingNeeded) {
          stats.empiricalDroughtQuota++;
          continue;
        }
        for (const n of empiricalPicks) {
          if (main.length < 6) main.push(n);
          else if (supp.length < 2) supp.push(n);
        }
      }
    }

    if (digitWidthTargets.enabled) {
      const countedSeedNumbers = digitWidthTargets.scope === "mainAndSupp" ? [...main, ...supp] : main;
      const seedSingleCount = countSingleDigitNumbers(countedSeedNumbers);
      const seedTwoDigitCount = countedSeedNumbers.length - seedSingleCount;
      if (seedSingleCount > digitWidthTargets.singleDigitCount || seedTwoDigitCount > digitWidthTargets.twoDigitCount) {
        stats.digitWidth++;
        continue;
      }
    }

    if (exactNeighbourPlan && initialNeighbourAllocation && !digitWidthTargets.enabled) {
      const seeded = [...main, ...supp];
      const { remaining, allocations } = seeded.length === forcedClean.length
        ? initialNeighbourAllocation : exactNeighbourPlan.allocationsFor(seeded);
      if (!allocations.length) { stats.latestNeighbourSupport++; continue; }
      let draw = rng() * allocations.reduce((sum, allocation) => sum + allocation.combinations, 0);
      const allocation = allocations.find(({ combinations }) => (draw -= combinations) < 0) ?? allocations[allocations.length - 1];
      const picks = allocation.counts.flatMap((count, i) => drawWeightedUnique(remaining[i], count, true));
      if (picks.length + seeded.length !== 8) { stats.latestNeighbourSupport++; continue; }
      const shuffled = shuffledIntegerRange(0, picks.length - 1).map(i => picks[i]);
      const mainSlots = 6 - main.length;
      main.push(...shuffled.slice(0, mainSlots));
      supp.push(...shuffled.slice(mainSlots));
    } else if (neighbourProfilePlan && neighbourProfileCloud && !latestNeighbourExactCounts && !digitWidthTargets.enabled) {
      // Build to a profile that still owes candidates rather than sampling and hoping. The rare
      // profiles in the observed distribution are rare under uniform sampling too, so rejection
      // alone leaves a run short while its quotas still look unfilled.
      const target = nextNeighbourProfileTarget(neighbourProfileQuotas, neighbourProfileQuotaCounts, rng);
      if (!target) { stats.latestNeighbourProfile++; continue; }
      const profileSlots = neighbourCountScope === "mains" ? NEIGHBOUR_PROFILE_ENTRY_SIZE : 8;
      const constructionPool = neighbourCountScope === "mains"
        ? mainPool.filter(n => !supp.includes(n))
        : mainPool;
      const plan = buildLatestNeighbourExactCountPlan(
        { targets: neighbourProfileCloudTargets(neighbourProfileCloud), latestDrawDate: latestNeighbourSupport.latestDrawDate },
        target,
        constructionPool,
        profileSlots,
      );
      const seeded = neighbourCountScope === "mains" ? [...main] : [...main, ...supp];
      const { remaining, allocations } = plan.allocationsFor(seeded);
      if (!allocations.length) { stats.latestNeighbourProfile++; continue; }
      let draw = rng() * allocations.reduce((sum, allocation) => sum + allocation.combinations, 0);
      const allocation = allocations.find(({ combinations }) => (draw -= combinations) < 0) ?? allocations[allocations.length - 1];
      const picks = allocation.counts.flatMap((count, i) => drawWeightedUnique(remaining[i], count, true));
      if (picks.length + seeded.length !== profileSlots) { stats.latestNeighbourProfile++; continue; }
      if (neighbourCountScope === "mains") {
        main = [...main, ...picks];
      } else {
        const shuffled = shuffledIntegerRange(0, picks.length - 1).map(i => picks[i]);
        const mainSlots = 6 - main.length;
        main = [...main, ...shuffled.slice(0, mainSlots)];
        supp = [...supp, ...shuffled.slice(mainSlots)];
      }
      if (main.length < 6) { stats.exclusions++; continue; }
      const usedSet = new Set([...main, ...supp]);
      // same pool as the mains: the supplementaries are two of the same eight
      const suppPool = suppBasePool.filter(n => !usedSet.has(n));
      supp = [...supp, ...drawWeightedUnique(suppPool, 2 - supp.length, true)];
      if (supp.length < 2) { stats.exclusions++; continue; }
    } else if (digitWidthTargets.enabled && digitWidthTargets.scope === "mainAndSupp") {
      const countedSeedNumbers = [...main, ...supp];
      const seedSingleCount = countSingleDigitNumbers(countedSeedNumbers);
      const seedTwoDigitCount = countedSeedNumbers.length - seedSingleCount;
      const totalSingleNeeded = digitWidthTargets.singleDigitCount - seedSingleCount;
      const totalTwoDigitNeeded = digitWidthTargets.twoDigitCount - seedTwoDigitCount;
      const mainSlots = 6 - main.length;
      const suppSlots = 2 - supp.length;
      const minMainSingleDigits = Math.max(0, totalSingleNeeded - suppSlots);
      const maxMainSingleDigits = Math.min(mainSlots, totalSingleNeeded);
      const mainSingleDigitOptions = shuffledIntegerRange(minMainSingleDigits, maxMainSingleDigits);
      let filledDigitWidthCandidate = false;

      for (const mainSingleDigitsNeeded of mainSingleDigitOptions) {
        const mainTwoDigitsNeeded = mainSlots - mainSingleDigitsNeeded;
        const suppSingleDigitsNeeded = totalSingleNeeded - mainSingleDigitsNeeded;
        const suppTwoDigitsNeeded = totalTwoDigitNeeded - mainTwoDigitsNeeded;
        if (mainTwoDigitsNeeded < 0 || suppSingleDigitsNeeded < 0 || suppTwoDigitsNeeded < 0) continue;

        const restPool = mainPool.filter((n) => !main.includes(n) && !supp.includes(n));
        const drawnMain = drawDigitWidthConstrainedUnique(
          restPool,
          mainSingleDigitsNeeded,
          mainTwoDigitsNeeded,
          true,
        );
        if (!drawnMain || drawnMain.length !== mainSlots) continue;

        const candidateMain = [...main, ...drawnMain];
        const usedAfterMain = new Set([...candidateMain, ...supp]);
        // part of the same eight, so the same pool as the mains; which two end up as
        // supplementaries is decided by the split below, not by a pool of their own
        const suppPool = suppBasePool.filter((n) => !usedAfterMain.has(n));
        const drawnSupp = drawDigitWidthConstrainedUnique(
          suppPool,
          suppSingleDigitsNeeded,
          suppTwoDigitsNeeded,
          true,
        );
        if (!drawnSupp || drawnSupp.length !== suppSlots) continue;

        main = candidateMain;
        supp = [...supp, ...drawnSupp];
        filledDigitWidthCandidate = true;
        break;
      }

      if (!filledDigitWidthCandidate) {
        stats.digitWidth++;
        continue;
      }
    } else {
      const mainSlots = 6 - main.length;
      if (digitWidthTargets.enabled && digitWidthTargets.scope === "main") {
        const seedSingleCount = countSingleDigitNumbers(main);
        const seedTwoDigitCount = main.length - seedSingleCount;
        const singleDigitsNeeded = digitWidthTargets.singleDigitCount - seedSingleCount;
        const twoDigitsNeeded = digitWidthTargets.twoDigitCount - seedTwoDigitCount;
        const restPool = mainPool.filter((n) => !main.includes(n) && !supp.includes(n));
        const drawnMain = drawDigitWidthConstrainedUnique(
          restPool,
          singleDigitsNeeded,
          twoDigitsNeeded,
          true,
        );
        if (!drawnMain || drawnMain.length !== mainSlots) {
          stats.digitWidth++;
          continue;
        }
        main = [...main, ...drawnMain];
      } else {
        const restPool = mainPool.filter((n) => !main.includes(n) && !supp.includes(n));
        // With Acceptance Needs caps active, draw one at a time and drop numbers whose bucket is
        // already at its ceiling. Drawing the whole remainder from an unrestricted pool and
        // rejecting afterwards wastes nearly every attempt once the caps are tight, which makes a
        // working constraint look like a broken generator.
        const drawnMain = monthlyQuotaRule?.clickedBucketsOnly && monthlyBucketOptions?.buckets
          ? drawMainsWithinMonthlyCaps(restPool, mainSlots, main, monthlyBucketOptions.buckets, monthlyQuotaRule)
          : drawWeightedUnique(restPool, mainSlots, true);
        main = [...main, ...drawnMain];
      }
      if (main.length < 6) { stats.exclusions++; continue; }

      // The last two numbers of the eight, drawn from the same pool as the mains. Which two of
      // the eight are the supplementaries is decided by the split below.
      const usedSet = new Set([...main, ...supp]);
      const suppPool = suppBasePool.filter(n => !usedSet.has(n));
      const drawnSupp = drawWeightedUnique(suppPool, 2 - supp.length, true);
      supp = [...supp, ...drawnSupp];
      if (supp.length < 2) { stats.exclusions++; continue; }
    }

    main.sort((a, b) => a - b);
    supp.sort((a, b) => a - b);

    // The eight numbers must meet every clicked minimum. Construction aims for this, but a forced
    // number, a drought quota or an exhausted bucket can still leave it short, and a shortfall that
    // goes unreported is what made the counts look like they were being ignored.
    if (monthlyQuotaRule && !monthlyQuotaRule.inactive && monthlyBucketOptions?.buckets) {
      const all8 = [...main, ...supp];
      if (!drawMeetsMonthlyQuotas(all8, monthlyBucketOptions.buckets, monthlyQuotaRule)) {
        const short = monthlyQuotaShortfalls(all8, monthlyBucketOptions.buckets, monthlyQuotaRule);
        for (const [key, amount] of Object.entries(short)) {
          monthlyQuotaShortfallTotals[key as MonthlyBucketKey] =
            (monthlyQuotaShortfallTotals[key as MonthlyBucketKey] ?? 0) + Math.abs(amount);
        }
        if (!monthlyAllowShortfall) {
          stats.monthlyCaps++;
          continue;
        }
        monthlyQuotaShortfallKept += 1;
      }
    }

    if (suppExcludedSet.size > 0 && supp.some(n => suppExcludedSet.has(n))) {
      // Reachable from the exact-count neighbour branch, which fills all eight slots together and
      // then splits them, so the restricted supp pool above cannot catch it there.
      stats.suppExcluded++;
      continue;
    }

    const nums8 = [...main, ...supp];

    // SAFETY: Final exclusion guard (should be redundant, but ensures no leaks)
    if (nums8.some(n => fullExcludedSet.has(n))) {
      stats.exclusions++;
      continue;
    }
    if (new Set(nums8).size !== nums8.length) {
      stats.exclusions++;
      continue;
    }
    if (strictDroughtQuotaActive) {
      const strictHits = nums8.filter((n) => strictDroughtQuotaSet.has(n)).length;
      if (strictHits < strictDroughtQuotaMin) {
        stats.strictDroughtQuota++;
        continue;
      }
    }
    if (empiricalDroughtQuotaActive) {
      const empiricalHits = nums8.filter((n) => empiricalDroughtQuotaSet.has(n)).length;
      if (empiricalHits < empiricalDroughtQuotaMin) {
        stats.empiricalDroughtQuota++;
        continue;
      }
    }

    // NEW: Sum range constraint (before other filters)
    if (sumCfg.enabled) {
      const arr = sumCfg.includeSupp ? nums8 : main;
      const total = arr.reduce((a, b) => a + b, 0);
      if (total < sumCfg.min || total > sumCfg.max) {
        stats.sumRange++;
        continue;
      }
    }

    // NEW: ending-digit constraints across the full candidate (main + supp)
    const maxMainDiv5Count = div5Options?.maxMainCount;
    const digitConstraintNumbers = nums8;
    const candidateDiv5Count = digitConstraintNumbers.filter(n => n % 5 === 0).length;
    if (!hasSplitFiveBucketConstraint && typeof maxMainDiv5Count === 'number' && maxMainDiv5Count >= 0 && candidateDiv5Count > maxMainDiv5Count) {
      stats.div5++;
      continue;
    }

    const mainDigitConstraints = [
      { digit: 0, rule: normalizeMainDigitCountRule(mainZeroOptions), statKey: "mainZeroSet" as const },
      { digit: 5, rule: normalizeMainDigitCountRule(mainFiveOptions), statKey: "mainFiveSet" as const },
      { digit: 1, rule: normalizeMainDigitCountRule(mainOneOptions), statKey: "mainOneSet" as const },
      { digit: 2, rule: normalizeMainDigitCountRule(mainTwoOptions), statKey: "mainTwoSet" as const },
      { digit: 3, rule: normalizeMainDigitCountRule(mainThreeOptions), statKey: "mainThreeSet" as const },
      { digit: 4, rule: normalizeMainDigitCountRule(mainFourOptions), statKey: "mainFourSet" as const },
      { digit: 6, rule: normalizeMainDigitCountRule(mainSixOptions), statKey: "mainSixSet" as const },
      { digit: 7, rule: normalizeMainDigitCountRule(mainSevenOptions), statKey: "mainSevenSet" as const },
      { digit: 8, rule: normalizeMainDigitCountRule(mainEightOptions), statKey: "mainEightSet" as const },
      { digit: 9, rule: normalizeMainDigitCountRule(mainNineOptions), statKey: "mainNineSet" as const },
    ];
    let failedMainDigitConstraint = false;
    for (const { digit, rule, statKey } of mainDigitConstraints) {
      if (!rule) continue;
      const digitCount = digitConstraintNumbers.filter(n => n % 10 === digit).length;
      if (violatesMainDigitCountRule(digitCount, rule)) {
        stats[statKey]++;
        failedMainDigitConstraint = true;
        break;
      }
    }
    if (failedMainDigitConstraint) continue;

    if (digitWidthTargets.enabled) {
      const countedNumbers = digitWidthTargets.scope === "mainAndSupp" ? nums8 : main;
      const singleDigitCount = countSingleDigitNumbers(countedNumbers);
      const twoDigitCount = countedNumbers.length - singleDigitCount;
      if (singleDigitCount !== digitWidthTargets.singleDigitCount || twoDigitCount !== digitWidthTargets.twoDigitCount) {
        stats.digitWidth++;
        continue;
      }
    }

    if (repeatedTerminalDigitFamilyRule) {
      const repeatedFamilyNumbers = repeatedTerminalDigitFamilyRule.scope === "main" ? main : nums8;
      const repeatedFamilySummary = summarizeRepeatedTerminalDigitFamilies(repeatedFamilyNumbers);
      if (violatesRepeatedTerminalDigitFamilyRule(repeatedFamilySummary.repeatedCount, repeatedTerminalDigitFamilyRule)) {
        stats.repeatedTerminalFamilies++;
        continue;
      }
    }

    let oddEvenRatio: string | null = null;
    if (!matchesSelectedTerminalRule(nums8, selectedTerminalRule)) {
      if (selectedTerminalRule?.shape !== undefined && terminalRepetitionShape(nums8) !== selectedTerminalRule.shape) stats.terminalShapes++;
      else stats.terminalRuns++;
      continue;
    }
    if (terminalShapeQuotaOptions?.enabled && !(shapeQuotas[terminalRepetitionShape(nums8) ?? ""] > 0)) { stats.terminalShapes++; continue; }
    if (!satisfiesTerminalRunRule(nums8, terminalRunRuleOptions)) { stats.terminalRuns++; continue; }

    // Odd/Even ratio quota filter
    if (selectedOddEvenRatios.length > 0) {
      const odd = nums8.filter(n => n % 2 === 1).length;
      oddEvenRatio = `${odd}:${8 - odd}`;
      const quota = oddEvenQuotas[oddEvenRatio] ?? 0;
      if (quota <= 0 || (!compositionCollector && (oddEvenQuotaCounts[oddEvenRatio] ?? 0) >= quota)) { stats.oddEven++; continue; }
    }

    // Tricky rule (reject extreme all-odd/all-even patterns)
    if (useTrickyRule) {
      const odd = nums8.filter(n => n % 2 === 1).length;
      const ratio = `${odd}:${8 - odd}`;
      if (ratio === "0:8" || ratio === "8:0") { stats.tricky++; continue; }
    }

    // Repeat-mode union minimum hits
    if (recentUnion && minFromRecentUnionM > 0) {
      const ru = recentUnion; // Set<number> (non-null inside this block)
      let hits = 0;
      for (const n of nums8) if (ru.has(n)) hits++;
      if (hits < minFromRecentUnionM) { stats.repeatUnion++; continue; }
    }

    // The exact-count mode builds across all eight slots by construction, so it is checked on
    // the same basis it was planned on. Everything else is counted at the chosen scope.
    const neighbourScopedNumbers = neighbourProfileNumbersForScope({ main, supp }, neighbourCountScope);
    const neighbourCounts = exactNeighbourPlan?.countsFor(nums8);
    const passesNeighbourRule = latestNeighbourExactCounts && neighbourCounts
      ? neighbourCounts.pm1 === latestNeighbourExactCounts.pm1 && neighbourCounts.pm2 === latestNeighbourExactCounts.pm2
      : candidateSatisfiesLatestNeighbourSupport(neighbourScopedNumbers, latestNeighbourSupport);
    if (!passesNeighbourRule) {
      stats.latestNeighbourSupport++;
      continue;
    }

    // Tallied at acceptance, not here: a candidate a later filter rejects must not burn a
    // profile slot, or the run ends short with its quotas looking full.
    let neighbourProfileRatio: string | null = null;
    if (neighbourProfilePlan && neighbourProfileCloud) {
      neighbourProfileRatio = neighbourProfileKey(
        neighbourProfileForNumbers(neighbourScopedNumbers, neighbourProfileCloud),
      );
      const quota = neighbourProfileQuotas[neighbourProfileRatio] ?? 0;
      if (quota <= 0 || (!compositionCollector && (neighbourProfileQuotaCounts[neighbourProfileRatio] ?? 0) >= quota)) {
        stats.latestNeighbourProfile++;
        continue;
      }
    }

    // Recent match constraints
    if (lastDrawSet) {
      const matches = nums8.filter(n => lastDrawSet.has(n)).length;
      if (minRecentMatches > 0 && matches < minRecentMatches) {
        stats.minRecent++; continue;
      }
      // Maximum matches to last draw: reject if candidate shares too many numbers
      if (maxLastDrawMatches !== undefined && matches > maxLastDrawMatches) {
        stats.maxLastDraw++; continue;
      }
    }

    // Trend ratio filter (UP-DOWN-FLAT composition)
    if (trendMap && allowedTrendRatios && allowedTrendRatios.length) {
      let u = 0, d = 0, f = 0;
      for (const n of nums8) {
        const tc = trendMap.get(n) || 'FLAT';
        if (tc === 'UP') u++;
        else if (tc === 'DOWN') d++;
        else f++;
      }
      const tag = `${u}-${d}-${f}`;
      if (!allowedTrendRatios.includes(tag)) {
        stats.trendRatio++; continue;
      }
    }

    // Restrict rejects here; Boost adds a final survivor-ranking bonus in App.
    if (patternOptions?.constraints?.length && patternOptions?.mode === 'restrict') {
      const sumTol = Math.max(0, patternOptions?.sumTolerance ?? 0);
      const m = countCandidateWindowPatternMatches({ main, supp }, patternOptions.constraints, sumTol);
      if (m === 0) {
        stats.patternConstraint++;
        if (DEBUG) console.log('[generateCandidates] pattern reject', { main, supp });
        continue;
      }
    }

    // Entropy / distance / similarity filters
    if (knobs.enableEntropy && entropy({ main, supp }) < entropyThreshold) { stats.entropy++; continue; }
    const candidateMainMask = (knobs.enableHamming || knobs.enableJaccard) ? toBitmask(main) : 0n;
    if (knobs.enableHamming && minHammingBit(candidateMainMask, main.length, histBitmasks) < hammingThreshold) { stats.hamming++; continue; }
    if (knobs.enableJaccard && maxJaccardBit(candidateMainMask, main.length, histBitmasks) > jaccardThreshold) { stats.jaccard++; continue; }

    let candidateOGA: number | null = null;
    if (minOGAFloorEnabled) {
      candidateOGA = computeOGA(nums8, history, spokeCount);
    }

    if (ogaBiasOptions?.enabled) {
      const baseline = ogaBiasOptions.baselineHistory ?? history;
      const forecastCandidateOGA = baseline === history && candidateOGA !== null
        ? candidateOGA : computeOGA(nums8, baseline, spokeCount);
      if (ogaDecileGate.selected) {
        const check = ogaDecileAcceptance(forecastCandidateOGA, ogaDecileGate, rng);
        if (!check.accepted) {
          if (check.probability === 0) ogaDecileChecks.unselectedOrZero += 1;
          else ogaDecileChecks.weightedRejects += 1;
          stats.ogaBias++;
          continue;
        }
        ogaDecileChecks.passed += 1;
      } else {
        // Broad bands apply only when no detailed OGA deciles are selected.
        const pb = ogaBiasOptions.preferredBand ?? 'auto';
        const bands = ogaBiasOptions.bands ?? { low: 0.1, mid: 0.8, high: 0.1 };
        // Compute p10/p90 proxies if available from deciles
        const th = ogaBiasOptions.deciles?.thresholds;
        const p10 = th && th[0] !== undefined ? th[0] : undefined;
        const p90 = th && th[8] !== undefined ? th[8] : undefined;
        if (p10 !== undefined && p90 !== undefined) {
          const band = forecastCandidateOGA <= p10 ? 'low' : forecastCandidateOGA >= p90 ? 'high' : 'mid';
          const targetBand: 'low' | 'mid' | 'high' = pb === 'auto'
            ? (bands.low >= bands.mid && bands.low >= bands.high ? 'low' : (bands.mid >= bands.high ? 'mid' : 'high'))
            : pb;
          if (band !== targetBand) { stats.ogaBias++; continue; }
        } else {
          // Probabilistic fallback
          const targetBand: 'low' | 'mid' | 'high' = pb === 'auto'
            ? (bands.low >= bands.mid && bands.low >= bands.high ? 'low' : (bands.mid >= bands.high ? 'mid' : 'high'))
            : pb;
          const acceptProb = targetBand === 'low' ? bands.low : targetBand === 'mid' ? bands.mid : bands.high;
          if (!(rng() < acceptProb)) { stats.ogaBias++; continue; }
        }
      }
    }

    if (minOGAFloorEnabled && candidateOGA !== null) {
      const percentile = getOGAPercentile(candidateOGA, finitePastOGAScores);
      if (percentile < normalizedMinOGAPercentile) {
        stats.ogaBias++;
        continue;
      }
    }

    // ACCEPT
    // Deduplicate: reject if this exact main+supp combo was already accepted
    const candidateKey = `${main.join(',')};${supp.join(',')}`;
    if (seenKeys.has(candidateKey)) { continue; }
    seenKeys.add(candidateKey);
    if (!compositionCollector) recordBucketCoverageAcceptedSignature(nums8);

    let patternMatches = 0;
    if (patternOptions?.constraints?.length) {
      const sumTol = Math.max(0, patternOptions?.sumTolerance ?? 0);
      patternMatches = countCandidateWindowPatternMatches({ main, supp }, patternOptions.constraints, sumTol);
    }
    const candidate: CandidateSet = { main, supp, patternMatches };
    if (scoringGenerationProfile?.enabled) {
      const scoringEvidence = scoreCandidateWithScoringProfile(candidate, scoringGenerationProfile);
      candidate.scoreEvidence = scoringEvidence.normalizedScore;
      candidate.scoreEvidenceTrace = scoringEvidence.trace;
      if (scoringEvidence.trace.length > 0) {
        candidate.trace = [...(candidate.trace ?? []), ...scoringEvidence.trace];
      }
    }
    if (d1TerminalMomentumProfile?.enabled) {
      const terminalMomentumEvidence = scoreD1TerminalMomentumCandidate(nums8, d1TerminalMomentumProfile);
      candidate.d1TerminalMomentumHits = terminalMomentumEvidence.hits;
      candidate.d1TerminalMomentumScore = terminalMomentumEvidence.normalizedScore;
      candidate.d1TerminalMomentumTrace = terminalMomentumEvidence.trace;
      if (terminalMomentumEvidence.trace.length > 0) {
        candidate.trace = [...(candidate.trace ?? []), ...terminalMomentumEvidence.trace];
      }
    }
    if (compositionCollector) {
      if (!compositionCollector.add(candidate)) { if (runAllocation) stats.terminalRuns++; else stats.terminalShapes++; continue; }
    } else candidates.push(candidate);
    if (oddEvenRatio && !compositionCollector) {
      oddEvenQuotaCounts[oddEvenRatio] = (oddEvenQuotaCounts[oddEvenRatio] ?? 0) + 1;
    }
    if (neighbourProfileRatio && !compositionCollector) {
      neighbourProfileQuotaCounts[neighbourProfileRatio] = (neighbourProfileQuotaCounts[neighbourProfileRatio] ?? 0) + 1;
    }
    stats.accepted++;
    // Only an acceptance moves a bucket count, so this is the one place it can change.
    exhaustedSystem = exhaustedQuotaSystem();
    maybeEmitProgress();
  }

  stats.totalAttempts = attempts;
  if (terminalRunRuleOptions?.enabled && terminalRunRuleOptions.mode === "requireAll") {
    traceSetter(`[TRACE] Terminal run require-all results: ${acceptedCount()}/${num} passing rows; runs ${terminalRunRuleOptions.selectedRuns.join(", ")}; rejected for exact-run mismatch ${stats.terminalRuns}. No sub-run credit or rule relaxation.`);
  }
  if (compositionCollector && runAllocation && terminalRunRuleOptions) {
    candidates = compositionCollector.values();
    bucketCoverageAcceptedSignatures.clear();
    candidates.forEach((candidate) => recordBucketCoverageAcceptedSignature([...candidate.main, ...candidate.supp]));
    const counts: Record<string, number> = {};
    candidates.forEach((candidate) => {
      const ratio = `${[...candidate.main, ...candidate.supp].filter((n) => n % 2 === 1).length}:${[...candidate.main, ...candidate.supp].filter((n) => n % 2 === 0).length}`;
      oddEvenQuotaCounts[ratio] = (oddEvenQuotaCounts[ratio] ?? 0) + 1;
      if (candidate.terminalRunQuota) counts[candidate.terminalRunQuota] = (counts[candidate.terminalRunQuota] ?? 0) + 1;
    });
    const warning = (compositionCollector as RunCompositionQuotaCollector<CandidateSet>).warning;
    if (warning) warnings.push(warning);
    if (candidates.length < num) warnings.push(`Terminal run joint allocation kept ${candidates.length}/${num}; assigned targets were not relaxed. Bounded search or other filters may cause a shortfall`);
    traceSetter(`[TRACE] Terminal run quotas results: ${Object.entries(runQuotas).map(([run, count]) => `${run}=${counts[run] ?? 0}/${count}`).join(", ")}; ${candidates.length}/${num} verified rows; rejects/reserve limits ${stats.terminalRuns}. ${warning ?? "Each candidate counted once; no sub-run credit."}`);
  } else if (compositionCollector && terminalShapeQuotaOptions) {
    candidates = compositionCollector.values();
    bucketCoverageAcceptedSignatures.clear();
    candidates.forEach((candidate) => recordBucketCoverageAcceptedSignature([...candidate.main, ...candidate.supp]));
    const allocation = applyCompositionQuotas(candidates, num, selectedOddEvenRatios, ratioOptions ?? [], terminalShapeQuotaOptions);
    Object.assign(oddEvenQuotaCounts, allocation.ratioCounts);
    if (allocation.warning) warnings.push(allocation.warning);
    traceSetter(`[TRACE] Terminal shape quotas results: kept ${candidates.length}/${num}; ${Object.entries(allocation.shapeCounts).map(([shape, count]) => `${shape}=${count}/${shapeQuotas[shape]}`).join(", ")}; rejects or quota-reserve attempts ${stats.terminalShapes}.`);
  }

  if (exhaustedSystem !== null && acceptedCount() < num) {
    // Said plainly, because stopping early without a reason would look like a silent shortfall.
    warnings.push(`Stopped at ${acceptedCount()}/${num} after ${attempts} attempts: every ${exhaustedSystem} bucket is at the lower of its quota and the rows this selection can form, so no further candidate could be accepted. Raising the attempt multiplier cannot change this. Widen the number pool, or ask for a smaller over-generation pool.`);
    traceSetter(`[TRACE] Generation stopped early: every ${exhaustedSystem} bucket is full at ${acceptedCount()}/${num}; ${attempts} attempts used of a ${maxAttempts} budget. A candidate must satisfy every active quota system, so one exhausted system admits nothing further.`);
  } else if (candidates.length < num && attempts >= maxAttempts) {
     warnings.push(`Stopped after ${attempts} attempts; generated ${candidates.length}/${num}. Consider loosening constraints (e.g., main ending-digit max rules) or increasing attempt multiplier (currently ${effectiveAttemptMultiplier}).`);
   }
  if (selectedOddEvenRatios.length > 0) {
    const shortfalls = Object.entries(oddEvenQuotas)
      .map(([ratio, quota]) => ({ ratio, missing: quota - (oddEvenQuotaCounts[ratio] ?? 0) }))
      .filter((item) => item.missing > 0);
    if (shortfalls.length > 0) {
      warnings.push(`Odd/even ratio quotas short by ${shortfalls.map((item) => `${item.ratio}:${item.missing}`).join(", ")}. Loosen filters or increase attempt multiplier to preserve the requested percentage split.`);
    }
  }
 
   // Trace ending-digit enforcement summary for debugging/visibility
   if (!hasSplitFiveBucketConstraint && typeof div5Options?.maxMainCount === 'number' && div5Options.maxMainCount >= 0) {
    traceSetter(`[TRACE] Divisible-by-5 rule: candidate max=${div5Options.maxMainCount} rejects=${stats.div5}`);
  }
   [
    { label: "0-ending candidate rule {10,20,30,40}", rule: normalizeMainDigitCountRule(mainZeroOptions), rejects: stats.mainZeroSet },
    { label: "5-ending candidate rule {5,15,25,35,45}", rule: normalizeMainDigitCountRule(mainFiveOptions), rejects: stats.mainFiveSet },
    { label: "1-ending candidate rule {1,11,21,31,41}", rule: normalizeMainDigitCountRule(mainOneOptions), rejects: stats.mainOneSet },
    { label: "2-ending candidate rule {2,12,22,32,42}", rule: normalizeMainDigitCountRule(mainTwoOptions), rejects: stats.mainTwoSet },
    { label: "3-ending candidate rule {3,13,23,33,43}", rule: normalizeMainDigitCountRule(mainThreeOptions), rejects: stats.mainThreeSet },
    { label: "4-ending candidate rule {4,14,24,34,44}", rule: normalizeMainDigitCountRule(mainFourOptions), rejects: stats.mainFourSet },
    { label: "6-ending candidate rule {6,16,26,36}", rule: normalizeMainDigitCountRule(mainSixOptions), rejects: stats.mainSixSet },
    { label: "7-ending candidate rule {7,17,27,37}", rule: normalizeMainDigitCountRule(mainSevenOptions), rejects: stats.mainSevenSet },
    { label: "8-ending candidate rule {8,18,28,38}", rule: normalizeMainDigitCountRule(mainEightOptions), rejects: stats.mainEightSet },
    { label: "9-ending candidate rule {9,19,29,39}", rule: normalizeMainDigitCountRule(mainNineOptions), rejects: stats.mainNineSet },
  ].forEach(({ label, rule, rejects }) => {
    if (rule) {
      traceSetter(`[TRACE] ${label}: ${formatMainDigitCountRule(rule)} rejects=${rejects}`);
    }
  });
  if (ogaBiasOptions?.enabled && ogaDecileGate.selected) {
    traceSetter(`[TRACE] OGA decile gate results: unselected/zero-weight rejects ${ogaDecileChecks.unselectedOrZero}; weighted rejects ${ogaDecileChecks.weightedRejects}; gate passes ${ogaDecileChecks.passed}. No broad-band fallback; gate passes are not final accepted-row counts.`);
  }
  if (digitWidthTargets.enabled) {
    traceSetter(
      `[TRACE] Digit-width rule: ${digitWidthTargets.singleDigitPercent}%/${digitWidthTargets.twoDigitPercent}% ${formatDigitWidthScopeLabel(digitWidthTargets.scope)} -> target ${digitWidthTargets.singleDigitCount}/${digitWidthTargets.twoDigitCount} rejects=${stats.digitWidth}`
    );
  }
  if (repeatedTerminalDigitFamilyRule) {
    const acceptedCandidateCount = Math.max(1, candidates.length);
    const familyCounts = candidates.reduce((sum, candidate) => {
      const numbers = repeatedTerminalDigitFamilyRule.scope === "main"
        ? candidate.main
        : [...candidate.main, ...candidate.supp];
      return sum + summarizeRepeatedTerminalDigitFamilies(numbers).repeatedCount;
    }, 0);
    traceSetter(
      `[TRACE] Repeated Terminal Digit Families rule: ${formatRepeatedTerminalDigitFamilyRule(repeatedTerminalDigitFamilyRule)} rejects=${stats.repeatedTerminalFamilies}; accepted repeated-family count ${familyCounts} (${(familyCounts / acceptedCandidateCount).toFixed(2)} per candidate)`
    );
  }
  if (suppExcludedSet.size > 0 && stats.suppExcluded > 0) {
    traceSetter(`[TRACE] Supp-only exclusions: rejected ${stats.suppExcluded} row(s) that put a barred number in a supp slot. Every path now draws all eight numbers from one pool, so the bar is enforced here rather than by a separate supplementary pool.`);
  }
  if (neighbourProfilePlan) {
    const accepted = Object.entries(neighbourProfileQuotaCounts)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, count]) => `${key}:${count}`).join(", ") || "none";
    const missing = Object.entries(neighbourProfileQuotas)
      .map(([key, quota]) => ({ key, short: quota - (neighbourProfileQuotaCounts[key] ?? 0) }))
      .filter(({ short }) => short > 0);
    traceSetter(`[TRACE] ${latestNeighbourTraceTag} profile results over ${neighbourProfileScopeLabel(neighbourCountScope)}: accepted ${accepted}; rejected for a full or unallocated profile ${stats.latestNeighbourProfile}.`);
    if (missing.length > 0) {
      traceSetter(`[TRACE] ${latestNeighbourTraceTag} profile unmet: ${missing.map(({ key, short }) => `${key} short ${short}`).join(", ")}. Reported rather than back-filled from another profile.`);
    }
  }
  if (latestNeighbourExactCounts) {
    traceSetter(`[TRACE] Latest neighbour separate counts results: ${candidates.length} accepted with ${formatLatestNeighbourExactCounts(latestNeighbourExactCounts)}; rejects=${stats.latestNeighbourSupport}.`);
  } else if (latestNeighbourSupport.enabled) {
    const acceptedCandidateCount = Math.max(1, candidates.length);
    const hits = candidates.reduce((sum, candidate) => {
      return sum + [...candidate.main, ...candidate.supp].filter((number) => latestNeighbourSupportSet.has(number)).length;
    }, 0);
    traceSetter(
      `[TRACE] ${latestNeighbourTraceTag} results: eligible=${latestNeighbourSupport.targetNumbers.length} rejects=${stats.latestNeighbourSupport} accepted-hits=${hits} (${(hits / acceptedCandidateCount).toFixed(2)} per accepted candidate)`
    );
  }
  if (bucketCoveragePreview.enabled) {
    const denominator = bucketCoveragePreview.mode === "full" ? bucketCoveragePreview.burden : bucketCoverageAcceptedSignatures.size;
    const coverageText = bucketCoveragePreview.mode === "full"
      ? `${bucketCoverageAcceptedSignatures.size}/${Math.max(1, denominator)} accepted coverage signature${bucketCoverageAcceptedSignatures.size === 1 ? "" : "s"}`
      : `${bucketCoverageAcceptedSignatures.size} accepted sampled coverage signature${bucketCoverageAcceptedSignatures.size === 1 ? "" : "s"}`;
    traceSetter(
      `[TRACE] Bucket Coverage Planner results: mode ${bucketCoveragePreview.mode}; planned attempts ${bucketCoveragePlannedAttempts}; ${coverageText}; planner fallbacks ${bucketCoverageFallbacks}. Final filters can still reduce coverage.`
    );
  }
  if (monthlyQuotaRule && !monthlyQuotaRule.inactive) {
    const shortfalls = Object.entries(monthlyQuotaShortfallTotals)
      .filter(([, amount]) => (amount ?? 0) > 0)
      .map(([key, amount]) => `${key}:${amount}`);
    traceSetter(
      `[TRACE] Acceptance Needs minimums over the drawn eight: required `
      + MONTHLY_BUCKET_KEYS.filter((key) => monthlyQuotaRule.required[key] > 0)
        .map((key) => `${key}>=${monthlyQuotaRule.required[key]}`).join(" ")
      + `; clicked total ${monthlyQuotaRule.clickedTotal} of 8`
      + (monthlyQuotaRule.clickedBucketsOnly
        ? "; the selection fills a whole draw, so every number must come from a clicked bucket and each minimum is also a ceiling"
        : "; unclicked buckets stay open")
      + (shortfalls.length
        ? `; candidates rejected or kept short by bucket: ${shortfalls.join(", ")}`
        : "; no candidate fell short of a minimum")
      + (monthlyQuotaSatisfiable
        ? ""
        : "; THIS SELECTION CANNOT BE MET: it asks for more than eight numbers in total, or for more"
          + " from a bucket than that bucket holds after exclusions, so the minimums are reported"
          + " rather than enforced and the candidates below fall short of what was asked")
      + (monthlyAllowShortfall
        ? `; shortfall allowed, ${monthlyQuotaShortfallKept} kept short`
        : "; shortfall rejected")
      + ". Minimums shape which candidates are produced, never the chance of any number being drawn.",
    );
  }
  if (strictDroughtQuotaOptions?.enabled) {
    const acceptedCandidateCount = Math.max(1, candidates.length);
    const hits = candidates.reduce((sum, candidate) => (
      sum + [...candidate.main, ...candidate.supp].filter((number) => strictDroughtQuotaSet.has(number)).length
    ), 0);
    traceSetter(
      `[TRACE] Strict drought quota results: effective minimum ${strictDroughtQuotaMin}; eligible=${strictDroughtQuotaNumbers.length}; rejects=${stats.strictDroughtQuota}; accepted-hits=${hits} (${(hits / acceptedCandidateCount).toFixed(2)} per accepted candidate)`
    );
  }
  if (droughtEvidenceGovernorProfile?.userEnabled) {
    const acceptedCandidateCount = Math.max(1, candidates.length);
    const boostedSet = new Set(droughtEvidenceGovernorProfile.boostedNumbers);
    const candidateCounts = new Map<number, number>();
    const hits = candidates.reduce((sum, candidate) => (
      sum + [...candidate.main, ...candidate.supp].filter((number) => {
        candidateCounts.set(number, (candidateCounts.get(number) ?? 0) + 1);
        return boostedSet.has(number);
      }).length
    ), 0);
    const activeLabel = droughtEvidenceGovernorProfile.active
      ? `active families ${droughtEvidenceGovernorProfile.activeFamilies.join("+") || "none"}`
      : "observe-only";
    traceSetter(
      `[TRACE] Drought Evidence Governor results: ${activeLabel}; boosted=${droughtEvidenceGovernorProfile.boostedNumbers.length}; accepted-hits=${hits} (${(hits / acceptedCandidateCount).toFixed(2)} per accepted candidate); soft boost only.`
    );
    if (droughtEvidenceGovernorProfile.numberDetails.length > 0) {
      const ledger = droughtEvidenceGovernorProfile.numberDetails
        .slice(0, 16)
        .map((detail) => {
          const family = detail.families.join("+") || "none";
          const strict = detail.strictRank
            ? `strict r${detail.strictRank}${detail.strictDrought !== null ? `/d${detail.strictDrought}` : ""}`
            : "strict -";
          const empirical = detail.empiricalRank
            ? `emp r${detail.empiricalRank}${detail.empiricalDrought !== null ? `/d${detail.empiricalDrought}` : ""}`
            : "emp -";
          return `${detail.number} ${family} ${strict} ${empirical} ${detail.bucketLabel} ×${detail.multiplier.toFixed(2)} (${detail.weightSource}) accepted-pool count ${candidateCounts.get(detail.number) ?? 0}`;
        })
        .join(" | ");
      traceSetter(`[TRACE] Drought Evidence Governor ledger: ${ledger}`);
    }
  }
  if (monthlyBucketTransitionGovernorProfile?.userEnabled) {
    const acceptedCandidateCount = Math.max(1, candidates.length);
    const boostedSet = new Set(monthlyBucketTransitionGovernorProfile.boostedNumbers);
    const candidateCounts = new Map<number, number>();
    const hits = candidates.reduce((sum, candidate) => (
      sum + [...candidate.main, ...candidate.supp].filter((number) => {
        if (!boostedSet.has(number)) return false;
        candidateCounts.set(number, (candidateCounts.get(number) ?? 0) + 1);
        return true;
      }).length
    ), 0);
    traceSetter(
      `[TRACE] Monthly Bucket Transition Governor results: ${monthlyBucketTransitionGovernorProfile.active ? `active ${monthlyBucketTransitionGovernorProfile.internalStrength}` : "observe-only"}; boosted=${monthlyBucketTransitionGovernorProfile.boostedNumbers.length}; accepted-hits=${hits} (${(hits / acceptedCandidateCount).toFixed(2)} per accepted candidate); soft boost only.`
    );
    if (monthlyBucketTransitionGovernorProfile.numberDetails.length > 0) {
      const ledger = monthlyBucketTransitionGovernorProfile.numberDetails
        .map((detail) => `${detail.number} ${detail.bucketLabel} ×${detail.multiplier.toFixed(2)} ${detail.reason} accepted-pool count ${candidateCounts.get(detail.number) ?? 0}`)
        .join(" | ");
      traceSetter(`[TRACE] Monthly Bucket Transition Governor ledger: ${ledger}`);
    }
  }
  if (empiricalDroughtQuotaOptions?.enabled) {
    const acceptedCandidateCount = Math.max(1, candidates.length);
    const hits = candidates.reduce((sum, candidate) => (
      sum + [...candidate.main, ...candidate.supp].filter((number) => empiricalDroughtQuotaSet.has(number)).length
    ), 0);
    traceSetter(
      `[TRACE] Empirical drought quota results: effective minimum ${empiricalDroughtQuotaMin}; eligible=${empiricalDroughtQuotaNumbers.length}; rejects=${stats.empiricalDroughtQuota}; accepted-hits=${hits} (${(hits / acceptedCandidateCount).toFixed(2)} per accepted candidate)`
    );
  }
  if (activeMainDigitBoosts.length > 0) {
    const acceptedCandidateCount = Math.max(1, candidates.length);
    const boostOutcomeSummary = activeMainDigitBoosts.map(({ digit, scope, boost }) => {
      const hits = candidates.reduce((sum, candidate) => {
        const matchingHits = [...candidate.main, ...candidate.supp].filter((n) => {
          if (n % 10 !== digit) return false;
          return scope === 'single-digit' ? n >= 1 && n <= 9 : n >= 10 && n <= 45;
        }).length;
        return sum + matchingHits;
      }, 0);
      return `bucket ${digit} ${scope} boost +${boost} produced ${hits} accepted candidate hit${hits === 1 ? '' : 's'} (${(hits / acceptedCandidateCount).toFixed(2)} per candidate)`;
    }).join(' | ');
    traceSetter(`[TRACE] Ending-digit boost results: ${boostOutcomeSummary}`);
  }
  if (activeMonthEndCarryOverEntries.length > 0) {
    const acceptedCandidateCount = Math.max(1, candidates.length);
    const carryOverSummary = candidates.reduce((acc, candidate) => {
      const scored = scoreMonthEndCarryOverCandidate([...candidate.main, ...candidate.supp], monthEndCarryOverWeights);
      acc.hits += scored.hits;
      acc.score += scored.normalizedScore;
      return acc;
    }, { hits: 0, score: 0 });
    traceSetter(
      `[TRACE] Month-end carry-over results: ${carryOverSummary.hits} weighted hit${carryOverSummary.hits === 1 ? '' : 's'} across ${candidates.length} accepted candidates (${(carryOverSummary.hits / acceptedCandidateCount).toFixed(2)} per candidate, avg ranking score ${(carryOverSummary.score / acceptedCandidateCount * 100).toFixed(1)}%)`
    );
  }
  if (d1TerminalMomentumProfile?.enabled) {
    const acceptedCandidateCount = Math.max(1, candidates.length);
    const terminalMomentumSummary = candidates.reduce((acc, candidate) => {
      const evidence = scoreD1TerminalMomentumCandidate([...candidate.main, ...candidate.supp], d1TerminalMomentumProfile);
      acc.hits += evidence.hits;
      acc.score += evidence.normalizedScore;
      return acc;
    }, { hits: 0, score: 0 });
    traceSetter(
      `[TRACE] D1 Terminal Momentum SGI results: ${terminalMomentumSummary.hits} soft-weighted hit${terminalMomentumSummary.hits === 1 ? "" : "s"} across ${candidates.length} accepted candidates (${(terminalMomentumSummary.hits / acceptedCandidateCount).toFixed(2)} per candidate, avg evidence ${(terminalMomentumSummary.score / acceptedCandidateCount * 100).toFixed(1)}%)`
    );
  }

  if (DEBUG) {
    console.log('[generateCandidates] rejection stats', stats);
  }

  // Final guard on the draw rule, placed here because it is the one point every
  // path into `candidates` passes through - the direct push and the composition
  // collector alike. Six mains and two supplementaries, all eight distinct, all
  // from the one pool of 45. A candidate that breaks it means a constructor above
  // is wrong, so it is discarded and said out loud rather than handed back. Run
  // before the slice, so a discard costs a candidate from the surplus rather than
  // from the count the user asked for.
  const drawRuleBreaches: string[] = [];
  const lawfulCandidates = candidates.filter((candidate) => {
    const failure = describeDrawRuleFailure(candidate.main, candidate.supp);
    if (!failure) return true;
    drawRuleBreaches.push(`${candidate.main.join(",")} + ${candidate.supp.join(",")} (${failure})`);
    return false;
  });
  if (drawRuleBreaches.length > 0) {
    stats.drawRule = drawRuleBreaches.length;
    traceSetter(
      `[TRACE] DRAW RULE BREACH: ${drawRuleBreaches.length} candidate(s) discarded before returning. `
      + `A candidate must be six mains and two supplementaries, all eight distinct, drawn from the one pool of 45; `
      + `the supplementaries come from the 39 the mains leave, never from a pool of their own. `
      + `This is a fault in candidate construction, not a user setting: ${drawRuleBreaches.slice(0, 3).join("; ")}`
      + `${drawRuleBreaches.length > 3 ? ` and ${drawRuleBreaches.length - 3} more` : ""}.`,
    );
  }
  const acceptedCandidates = lawfulCandidates.slice(0, num);
  stats.accepted = acceptedCandidates.length;
  const ratioSummary = summarizeOddEvenRatios(
    acceptedCandidates,
    num,
    attempts,
    selectedOddEvenRatios.length > 0 ? oddEvenQuotas : undefined
  );

  return {
    candidates: acceptedCandidates,
    ratioSummary,
    quotaWarning: warnings.length ? warnings.join(" ") : undefined,
    rejectionStats: stats
  };
}
