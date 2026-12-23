/**
 * Web Worker for candidate generation.
 * Runs generateCandidates off the main thread so the UI stays responsive.
 *
 * Message protocol:
 *   Main → Worker:  { type: "generate", id: string, args: SerializedArgs }
 *   Worker → Main:  { type: "trace", id: string, msg: string }
 *   Worker → Main:  { type: "partial", id: string, result: GenerateCandidatesResult }
 *   Worker → Main:  { type: "result", id: string, result: GenerateCandidatesResult }
 *   Worker → Main:  { type: "error", id: string, error: string }
 */

import { generateCandidates } from "../generateCandidates";
import type { GroupMode } from "../lib/numberGroupBias";
import { seededRandom } from "../lib/settingsTransparency";
import type {
  EmpiricalDroughtQuotaGenerationOptions,
  GenerateCandidateRatioOption,
  GenerateCandidatesResult,
  StrictDroughtQuotaGenerationOptions,
} from "../generateCandidates";
import type { ScoringGenerationProfile } from "../lib/scoringGenerationInfluence";
import type { LatestNeighbourSupportOptions } from "../lib/latestNeighbourSupport";
import type { D1TerminalMomentumGenerationProfile } from "../lib/d1TerminalMomentumInfluence";
import type { DroughtEvidenceGovernorProfile } from "../lib/droughtEvidenceGovernor";
import type { TerminalDigitSelectionBoost } from "../lib/terminalDigitSelectionBoost";
import type { MonthlyBucketTransitionGovernorProfile } from "../lib/monthlyBucketTransitionGovernor";
import type { MonthlyBucketKey } from "../lib/monthlyDrawSummary";
import type { RepeatedTerminalDigitFamilyOptions } from "../lib/repeatedTerminalDigitFamilies";
import type { TerminalShapeQuotaOptions } from "../lib/terminalShapeQuotas";
import type { SelectedTerminalRule } from "../lib/selectedTerminalRule";
import type { TerminalRunRuleOptions } from "../lib/terminalDigitRuns";
import type { OgaForecastBiasOptions } from "../lib/ogaDecileAcceptance";

/** Monthly bucket options with arrays instead of Sets (for structured clone) */
interface SerializedMonthlyBucketOptions {
  fillScope?: "entry" | "draw";
  constraints: {
    undrawn: number; times1: number; times2: number; times3: number;
    times4: number; times5: number; times6: number; times7: number; times8: number;
  };
  buckets: {
    undrawn: number[]; times1: number[]; times2: number[]; times3: number[];
    times4: number[]; times5: number[]; times6: number[]; times7: number[];
    times8: number[];
  };
  allowShortfall?: boolean;
  boostPenalize?: boolean;
  selectedNumbersByBucket?: {
    undrawn: number[]; times1: number[]; times2: number[]; times3: number[];
    times4: number[]; times5: number[]; times6: number[]; times7: number[];
    times8: number[];
  };
  selectedNumberBiasEnabled?: boolean;
  bucketCoveragePlanner?: {
    enabled?: boolean;
    ignoredBucketKeys?: MonthlyBucketKey[];
    maxFullCoverage?: number;
    maxSampledCoverage?: number;
  };
}

type MainDigitCountMode = "atLeast" | "exactly" | "atMost";

interface MainDigitConstraintOptions {
  maxCount?: number;
  countMode?: MainDigitCountMode;
  targetCount?: number;
  boost?: number;
  singleDigitBoost?: number;
  twoDigitBoost?: number;
}

type MainDecadeBiases = Partial<Record<"decade0x" | "decade1x" | "decade2x" | "decade3x" | "decade4x", number>>;
type MainGroupBiases = { mode: GroupMode; biases?: Partial<Record<string, number>> };

interface DigitWidthConstraintOptions {
  enabled?: boolean;
  singleDigitPercent?: number;
  scope?: "main" | "mainAndSupp";
}

export interface GenerateWorkerArgs {
  randomSeed?: number;
  num: number;
  history: any[];
  knobs: any;
  excludedNumbers: number[];
  selectedOddEvenRatios: string[];
  useTrickyRule: boolean;
  minOGAPercentile: number;
  pastOGAScores: number[];
  forcedNumbers: number[];
  selectedNumbersForBoost: number[];
  selectedBoostOptions: { enabled?: boolean; factor?: number } | undefined;
  entropyThreshold: number;
  hammingThreshold: number;
  jaccardThreshold: number;
  lambda: number;
  ratioOptions?: GenerateCandidateRatioOption[];
  minRecentMatches: number;
  recentMatchBias: number;
  repeatWindowSizeW: number;
  minFromRecentUnionM: number;
  trendMapEntries?: [number, string][];
  allowedTrendRatios?: string[];
  sumFilter?: { enabled?: boolean; min?: number; max?: number; includeSupp?: boolean };
  patternOptions?: any;
  ogaBiasOptions?: OgaForecastBiasOptions;
  div5Options?: { maxMainCount?: number };
  mainZeroOptions?: MainDigitConstraintOptions;
  mainFiveOptions?: MainDigitConstraintOptions;
  mainOneOptions?: MainDigitConstraintOptions;
  mainTwoOptions?: MainDigitConstraintOptions;
  mainThreeOptions?: MainDigitConstraintOptions;
  mainFourOptions?: MainDigitConstraintOptions;
  mainSixOptions?: MainDigitConstraintOptions;
  mainSevenOptions?: MainDigitConstraintOptions;
  mainEightOptions?: MainDigitConstraintOptions;
  mainNineOptions?: MainDigitConstraintOptions;
  mainDecadeBiases?: MainDecadeBiases;
  digitWidthConstraint?: DigitWidthConstraintOptions;
  monthlyBucketOptions?: SerializedMonthlyBucketOptions;
  attemptMultiplier?: number;
  ogaSpokeCount?: number;
  maxLastDrawMatches?: number;
  /** Per-number boost from monthly repeat bias; plain object (numeric keys). */
  monthlyRepeatBiasWeights?: Record<number, number>;
  /** Per-number month-end carry-over weights for active early-month numbers. */
  monthEndCarryOverWeights?: Record<number, number>;
  /** Serializable Numbers diagnostic evidence profile for generation weighting. */
  scoringGenerationProfile?: ScoringGenerationProfile;
  /** Serializable D1 terminal momentum profile for soft generation weighting. */
  d1TerminalMomentumProfile?: D1TerminalMomentumGenerationProfile;
  /** Default-off experimental latest-draw neighbour support rule. */
  latestNeighbourSupportOptions?: LatestNeighbourSupportOptions;
  /** Default-off strict drought-break shortlist quota. */
  strictDroughtQuotaOptions?: StrictDroughtQuotaGenerationOptions;
  /** Default-off empirical drought-hazard shortlist quota. */
  empiricalDroughtQuotaOptions?: EmpiricalDroughtQuotaGenerationOptions;
  /** Default-off automatic drought evidence weighting. Soft boost only. */
  droughtEvidenceGovernorProfile?: DroughtEvidenceGovernorProfile;
  /** Default-off automatic monthly bucket transition weighting. Soft boost only. */
  monthlyBucketTransitionGovernorProfile?: MonthlyBucketTransitionGovernorProfile;
  /** Default-off hard rule for repeated terminal digit families. */
  repeatedTerminalDigitFamiliesOptions?: RepeatedTerminalDigitFamilyOptions;
  terminalShapeQuotaOptions?: TerminalShapeQuotaOptions;
  terminalRunRuleOptions?: TerminalRunRuleOptions;
  selectedTerminalRule?: SelectedTerminalRule;
  terminalDigitBoost?: TerminalDigitSelectionBoost;
  /** Numbers barred from the two supplementary slots only; still available to the played six. */
  suppExcludedNumbers?: readonly number[];
  mainGroupBiases?: MainGroupBiases;
}

function deserializeMonthlyBuckets(
  opts: SerializedMonthlyBucketOptions | undefined
) {
  if (!opts) return undefined;
  return {
    fillScope: opts.fillScope,
    constraints: opts.constraints,
    buckets: {
      undrawn: new Set(opts.buckets.undrawn),
      times1: new Set(opts.buckets.times1),
      times2: new Set(opts.buckets.times2),
      times3: new Set(opts.buckets.times3),
      times4: new Set(opts.buckets.times4),
      times5: new Set(opts.buckets.times5),
      times6: new Set(opts.buckets.times6),
      times7: new Set(opts.buckets.times7),
      times8: new Set(opts.buckets.times8),
    },
    allowShortfall: opts.allowShortfall,
    boostPenalize: opts.boostPenalize,
    selectedNumbersByBucket: opts.selectedNumbersByBucket
      ? {
          undrawn: [...opts.selectedNumbersByBucket.undrawn],
          times1: [...opts.selectedNumbersByBucket.times1],
          times2: [...opts.selectedNumbersByBucket.times2],
          times3: [...opts.selectedNumbersByBucket.times3],
          times4: [...opts.selectedNumbersByBucket.times4],
          times5: [...opts.selectedNumbersByBucket.times5],
          times6: [...opts.selectedNumbersByBucket.times6],
          times7: [...opts.selectedNumbersByBucket.times7],
          times8: [...opts.selectedNumbersByBucket.times8],
        }
      : undefined,
    selectedNumberBiasEnabled: opts.selectedNumberBiasEnabled,
    bucketCoveragePlanner: opts.bucketCoveragePlanner,
  };
}

const ctx = self as unknown as Worker;

ctx.addEventListener("message", (e: MessageEvent) => {
  const { type, id, args } = e.data as {
    type: "generate";
    id: string;
    args: GenerateWorkerArgs;
  };

  if (type !== "generate") return;

  try {
    // Reconstruct trendMap from entries
    const trendMap = args.trendMapEntries
      ? new Map<number, any>(args.trendMapEntries)
      : undefined;

    // Reconstruct monthly bucket Sets
    const monthlyBucketOptions = deserializeMonthlyBuckets(args.monthlyBucketOptions);

    // Trace callback: send each trace message back to main thread
    const traceSetter = (msg: string) => {
      ctx.postMessage({ type: "trace", id, msg });
    };
    const progressSetter = (result: GenerateCandidatesResult) => {
      ctx.postMessage({ type: "partial", id, result });
    };

    const result: GenerateCandidatesResult = generateCandidates(
      args.num,
      args.history,
      args.knobs,
      traceSetter,
      args.excludedNumbers,
      args.selectedOddEvenRatios,
      args.useTrickyRule,
      args.minOGAPercentile,
      args.pastOGAScores,
      args.forcedNumbers,
      args.selectedNumbersForBoost,
      args.selectedBoostOptions,
      args.entropyThreshold,
      args.hammingThreshold,
      args.jaccardThreshold,
      args.lambda,
      args.ratioOptions,
      args.minRecentMatches,
      args.recentMatchBias,
      args.repeatWindowSizeW,
      args.minFromRecentUnionM,
      trendMap,
      args.allowedTrendRatios,
      args.sumFilter,
      args.patternOptions,
      args.ogaBiasOptions,
      args.div5Options,
      args.mainZeroOptions,
      args.mainFiveOptions,
      args.mainOneOptions,
      args.mainTwoOptions,
      args.mainThreeOptions,
      args.mainFourOptions,
      args.mainSixOptions,
      args.mainSevenOptions,
      args.mainEightOptions,
      args.mainNineOptions,
      args.digitWidthConstraint,
      monthlyBucketOptions,
      args.attemptMultiplier,
      args.ogaSpokeCount,
      args.maxLastDrawMatches,
      args.monthlyRepeatBiasWeights,
      args.mainDecadeBiases,
      args.monthEndCarryOverWeights,
      args.scoringGenerationProfile,
      args.d1TerminalMomentumProfile,
      progressSetter,
      args.latestNeighbourSupportOptions,
      args.strictDroughtQuotaOptions,
      args.empiricalDroughtQuotaOptions,
      args.droughtEvidenceGovernorProfile,
      args.monthlyBucketTransitionGovernorProfile,
      args.repeatedTerminalDigitFamiliesOptions,
      args.randomSeed === undefined ? Math.random : seededRandom(args.randomSeed),
      args.terminalShapeQuotaOptions,
      args.terminalRunRuleOptions,
      undefined,
      args.selectedTerminalRule,
      args.terminalDigitBoost,
      args.suppExcludedNumbers,
      args.mainGroupBiases,
    );

    ctx.postMessage({ type: "result", id, result });
  } catch (err: any) {
    ctx.postMessage({ type: "error", id, error: String(err?.message ?? err) });
  }
});
