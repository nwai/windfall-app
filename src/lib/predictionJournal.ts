import { followsWindfallDrawRule } from "./windfallDrawRule";
import type { Draw } from "../types";
import { setupSaveTiming, type SetupSaveTiming } from "./automaticSetupReceipt";
import { findNextHistoryDrawDate } from "./drawHistoryNextDraw";
import { eligibleJournalPrizeTarget, normalizeGamePrizeReports, type JournalGamePrizeReports } from "./predictionGamePrizes";
import { terminalShapeSelectionModeLabel } from "./terminalShapeQuotas";
import type { AppPresetSnapshot } from "./presets";
import { formatLatestNeighbourExactCounts } from "./latestNeighbourExactCounts";
import { isEvidencePortfolioSnapshot, portfolioIsoDate, type EvidencePortfolioSnapshot } from "./evidencePortfolio";
import { isWindfallPredictorSnapshot, scoreWindfallPredictor, type WindfallPredictorSnapshot } from "./windfallPredictor";
import { monthlyBucketTransitionGovernorModeLabel, normalizeMonthlyBucketTransitionGovernorMode } from "./monthlyBucketTransitionGovernor";
import {
  formatRepeatedTerminalDigitFamilyRule,
  normalizeRepeatedTerminalDigitFamilyRule,
} from "./repeatedTerminalDigitFamilies";
import type { SelectionInsightsSnapshot } from "./selectionInsights";
import {
  normalizePreviousNeighbourAtlasEvidence,
  type PreviousNeighbourAtlasEvidenceSnapshot,
} from "./previousNeighbourAtlasEvidence";
import {
  clonePredictionCaptureBatch,
  type PredictionCaptureBatch,
} from "./predictionCapture";
import { normalizePredictionSelectionReason, normalizePredictionSelectionReasons, type PredictionJournalSelectionReason } from "./predictionSelectionReasons";
export { PREDICTION_JOURNAL_SELECTION_REASON_LABELS, type PredictionJournalSelectionReason, type PredictionJournalSelectionReasonKey } from "./predictionSelectionReasons";

export const PREDICTION_JOURNAL_STORAGE_KEY = "windfall:prediction-journal:v1";
export const PREDICTION_JOURNAL_UPDATED_EVENT = "windfall:prediction-journal-updated";
export const PREDICTION_JOURNAL_BACKUP_FORMAT = "windfall-prediction-journal";
export const PREDICTION_JOURNAL_BACKUP_VERSION = 1;

export type PredictionTargetKind = "nextDraw" | "next2Draws" | "next3Draws" | "restOfMonth";

export type PredictionBucketKey =
  | "undrawn"
  | "times1"
  | "times2"
  | "times3"
  | "times4"
  | "times5"
  | "times6"
  | "times7"
  | "times8";

export type PredictionScoreResult = "hit" | "partial" | "miss" | "recorded";
export type PredictionJournalStatus = "pending" | "locked" | "scored" | "void";
export type PredictionJournalReviewStatus = "notReviewed" | "reviewedByUser";

export interface PredictionBucketCounts extends Partial<Record<PredictionBucketKey, number>> {}

export interface PredictionJournalInputs {
  oddEvenRatio?: string;
  numbers?: number[];
  monthlyBuckets?: PredictionBucketCounts;
  lowMidHigh?: { low?: number; mid?: number; high?: number };
  singleDouble?: { single?: number; double?: number };
  sumRange?: { min?: number; max?: number };
  terminalDigits?: number[];
  trendRatio?: string;
  previousRepeatCount?: number;
  previousNeighbourHitCount?: number;
  droughtBreakCount?: number;
  carryOverCount?: number;
  ogaRange?: { min?: number; max?: number };
  confidence?: number;
  selectionReason?: PredictionJournalSelectionReason;
  selectionReasons?: PredictionJournalSelectionReason[];
  notes?: string;
}

export interface PredictionJournalSetupSummary {
  window: string;
  oddEvenRatios: string;
  generation: string[];
  filters: string[];
  selections: string[];
}

export type PredictionJournalDroughtBreakCategory =
  | "strict-drought"
  | "empirical-hazard"
  | "strict-and-empirical"
  | "outside-shortlist";

export interface PredictionJournalDroughtBreakNumberEvidence {
  number: number;
  category: PredictionJournalDroughtBreakCategory;
  label: string;
  strictDrought: boolean;
  empiricalHazard: boolean;
}

export interface PredictionJournalDroughtBreakProvenance {
  scope: "mains+supps";
  strictThreshold: number;
  shortlistTop: number;
  strictDroughtShortlistNumbers: number[];
  empiricalHazardShortlistNumbers: number[];
  selectedNumbers: number[];
  selectedAnyShortlistNumbers: number[];
  selectedOutsideShortlistNumbers: number[];
  selectedStrictDroughtNumbers: number[];
  selectedEmpiricalHazardNumbers: number[];
  selectedBothNumbers: number[];
  anySelectedFromShortlist: boolean;
  allSelectedFromShortlist: boolean;
  classifications: PredictionJournalDroughtBreakNumberEvidence[];
}

export interface PredictionJournalSelectionInsightsProvenance {
  version: 1;
  enabled: boolean;
  selectedNumbers: number[];
  windowLabel: string;
  windowDrawCount: number;
  allDrawCount: number;
  windowTopCompanionNumbers: number[];
  allTopCompanionNumbers: number[];
  predictedCompanionNumbers: number[];
  predictedCompanions: SelectionInsightsSnapshot["predictedCompanions"];
}

export interface PredictionJournalNeighbourAtlasProvenance {
  version: 1;
  snapshot: PreviousNeighbourAtlasEvidenceSnapshot;
  selectedNumbers: number[];
  selectedTargetNumbers: number[];
}

export interface PredictionJournalDgaAutoSuppProvenance {
  version: 1;
  selectedNumbers: number[];
  mainNumbers: number[];
  suppNumbers: number[];
  pair: number[];
  activePairSuppCount?: number;
  fullPairSuppCount?: number;
  activePairSuppDrawCount?: number;
  fullPairSuppDrawCount?: number;
  activePairSuppGap?: number | null;
  fullPairSuppGap?: number | null;
  activePairCoverage?: number;
  fullPairCoverage?: number;
  totalPairCoverage?: number;
}

export type PredictionJournalStrictDroughtQuotaMode = "off" | "manual" | "advised";
export type PredictionJournalStrictDroughtQuotaConfidence = "low" | "moderate" | "strong";
export type PredictionJournalStrictDroughtQuotaSource = "exact-stage" | "draw-ordinal" | "all-baseline" | "insufficient";

export interface PredictionJournalStrictDroughtQuotaAdviceWatch {
  shouldApplyQuota: boolean;
  recommendedMinCount: number;
  confidence: PredictionJournalStrictDroughtQuotaConfidence;
  source: PredictionJournalStrictDroughtQuotaSource;
  sourceLabel: string;
  reason: string;
  traceLabel: string;
  trials: number;
  averageHits: number;
  expectedRandomAverageHits: number;
  oneToThreeHitRate: number;
  expectedRandomOneToThreeHitRate: number;
  oneToThreeLift: number;
  zeroHitRate: number;
  expectedRandomZeroHitRate: number;
}

export interface PredictionJournalStrictDroughtQuotaWatch {
  version: 1;
  mode: PredictionJournalStrictDroughtQuotaMode;
  manualMin: number;
  effectiveMin: number;
  active: boolean;
  eligibleNumbers: number[];
  shortlistTop: number;
  strictThreshold: number;
  advice: PredictionJournalStrictDroughtQuotaAdviceWatch;
}

export interface PredictionJournalProvenance {
  version: 1;
  selectedNumbers: number[];
  inclusionSources: {
    userSelected: number[];
    trend: number[];
    latestNeighbourTargets: number[];
    hotCold: number[];
    droughtBreakForced: number[];
    pasteWeightedMissing: number[];
    signalConfluenceForced: number[];
    carryOverBoosted: number[];
    effectiveGenerationForced: number[];
  };
  exclusionSources: {
    user: number[];
    hotCold: number[];
    autoUnselected: number[];
    mainBucketAuto: number[];
    sde1: number[];
    hc3: number[];
    effectiveGeneration: number[];
  };
  droughtBreakShortlist: PredictionJournalDroughtBreakProvenance;
  strictDroughtQuota: PredictionJournalStrictDroughtQuotaWatch;
  dgaAutoSupps?: PredictionJournalDgaAutoSuppProvenance;
  selectionInsights?: PredictionJournalSelectionInsightsProvenance;
  neighbourAtlas?: PredictionJournalNeighbourAtlasProvenance;
}

export interface PredictionJournalEntry {
  id: string;
  createdAt: string;
  updatedAt: string;
  revision: number;
  anchorLatestDrawDate: string;
  anchorDrawFingerprint: string;
  targetKind: PredictionTargetKind;
  reviewStatus?: PredictionJournalReviewStatus;
  reviewedAt?: string;
  archivedAt?: string;
  inputs: PredictionJournalInputs;
  setupSnapshot?: AppPresetSnapshot;
  setupTiming?: SetupSaveTiming;
  gamePrizeReports?: JournalGamePrizeReports;
  outcomeAnnotationsUpdatedAt?: string;
  setupSummary?: PredictionJournalSetupSummary;
  provenance?: PredictionJournalProvenance;
  captureBatch?: PredictionCaptureBatch;
  inputMode?: "playedGames" | "shortlist";
  evidencePortfolio?: EvidencePortfolioSnapshot;
  windfallPredictor?: WindfallPredictorSnapshot;
}

export interface PredictionJournalBackup {
  format: typeof PREDICTION_JOURNAL_BACKUP_FORMAT;
  version: typeof PREDICTION_JOURNAL_BACKUP_VERSION;
  exportedAt: string;
  sourceOrigin?: string;
  entries: PredictionJournalEntry[];
}

export interface ParsedPredictionJournalBackup {
  entries: PredictionJournalEntry[];
  rejectedCount: number;
  sourceOrigin?: string;
  exportedAt?: string;
  legacyArray: boolean;
}

export interface PredictionJournalMergeResult {
  entries: PredictionJournalEntry[];
  addedCount: number;
  updatedCount: number;
  unchangedCount: number;
}

export interface BuildPredictionJournalEntryOptions {
  gamePrizeReports?: JournalGamePrizeReports;
  id?: string;
  now?: string;
  latestDraw: Draw;
  targetKind: PredictionTargetKind;
  inputs: PredictionJournalInputs;
  setupSnapshot?: AppPresetSnapshot | null;
  reviewStatus?: PredictionJournalReviewStatus;
  previousEntry?: PredictionJournalEntry;
  captureBatch?: PredictionCaptureBatch | null;
  inputMode?: "playedGames" | "shortlist" | null;
  evidencePortfolio?: EvidencePortfolioSnapshot | null;
  windfallPredictor?: WindfallPredictorSnapshot | null;
}

export interface PredictionJournalComputedStatus {
  status: PredictionJournalStatus;
  canEdit: boolean;
  targetDraws: Draw[];
  reason?: string;
}

export interface PredictionScore {
  key: string;
  label: string;
  predicted: string;
  actual: string;
  result: PredictionScoreResult;
  detail?: string;
  hitCount?: number;
  predictedCount?: number;
  actualCount?: number;
  error?: number;
}

export interface ScoredPredictionJournalEntry extends PredictionJournalEntry {
  status: PredictionJournalStatus;
  canEdit: boolean;
  targetDraws: Draw[];
  scores: PredictionScore[];
  reason?: string;
}

export interface PredictionJournalDraft {
  targetKind: PredictionTargetKind;
  inputs: PredictionJournalInputs;
  sourceSummary: string[];
}

interface OrderedDraw {
  draw: Draw;
  time: number;
  index: number;
  fingerprint: string;
  monthKey: string;
}

const BUCKET_KEYS: PredictionBucketKey[] = [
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

const BUCKET_LABELS: Record<PredictionBucketKey, string> = {
  undrawn: "Undrawn",
  times1: "1x",
  times2: "2x",
  times3: "3x",
  times4: "4x",
  times5: "5x",
  times6: "6x",
  times7: "7x",
  times8: "8x+",
};

const TARGET_COMPLETE_COUNTS: Record<PredictionTargetKind, number> = {
  nextDraw: 1,
  next2Draws: 2,
  next3Draws: 3,
  restOfMonth: Number.POSITIVE_INFINITY,
};

const normalizeInteger = (value: unknown): number | undefined => {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return undefined;
  return Math.max(0, Math.round(parsed));
};

const normalizeNullableInteger = (value: unknown): number | null | undefined => {
  if (value === null) return null;
  return normalizeInteger(value);
};

const normalizeNumberList = (values: unknown, min: number, max: number): number[] | undefined => {
  if (!Array.isArray(values)) return undefined;
  const seen = new Set<number>();
  for (const value of values) {
    const parsed = typeof value === "number" ? value : Number(value);
    if (!Number.isInteger(parsed) || parsed < min || parsed > max) continue;
    seen.add(parsed);
  }
  const output = [...seen].sort((a, b) => a - b);
  return output.length ? output : undefined;
};

const normalizeNumberListInOrder = (values: unknown, min: number, max: number): number[] | undefined => {
  if (!Array.isArray(values)) return undefined;
  const seen = new Set<number>();
  const output: number[] = [];
  for (const value of values) {
    const parsed = typeof value === "number" ? value : Number(value);
    if (!Number.isInteger(parsed) || parsed < min || parsed > max || seen.has(parsed)) continue;
    seen.add(parsed);
    output.push(parsed);
  }
  return output.length ? output : undefined;
};

const normalizeTerminalDigits = (values: unknown): number[] | undefined => {
  if (!Array.isArray(values)) return undefined;
  const seen = new Set<number>();
  for (const value of values) {
    const parsed = typeof value === "number" ? value : Number(value);
    if (!Number.isInteger(parsed) || parsed < 0) continue;
    if (parsed <= 9) seen.add(parsed);
    else if (parsed <= 45) seen.add(parsed % 10);
  }
  const output = [...seen].sort((a, b) => a - b);
  return output.length ? output : undefined;
};

const normalizeRatio = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const match = value.trim().match(/^(\d+)\s*:\s*(\d+)$/);
  if (!match) return undefined;
  const odd = Number(match[1]);
  const even = Number(match[2]);
  if (!Number.isInteger(odd) || !Number.isInteger(even) || odd < 0 || even < 0 || odd + even !== 8) {
    return undefined;
  }
  return `${odd}:${even}`;
};

const normalizeBucketCounts = (input: unknown): PredictionBucketCounts | undefined => {
  if (!input || typeof input !== "object") return undefined;
  const output: PredictionBucketCounts = {};
  for (const key of BUCKET_KEYS) {
    const value = normalizeInteger((input as Record<string, unknown>)[key]);
    if (value !== undefined) output[key] = value;
  }
  return Object.keys(output).length ? output : undefined;
};

const normalizeCountObject = <T extends string>(input: unknown, keys: readonly T[]): Partial<Record<T, number>> | undefined => {
  if (!input || typeof input !== "object") return undefined;
  const output: Partial<Record<T, number>> = {};
  for (const key of keys) {
    const value = normalizeInteger((input as Record<string, unknown>)[key]);
    if (value !== undefined) output[key] = value;
  }
  return Object.keys(output).length ? output : undefined;
};

const normalizeRange = (input: unknown): { min?: number; max?: number } | undefined => {
  if (!input || typeof input !== "object") return undefined;
  const min = normalizeInteger((input as Record<string, unknown>).min);
  const max = normalizeInteger((input as Record<string, unknown>).max);
  if (min === undefined && max === undefined) return undefined;
  if (min !== undefined && max !== undefined && min > max) return { min: max, max: min };
  return { min, max };
};

const normalizeReviewStatus = (value: unknown): PredictionJournalReviewStatus => (
  value === "reviewedByUser" ? "reviewedByUser" : "notReviewed"
);

const cloneSetupSnapshot = (snapshot: AppPresetSnapshot | null | undefined): AppPresetSnapshot | undefined => {
  if (!snapshot) return undefined;
  try {
    return JSON.parse(JSON.stringify(snapshot)) as AppPresetSnapshot;
  } catch {
    return snapshot;
  }
};

const countList = (value: unknown): number => (Array.isArray(value) ? value.length : 0);

const formatWindowSummary = (snapshot: Partial<AppPresetSnapshot> & Record<string, any>): string => {
  if (snapshot.windowEnabled === false) return "WFMQYH off";
  if (snapshot.drawWindowMode === "range") return `Range ${snapshot.rangeFrom ?? "-"}-${snapshot.rangeTo ?? "-"}`;
  if (snapshot.windowMode === "Custom") return `WFMQYH Custom ${snapshot.customDrawCount ?? "-"}`;
  if (snapshot.windowMode === "H") return "WFMQYH History";
  if (typeof snapshot.windowMode === "string" && snapshot.windowMode) return `WFMQYH ${snapshot.windowMode}`;
  return "WFMQYH unknown";
};

const formatSumFilter = (sumFilter: unknown): string | null => {
  if (!sumFilter || typeof sumFilter !== "object" || !(sumFilter as { enabled?: boolean }).enabled) return null;
  const filter = sumFilter as { min?: number; max?: number };
  return `Sum filter: ${filter.min ?? "-"}-${filter.max ?? "-"}`;
};

const clampSetupOverlapCount = (value: unknown): number => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.max(0, Math.min(8, Math.trunc(numeric))) : 0;
};

const formatLastDrawOverlapSetup = (setup: Partial<AppPresetSnapshot> & Record<string, any>): string | null => {
  const min = clampSetupOverlapCount(setup.minRecentMatches);
  const maxEnabled = setup.maxLastDrawMatchesEnabled === true;
  const max = clampSetupOverlapCount(setup.maxLastDrawMatchesValue);
  if (min === 0 && !maxEnabled) return null;
  if (maxEnabled && min > 0 && max === min) return `Last-draw overlap: exactly ${min}`;
  if (maxEnabled && min === 0) return `Last-draw overlap: at most ${max}`;
  if (!maxEnabled && min > 0) return `Last-draw overlap: at least ${min}`;
  if (maxEnabled && min > max) return `Last-draw overlap: conflicting ${min}-${max}`;
  return `Last-draw overlap: between ${min}-${max}`;
};

const setupBucketLabels: Array<[PredictionBucketKey, string]> = [
  ["undrawn", "0x"],
  ["times1", "1x"],
  ["times2", "2x"],
  ["times3", "3x"],
  ["times4", "4x"],
  ["times5", "5x"],
  ["times6", "6x"],
  ["times7", "7x"],
  ["times8", "8x+"],
];

const formatAcceptanceNeedsCounts = (counts: unknown): string => {
  if (!counts || typeof counts !== "object") return "none";
  const source = counts as Partial<Record<PredictionBucketKey, unknown>>;
  const parts = setupBucketLabels
    .map(([key, label]) => {
      const value = Number(source[key] ?? 0);
      return Number.isFinite(value) && value > 0 ? `${label}≥${Math.floor(value)}` : null;
    })
    .filter((value): value is string => value !== null);
  return parts.length ? parts.join(" · ") : "none";
};

const formatDraftNumbers = (numbers: number[]): string => (
  numbers.length ? numbers.join(", ") : "none"
);

const uniqueDraftNumbers = (...lists: Array<number[] | undefined>): number[] => {
  const seen = new Set<number>();
  const output: number[] = [];
  for (const list of lists) {
    for (const value of list ?? []) {
      if (!Number.isInteger(value) || value < 1 || value > 45 || seen.has(value)) continue;
      seen.add(value);
      output.push(value);
    }
  }
  return output;
};

const hasExactlySameNumberSet = (left: readonly number[], right: readonly number[]): boolean => {
  if (left.length !== right.length) return false;
  const rightSet = new Set(right);
  return left.every((number) => rightSet.has(number));
};

const setupNumberList = (setup: Partial<AppPresetSnapshot> & Record<string, any>, key: string): number[] => (
  normalizeNumberList(setup[key], 1, 45) ?? []
);

const normalizeFiniteNumber = (value: unknown, fallback = 0): number => {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const normalizeStrictDroughtQuotaMode = (value: unknown): PredictionJournalStrictDroughtQuotaMode => (
  value === "manual" || value === "advised" ? value : "off"
);

const normalizeStrictDroughtQuotaConfidence = (value: unknown): PredictionJournalStrictDroughtQuotaConfidence => (
  value === "moderate" || value === "strong" ? value : "low"
);

const normalizeStrictDroughtQuotaSource = (value: unknown): PredictionJournalStrictDroughtQuotaSource => (
  value === "exact-stage" || value === "draw-ordinal" || value === "all-baseline" || value === "insufficient"
    ? value
    : "insufficient"
);

const setupString = (setup: Partial<AppPresetSnapshot> & Record<string, any>, key: string, fallback: string): string => {
  const value = setup[key];
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
};

const buildStrictDroughtQuotaWatch = (
  setup: Partial<AppPresetSnapshot> & Record<string, any>,
  strictThreshold: number,
  shortlistTop: number,
): PredictionJournalStrictDroughtQuotaWatch => {
  const mode = normalizeStrictDroughtQuotaMode(setup.strictDroughtQuotaMode);
  const manualMin = Math.min(8, normalizeInteger(setup.strictDroughtQuotaManualMin) ?? 0);
  const eligibleNumbers = setupNumberList(setup, "strictDroughtQuotaEligibleNumbers");
  const effectiveMin = Math.min(8, eligibleNumbers.length || 8, normalizeInteger(setup.strictDroughtQuotaEffectiveMin) ?? (mode === "manual" ? manualMin : 0));
  const recommendedMinCount = Math.min(8, normalizeInteger(setup.strictDroughtQuotaAdviceRecommendedMin) ?? 0);
  const sourceLabel = setupString(setup, "strictDroughtQuotaAdviceSourceLabel", "Not enough strict drought evidence");
  const reason = setupString(setup, "strictDroughtQuotaAdviceReason", "Strict drought quota advice was not captured for this setup snapshot.");
  const traceLabel = setupString(setup, "strictDroughtQuotaAdviceTraceLabel", "Strict drought quota advice: unavailable");

  return {
    version: 1,
    mode,
    manualMin,
    effectiveMin,
    active: mode !== "off" && effectiveMin > 0,
    eligibleNumbers,
    shortlistTop,
    strictThreshold,
    advice: {
      shouldApplyQuota: !!setup.strictDroughtQuotaAdviceShouldApply,
      recommendedMinCount,
      confidence: normalizeStrictDroughtQuotaConfidence(setup.strictDroughtQuotaAdviceConfidence),
      source: normalizeStrictDroughtQuotaSource(setup.strictDroughtQuotaAdviceSource),
      sourceLabel,
      reason,
      traceLabel,
      trials: normalizeInteger(setup.strictDroughtQuotaAdviceTrials) ?? 0,
      averageHits: normalizeFiniteNumber(setup.strictDroughtQuotaAdviceAverageHits),
      expectedRandomAverageHits: normalizeFiniteNumber(setup.strictDroughtQuotaAdviceExpectedRandomAverageHits),
      oneToThreeHitRate: normalizeFiniteNumber(setup.strictDroughtQuotaAdviceOneToThreeHitRate),
      expectedRandomOneToThreeHitRate: normalizeFiniteNumber(setup.strictDroughtQuotaAdviceExpectedRandomOneToThreeHitRate),
      oneToThreeLift: normalizeFiniteNumber(setup.strictDroughtQuotaAdviceOneToThreeLift),
      zeroHitRate: normalizeFiniteNumber(setup.strictDroughtQuotaAdviceZeroHitRate),
      expectedRandomZeroHitRate: normalizeFiniteNumber(setup.strictDroughtQuotaAdviceExpectedRandomZeroHitRate),
    },
  };
};

const normalizeSelectionInsightsSnapshotForJournal = (
  value: unknown,
): PredictionJournalSelectionInsightsProvenance | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const snapshot = value as Partial<SelectionInsightsSnapshot>;
  const selectedNumbers = normalizeNumberList(snapshot.selectedNumbers, 1, 45) ?? [];
  const windowTopCompanionNumbers = normalizeNumberListInOrder(snapshot.windowTopCompanionNumbers, 1, 45) ?? [];
  const allTopCompanionNumbers = normalizeNumberListInOrder(snapshot.allTopCompanionNumbers, 1, 45) ?? [];
  const predictedCompanionNumbers = normalizeNumberListInOrder(snapshot.predictedCompanionNumbers, 1, 45) ?? [];
  const predictedCompanions = Array.isArray(snapshot.predictedCompanions)
    ? snapshot.predictedCompanions
      .map((row) => ({
        number: Number((row as any).number),
        supportScore: Number((row as any).supportScore),
        windowCount: Number((row as any).windowCount),
        allCount: Number((row as any).allCount),
      }))
      .filter((row) => (
        Number.isInteger(row.number)
        && row.number >= 1
        && row.number <= 45
        && Number.isFinite(row.supportScore)
        && Number.isFinite(row.windowCount)
        && Number.isFinite(row.allCount)
      ))
      .slice(0, 12)
    : [];

  return {
    version: 1,
    enabled: !!snapshot.enabled,
    selectedNumbers,
    windowLabel: typeof snapshot.windowLabel === "string" && snapshot.windowLabel.trim()
      ? snapshot.windowLabel.trim()
      : "WFMQYH",
    windowDrawCount: Math.max(0, Math.floor(Number(snapshot.windowDrawCount) || 0)),
    allDrawCount: Math.max(0, Math.floor(Number(snapshot.allDrawCount) || 0)),
    windowTopCompanionNumbers,
    allTopCompanionNumbers,
    predictedCompanionNumbers,
    predictedCompanions,
  };
};

const buildNeighbourAtlasProvenanceForJournal = (
  value: unknown,
  selectedNumbers: number[],
): PredictionJournalNeighbourAtlasProvenance | undefined => {
  const snapshot = normalizePreviousNeighbourAtlasEvidence(value);
  if (!snapshot) return undefined;
  const targetSet = new Set(snapshot.currentCloud?.targetNumbers ?? []);
  return {
    version: 1,
    snapshot,
    selectedNumbers: [...selectedNumbers],
    selectedTargetNumbers: selectedNumbers.filter((number) => targetSet.has(number)),
  };
};

const normalizeDgaAutoSuppProvenanceForJournal = (
  setup: Partial<AppPresetSnapshot> & Record<string, any>,
): PredictionJournalDgaAutoSuppProvenance | undefined => {
  const mainNumbers = normalizeNumberList(setup.dgaSuggestedMainNumbers, 1, 45) ?? [];
  const suppNumbers = normalizeNumberList(setup.dgaSuggestedSuppNumbers, 1, 45) ?? [];
  const pair = normalizeNumberList(setup.dgaSuggestedSuppPair, 1, 45) ?? suppNumbers;
  const selectedNumbers = uniqueDraftNumbers(mainNumbers, suppNumbers);
  if (!followsWindfallDrawRule(mainNumbers, suppNumbers) || pair.length !== 2 || selectedNumbers.length !== 8) {
    return undefined;
  }

  return {
    version: 1,
    selectedNumbers,
    mainNumbers,
    suppNumbers,
    pair,
    activePairSuppCount: normalizeInteger(setup.dgaSuggestedSuppPairActiveCount),
    fullPairSuppCount: normalizeInteger(setup.dgaSuggestedSuppPairFullCount),
    activePairSuppDrawCount: normalizeInteger(setup.dgaSuggestedSuppPairActiveDrawCount),
    fullPairSuppDrawCount: normalizeInteger(setup.dgaSuggestedSuppPairFullDrawCount),
    activePairSuppGap: normalizeNullableInteger(setup.dgaSuggestedSuppPairActiveGap),
    fullPairSuppGap: normalizeNullableInteger(setup.dgaSuggestedSuppPairFullGap),
    activePairCoverage: normalizeInteger(setup.dgaSuppPairActiveCoverage),
    fullPairCoverage: normalizeInteger(setup.dgaSuppPairFullCoverage),
    totalPairCoverage: normalizeInteger(setup.dgaSuppPairTotalCoverage),
  };
};

const buildDroughtBreakLabel = (category: PredictionJournalDroughtBreakCategory, threshold: number): string => {
  if (category === "strict-and-empirical") return `Strict drought ${threshold}+ and empirical hazard`;
  if (category === "strict-drought") return `Strict drought ${threshold}+`;
  if (category === "empirical-hazard") return "Empirical hazard";
  return "Outside current drought-break shortlist";
};

export function buildPredictionJournalProvenance(
  inputs: PredictionJournalInputs,
  snapshot: AppPresetSnapshot | null | undefined,
): PredictionJournalProvenance {
  const setup = (snapshot ?? {}) as Partial<AppPresetSnapshot> & Record<string, any>;
  const selectedNumbers = normalizeNumberList(inputs.numbers, 1, 45) ?? [];
  const userSelected = setupNumberList(setup, "userSelectedNumbers");
  const trend = setupNumberList(setup, "trendSelectedNumbers");
  const latestNeighbourTargets = setupNumberList(setup, "previousNeighbourConstraintNumbers");
  const hotCold = setupNumberList(setup, "hotColdForcedNumbers");
  const droughtBreakForced = setupNumberList(setup, "droughtBreakSelectedNumbers");
  const pasteWeightedMissing = setupNumberList(setup, "pasteWeightedForcedNumbers");
  const signalConfluenceForced = setupNumberList(setup, "signalConfluenceForcedNumbers");
  const carryOverBoosted = setupNumberList(setup, "selectedCarryOverBoostNumbers");
  const effectiveGenerationForced = setupNumberList(setup, "generationForcedNumbers");
  const userExcluded = setupNumberList(setup, "excludedNumbers");
  const hotColdExcluded = setupNumberList(setup, "hotColdExcludedNumbers");
  const autoUnselected = setupNumberList(setup, "autoExcludedFromSelection");
  const mainBucketAuto = setupNumberList(setup, "mainConstraintAutoExcludedNumbers");
  const sde1 = setupNumberList(setup, "sde1Exclusions");
  const hc3 = setupNumberList(setup, "hc3Exclusions");
  const effectiveGenerationExcluded = setupNumberList(setup, "allExcludedNumbers").length
    ? setupNumberList(setup, "allExcludedNumbers")
    : uniqueDraftNumbers(
      setupNumberList(setup, "generationExcludedNumbers"),
      sde1,
      hc3,
    );
  const strictThresholdRaw = Number(setup.droughtBreakStrictThreshold ?? 6);
  const strictThreshold = Number.isFinite(strictThresholdRaw) && strictThresholdRaw > 0
    ? Math.round(strictThresholdRaw)
    : 6;
  const shortlistTopRaw = Number(setup.droughtBreakShortlistTop ?? 8);
  const shortlistTop = Number.isFinite(shortlistTopRaw) && shortlistTopRaw > 0
    ? Math.round(shortlistTopRaw)
    : 8;
  const strictDroughtShortlistNumbers = setupNumberList(setup, "droughtBreakStrictShortlistNumbers");
  const empiricalHazardShortlistNumbers = setupNumberList(setup, "droughtBreakEmpiricalHazardNumbers");
  const strictDroughtQuota = buildStrictDroughtQuotaWatch(setup, strictThreshold, shortlistTop);
  const selectionInsights = normalizeSelectionInsightsSnapshotForJournal(setup.selectionInsightsSnapshot);
  const neighbourAtlas = buildNeighbourAtlasProvenanceForJournal(setup.neighbourAtlasEvidence, selectedNumbers);
  const dgaAutoSupps = normalizeDgaAutoSuppProvenanceForJournal(setup);
  const strictSet = new Set(strictDroughtShortlistNumbers);
  const empiricalSet = new Set(empiricalHazardShortlistNumbers);

  const classifications = selectedNumbers.map((number) => {
    const strictDrought = strictSet.has(number);
    const empiricalHazard = empiricalSet.has(number);
    const category: PredictionJournalDroughtBreakCategory = strictDrought && empiricalHazard
      ? "strict-and-empirical"
      : strictDrought
        ? "strict-drought"
        : empiricalHazard
          ? "empirical-hazard"
          : "outside-shortlist";
    return {
      number,
      category,
      label: buildDroughtBreakLabel(category, strictThreshold),
      strictDrought,
      empiricalHazard,
    };
  });

  const selectedStrictDroughtNumbers = selectedNumbers.filter((number) => strictSet.has(number));
  const selectedEmpiricalHazardNumbers = selectedNumbers.filter((number) => empiricalSet.has(number));
  const selectedBothNumbers = selectedNumbers.filter((number) => strictSet.has(number) && empiricalSet.has(number));
  const selectedAnyShortlistNumbers = selectedNumbers.filter((number) => strictSet.has(number) || empiricalSet.has(number));
  const selectedOutsideShortlistNumbers = selectedNumbers.filter((number) => !strictSet.has(number) && !empiricalSet.has(number));

  return {
    version: 1,
    selectedNumbers,
    inclusionSources: {
      userSelected,
      trend,
      latestNeighbourTargets,
      hotCold,
      droughtBreakForced,
      pasteWeightedMissing,
      signalConfluenceForced,
      carryOverBoosted,
      effectiveGenerationForced: effectiveGenerationForced.length ? effectiveGenerationForced : uniqueDraftNumbers(trend, latestNeighbourTargets, hotCold, droughtBreakForced, pasteWeightedMissing, signalConfluenceForced, carryOverBoosted),
    },
    exclusionSources: {
      user: userExcluded,
      hotCold: hotColdExcluded,
      autoUnselected,
      mainBucketAuto,
      sde1,
      hc3,
      effectiveGeneration: effectiveGenerationExcluded,
    },
    droughtBreakShortlist: {
      scope: "mains+supps",
      strictThreshold,
      shortlistTop,
      strictDroughtShortlistNumbers,
      empiricalHazardShortlistNumbers,
      selectedNumbers,
      selectedAnyShortlistNumbers,
      selectedOutsideShortlistNumbers,
      selectedStrictDroughtNumbers,
      selectedEmpiricalHazardNumbers,
      selectedBothNumbers,
      anySelectedFromShortlist: selectedAnyShortlistNumbers.length > 0,
      allSelectedFromShortlist: selectedNumbers.length > 0 && selectedOutsideShortlistNumbers.length === 0,
      classifications,
    },
    strictDroughtQuota,
    ...(dgaAutoSupps ? { dgaAutoSupps } : {}),
    ...(selectionInsights ? { selectionInsights } : {}),
    ...(neighbourAtlas ? { neighbourAtlas } : {}),
  };
}

const formatDroughtBreakProvenanceNote = (provenance: PredictionJournalDroughtBreakProvenance): string => {
  if (provenance.selectedNumbers.length === 0) {
    return "Drought-break shortlist check: no prediction numbers selected.";
  }
  return [
    `Drought-break shortlist check: matched ${formatDraftNumbers(provenance.selectedAnyShortlistNumbers)}`,
    `all selected from shortlist: ${provenance.allSelectedFromShortlist ? "yes" : "no"}`,
    `Strict drought ${provenance.strictThreshold}+: ${formatDraftNumbers(provenance.selectedStrictDroughtNumbers)}`,
    `Empirical hazard: ${formatDraftNumbers(provenance.selectedEmpiricalHazardNumbers)}`,
    `outside shortlist: ${formatDraftNumbers(provenance.selectedOutsideShortlistNumbers)}`,
  ].join("; ") + ".";
};

const formatSelectionInsightsProvenanceNote = (
  selectionInsights: PredictionJournalSelectionInsightsProvenance | undefined,
): string => {
  if (!selectionInsights) return "Selection Insights snapshot: not captured.";
  if (!selectionInsights.enabled) {
    return "Selection Insights snapshot: panel was off when this prediction was drafted.";
  }
  if (selectionInsights.selectedNumbers.length === 0) {
    return "Selection Insights snapshot: panel was on, but no user-selected anchor numbers were available.";
  }
  return [
    `Selection Insights snapshot: anchors ${formatDraftNumbers(selectionInsights.selectedNumbers)}`,
    `window ${selectionInsights.windowLabel} (${selectionInsights.windowDrawCount} draws) top companions ${formatDraftNumbers(selectionInsights.windowTopCompanionNumbers)}`,
    `all-history (${selectionInsights.allDrawCount} draws) top companions ${formatDraftNumbers(selectionInsights.allTopCompanionNumbers)}`,
    `Predicted companion shortlist ${formatDraftNumbers(selectionInsights.predictedCompanionNumbers)}`,
    "companion evidence is observe-only and not a calibrated probability",
  ].join("; ") + ".";
};

const formatNeighbourAtlasProvenanceNote = (
  neighbourAtlas: PredictionJournalNeighbourAtlasProvenance | undefined,
): string => {
  if (!neighbourAtlas) return "Neighbour Atlas snapshot: not captured.";
  const { snapshot } = neighbourAtlas;
  const cloud = snapshot.currentCloud;
  const ordinal = snapshot.ordinalEvidence;
  if (!cloud) {
    return `Neighbour Atlas snapshot: ${snapshot.historySourceLabel}; no valid pre-draw target cloud was available.`;
  }
  return [
    `Neighbour Atlas snapshot: ${snapshot.historySourceLabel}`,
    `${snapshot.transitionCount} transitions`,
    snapshot.targetDrawOrdinal ? `target D${snapshot.targetDrawOrdinal}` : "target ordinal unavailable",
    `cloud ${formatDraftNumbers(cloud.targetNumbers)}`,
    `selected-cloud matches ${formatDraftNumbers(neighbourAtlas.selectedTargetNumbers)}`,
    ordinal
      ? `${ordinal.sampleQuality} stage sample (${ordinal.trials} trials; lift ${ordinal.lift == null ? "n/a" : `${ordinal.lift.toFixed(3)}x`})`
      : "stage sample unavailable",
    "observe-only; no generation influence",
  ].join("; ") + ".";
};

const formatStrictDroughtQuotaWatchNote = (watch: PredictionJournalStrictDroughtQuotaWatch): string => {
  const mode = watch.mode === "advised" ? "SDSR-advised" : watch.mode;
  const base = `Strict drought quota watch: mode ${mode}; effective min ${watch.effectiveMin}; eligible ${formatDraftNumbers(watch.eligibleNumbers)}`;
  if (watch.mode !== "advised") {
    return `${base}; watch is ${watch.active ? "active" : "observe/off"}.`;
  }
  return [
    base,
    `${watch.advice.sourceLabel}`,
    `trials ${watch.advice.trials}`,
    `1-3 hits ${(watch.advice.oneToThreeHitRate * 100).toFixed(1)}% vs random ${(watch.advice.expectedRandomOneToThreeHitRate * 100).toFixed(1)}%`,
    `confidence ${watch.advice.confidence}`,
    watch.advice.shouldApplyQuota ? "advice says apply quota" : "advice is observe-only",
  ].join("; ") + ".";
};

const formatStrictDroughtQuotaSetup = (watch: PredictionJournalStrictDroughtQuotaWatch): string => {
  if (watch.mode === "off") return "Strict drought quota: off";
  if (watch.mode === "manual") {
    return `Strict drought quota: manual min ${watch.effectiveMin} from ${watch.eligibleNumbers.length || "unknown"} eligible`;
  }
  return `Strict drought quota: SDSR-advised ${watch.active ? `min ${watch.effectiveMin}` : "observe-only"} (${watch.advice.sourceLabel}, ${watch.advice.trials} trials)`;
};

const formatEmpiricalDroughtQuotaSetup = (setup: Partial<AppPresetSnapshot> & Record<string, any>): string => {
  const mode = normalizeStrictDroughtQuotaMode(setup.empiricalDroughtQuotaMode);
  const manualMin = Math.min(8, normalizeInteger(setup.empiricalDroughtQuotaManualMin) ?? 0);
  const eligibleNumbers = setupNumberList(setup, "empiricalDroughtQuotaEligibleNumbers");
  const effectiveMin = Math.min(8, eligibleNumbers.length || 8, normalizeInteger(setup.empiricalDroughtQuotaEffectiveMin) ?? (mode === "manual" ? manualMin : 0));
  if (mode === "off") return "Empirical drought quota: off";
  if (mode === "manual") {
    return `Empirical drought quota: manual min ${effectiveMin} from ${eligibleNumbers.length || "unknown"} eligible`;
  }
  const sourceLabel = setupString(setup, "empiricalDroughtQuotaAdviceSourceLabel", "Not enough empirical hazard evidence");
  const trials = normalizeInteger(setup.empiricalDroughtQuotaAdviceTrials) ?? 0;
  return `Empirical drought quota: hazard-advised ${effectiveMin > 0 ? `min ${effectiveMin}` : "observe-only"} (${sourceLabel}, ${trials} trials)`;
};

const positiveBucketCounts = (counts: PredictionBucketCounts | undefined): PredictionBucketCounts | undefined => {
  if (!counts) return undefined;
  const output: PredictionBucketCounts = {};
  for (const key of BUCKET_KEYS) {
    const value = normalizeInteger(counts[key]);
    if (value !== undefined && value > 0) output[key] = value;
  }
  return Object.keys(output).length ? output : undefined;
};

const sumBucketCounts = (counts: PredictionBucketCounts | undefined): number => (
  BUCKET_KEYS.reduce((sum, key) => sum + (normalizeInteger(counts?.[key]) ?? 0), 0)
);

const formatBucketDraft = (counts: PredictionBucketCounts | undefined): string => (
  counts ? formatBucketCounts(counts) : "none"
);

const formatCapturedCount = (count: number | undefined, total: number | undefined): string => (
  count === undefined || total === undefined ? "not captured" : `${count}/${total}`
);

const formatCapturedGap = (gap: number | null | undefined): string => {
  if (gap === undefined) return "";
  return gap === null ? " · exact pair not seen" : ` · latest exact-pair gap ${gap}`;
};

const formatD1TerminalMomentumSetup = (setup: Partial<AppPresetSnapshot> & Record<string, any>): string => {
  const internal = setup.d1TerminalMomentumInternalStrength === "light"
    || setup.d1TerminalMomentumInternalStrength === "normal"
    || setup.d1TerminalMomentumInternalStrength === "strong"
    ? setup.d1TerminalMomentumInternalStrength
    : "off";
  const mode = typeof setup.d1TerminalMomentumStageMode === "string"
    ? setup.d1TerminalMomentumStageMode
    : "unavailable";
  const month = typeof setup.d1TerminalMomentumMonthLabel === "string" && setup.d1TerminalMomentumMonthLabel.trim()
    ? setup.d1TerminalMomentumMonthLabel.trim()
    : "no month";
  const target = normalizeInteger(setup.d1TerminalMomentumTargetDrawNumber);
  const digits = normalizeNumberList(setup.d1TerminalMomentumActiveDigits, 0, 9) ?? [];
  return `D1 terminal momentum SGI: ${setup.d1TerminalMomentumSgiEnabled ? "ON" : "OFF"}; internal ${internal}; ${month}${target ? ` target D${target}` : ""}; mode ${mode}; active digits ${digits.length ? digits.join(", ") : "none"}`;
};

export function buildPredictionJournalDraftFromSetup(snapshot: AppPresetSnapshot | null | undefined): PredictionJournalDraft {
  if (!snapshot) {
    const notes = [
      "New prediction draft started without an app setup snapshot.",
      "Review the current app setup manually before saving.",
    ];
    return {
      targetKind: "nextDraw",
      inputs: { notes: notes.join("\n") },
      sourceSummary: notes,
    };
  }

  const setup = snapshot as Partial<AppPresetSnapshot> & Record<string, any>;
  const knobs = (setup.knobs && typeof setup.knobs === "object" ? setup.knobs : {}) as Record<string, unknown>;
  const userSelected = normalizeNumberList(setup.userSelectedNumbers, 1, 45) ?? [];
  const trendForced = normalizeNumberList(setup.trendSelectedNumbers, 1, 45) ?? [];
  const latestNeighbourForced = normalizeNumberList(setup.previousNeighbourConstraintNumbers, 1, 45) ?? [];
  const hotColdForced = normalizeNumberList(setup.hotColdForcedNumbers, 1, 45) ?? [];
  const droughtForced = normalizeNumberList(setup.droughtBreakSelectedNumbers, 1, 45) ?? [];
  const pasteWeightedForced = normalizeNumberList(setup.pasteWeightedForcedNumbers, 1, 45) ?? [];
  const signalConfluenceForced = normalizeNumberList(setup.signalConfluenceForcedNumbers, 1, 45) ?? [];
  const carryOverBoosted = normalizeNumberList(setup.selectedCarryOverBoostNumbers, 1, 45) ?? [];
  const userExcluded = normalizeNumberList(setup.excludedNumbers, 1, 45) ?? [];
  const hotColdExcluded = normalizeNumberList(setup.hotColdExcludedNumbers, 1, 45) ?? [];
  const autoSelectionExcluded = normalizeNumberList(setup.autoExcludedFromSelection, 1, 45) ?? [];
  const bucketAutoExcluded = normalizeNumberList(setup.mainConstraintAutoExcludedNumbers, 1, 45) ?? [];
  const effectiveExcluded = normalizeNumberList(setup.effectiveExcludedNumbers, 1, 45) ?? uniqueDraftNumbers(userExcluded, hotColdExcluded, autoSelectionExcluded);
  const generationExcluded = normalizeNumberList(setup.generationExcludedNumbers, 1, 45) ?? uniqueDraftNumbers(effectiveExcluded, bucketAutoExcluded);
  const sde1Excluded = normalizeNumberList(setup.sde1Exclusions, 1, 45) ?? [];
  const hc3Excluded = normalizeNumberList(setup.hc3Exclusions, 1, 45) ?? [];
  const allExcluded = normalizeNumberList(setup.allExcludedNumbers, 1, 45) ?? uniqueDraftNumbers(generationExcluded, sde1Excluded, hc3Excluded);
  const dgaSuggestedMain = normalizeNumberList(setup.dgaSuggestedMainNumbers, 1, 45) ?? [];
  const dgaSuggestedSupp = normalizeNumberList(setup.dgaSuggestedSuppNumbers, 1, 45) ?? [];
  const dgaSuggestedPair = normalizeNumberList(setup.dgaSuggestedSuppPair, 1, 45) ?? dgaSuggestedSupp;
  const dgaPairActiveCount = normalizeInteger(setup.dgaSuggestedSuppPairActiveCount);
  const dgaPairFullCount = normalizeInteger(setup.dgaSuggestedSuppPairFullCount);
  const dgaPairActiveDrawCount = normalizeInteger(setup.dgaSuggestedSuppPairActiveDrawCount);
  const dgaPairFullDrawCount = normalizeInteger(setup.dgaSuggestedSuppPairFullDrawCount);
  const dgaPairActiveGap = normalizeNullableInteger(setup.dgaSuggestedSuppPairActiveGap);
  const dgaPairFullGap = normalizeNullableInteger(setup.dgaSuggestedSuppPairFullGap);
  const dgaPairActiveCoverage = normalizeInteger(setup.dgaSuppPairActiveCoverage);
  const dgaPairFullCoverage = normalizeInteger(setup.dgaSuppPairFullCoverage);
  const dgaPairTotalCoverage = normalizeInteger(setup.dgaSuppPairTotalCoverage);
  const forcedUnion = uniqueDraftNumbers(trendForced, latestNeighbourForced, hotColdForced, droughtForced, pasteWeightedForced, signalConfluenceForced, carryOverBoosted);
  const effectiveForced = normalizeNumberList(setup.generationForcedNumbers, 1, 45) ?? forcedUnion;
  const candidateNumbers = uniqueDraftNumbers(userSelected, forcedUnion);
  const dgaSuggestedLine = uniqueDraftNumbers(dgaSuggestedMain, dgaSuggestedSupp);
  const useDgaSuggestedLine = dgaSuggestedMain.length === 6
    && dgaSuggestedSupp.length === 2
    && dgaSuggestedLine.length === 8
    && hasExactlySameNumberSet(dgaSuggestedLine, userSelected);
  const copiedNumbers = useDgaSuggestedLine
    ? [...dgaSuggestedMain, ...dgaSuggestedSupp]
    : candidateNumbers.slice(0, 8);
  const copiedNumberSet = new Set(copiedNumbers);
  const additionalCandidateNumbers = candidateNumbers.filter((number) => !copiedNumberSet.has(number));
  const selectedRatios = Array.isArray(setup.selectedRatios)
    ? setup.selectedRatios.filter((ratio): ratio is string => typeof ratio === "string" && /^\d+\s*:\s*\d+$/.test(ratio))
    : [];
  const monthlyBuckets = positiveBucketCounts(normalizeBucketCounts(setup.acceptanceNeedsCounts));
  const monthlyBucketTotal = sumBucketCounts(monthlyBuckets);
  const inputs: PredictionJournalInputs = {};
  const notes: string[] = [
    "New prediction draft created from the current app setup.",
    `WFMQYH setup: ${formatWindowSummary(setup)}.`,
  ];

  if (selectedRatios.length === 1) {
    inputs.oddEvenRatio = selectedRatios[0];
    notes.push(`Odd/even ratio copied: ${selectedRatios[0]}.`);
  } else if (selectedRatios.length > 1) {
    notes.push(`Multiple odd/even ratios selected; review manually: ${selectedRatios.join(", ")}.`);
  } else if (copiedNumbers.length === 8) {
    const oddEven = countOddEven(copiedNumbers);
    inputs.oddEvenRatio = `${oddEven.odd}:${oddEven.even}`;
    notes.push(`Odd/even ratio inferred from the copied 8 numbers: ${inputs.oddEvenRatio}.`);
  }

  if (setup.useTrickyRule) notes.push("Tricky Rule is ON; selected odd/even ratios may be overridden in generation.");

  if (copiedNumbers.length > 0) {
    inputs.numbers = copiedNumbers;
    notes.push(`Numbers copied into the prediction field: ${formatDraftNumbers(copiedNumbers)}.`);
    if (useDgaSuggestedLine) {
      notes.push(`DGA supplementary-role split copied: mains ${formatDraftNumbers(dgaSuggestedMain)}; supps ${formatDraftNumbers(dgaSuggestedSupp)}.`);
      if (dgaSuggestedPair.length === 2) {
        const coverage = dgaPairTotalCoverage !== undefined
          ? `Selected-8 pair coverage: WFMQYH ${formatCapturedCount(dgaPairActiveCoverage, dgaPairTotalCoverage)}, all-history ${formatCapturedCount(dgaPairFullCoverage, dgaPairTotalCoverage)}.`
          : "Selected-8 pair coverage was not captured.";
        notes.push(`DGA supplementary-pair tie-break evidence: pair ${formatDraftNumbers(dgaSuggestedPair)}; WFMQYH exact pair ${formatCapturedCount(dgaPairActiveCount, dgaPairActiveDrawCount)}${formatCapturedGap(dgaPairActiveGap)}; all-history exact pair ${formatCapturedCount(dgaPairFullCount, dgaPairFullDrawCount)}${formatCapturedGap(dgaPairFullGap)}. ${coverage} This is diagnostic evidence, not a probability.`);
      }
    }
    if (additionalCandidateNumbers.length > 0) {
      notes.push(`Additional selected/forced numbers kept in this note only: ${formatDraftNumbers(additionalCandidateNumbers)}.`);
    }
  }

  if ((setup.monthlyConstructiveEnabled || setup.acceptanceNeedsEnabled) && monthlyBuckets) {
    if (monthlyBucketTotal <= 8) {
      inputs.monthlyBuckets = monthlyBuckets;
      notes.push(`Acceptance-needs counts copied as a target draw bucket-origin draft: ${formatBucketDraft(monthlyBuckets)}.`);
    } else {
      notes.push(`Acceptance-needs counts were not copied into bucket-origin fields because they total ${monthlyBucketTotal}, which is above the 8-ball next-draw limit: ${formatBucketDraft(monthlyBuckets)}.`);
    }
  }

  notes.push(`SDE1: ${knobs.enableSDE1 ? `ON; exclusions ${formatDraftNumbers(sde1Excluded)}` : "OFF"}.`);
  notes.push(`HC3: ${knobs.enableHC3 ? `ON; exclusions ${formatDraftNumbers(hc3Excluded)}` : "OFF"}.`);
  notes.push(`User selected numbers: ${formatDraftNumbers(userSelected)}.`);
  notes.push(`Forced/boosted inclusion sources: trend ${formatDraftNumbers(trendForced)}; latest +/- targets ${formatDraftNumbers(latestNeighbourForced)}; hot/cold ${formatDraftNumbers(hotColdForced)}; drought-break ${formatDraftNumbers(droughtForced)}; paste-weighted missing ${formatDraftNumbers(pasteWeightedForced)}; Signal Confluence ${formatDraftNumbers(signalConfluenceForced)}; carry-over boosted ${formatDraftNumbers(carryOverBoosted)}.`);
  notes.push(`Effective generation forced numbers: ${formatDraftNumbers(effectiveForced)}.`);
  notes.push(`Exclusion sources: user ${formatDraftNumbers(userExcluded)}; hot/cold ${formatDraftNumbers(hotColdExcluded)}; auto-unselected ${formatDraftNumbers(autoSelectionExcluded)}; main-bucket auto ${formatDraftNumbers(bucketAutoExcluded)}; SDE1 ${formatDraftNumbers(sde1Excluded)}; HC3 ${formatDraftNumbers(hc3Excluded)}.`);
  notes.push(`Effective generation exclusions: ${formatDraftNumbers(allExcluded)}.`);
  const draftProvenance = buildPredictionJournalProvenance(inputs, snapshot);
  notes.push(formatDroughtBreakProvenanceNote(draftProvenance.droughtBreakShortlist));
  notes.push(formatStrictDroughtQuotaWatchNote(draftProvenance.strictDroughtQuota));
  notes.push(formatSelectionInsightsProvenanceNote(draftProvenance.selectionInsights));
  notes.push(formatNeighbourAtlasProvenanceNote(draftProvenance.neighbourAtlas));
  notes.push(`Numbers diagnostic influence: ${setup.scoringGenerationInfluence ?? "off"}; selected-number boost: ${setup.selectedBoostEnabled ? `ON x${setup.selectedBoostFactor ?? "-"}` : "OFF"}.`);
  notes.push(`Drought Evidence Governor: ${(setup.droughtEvidenceGovernorMode === "auto" || setup.droughtEvidenceGovernorMode === "manual") ? (setup.droughtEvidenceGovernorSummaryLabel ?? setup.droughtEvidenceGovernorMode) : "off"}${setup.droughtEvidenceGovernorActive ? `; boosted ${formatDraftNumbers(setupNumberList(setup, "droughtEvidenceGovernorBoostedNumbers"))}` : ""}.`);
  notes.push(`Monthly Bucket Transition Governor: ${normalizeMonthlyBucketTransitionGovernorMode(setup.monthlyBucketTransitionGovernorMode) !== "off" ? (setup.monthlyBucketTransitionGovernorSummaryLabel ?? monthlyBucketTransitionGovernorModeLabel(setup.monthlyBucketTransitionGovernorMode)) : "off"}${setup.monthlyBucketTransitionGovernorActive ? `; boosted ${formatDraftNumbers(setupNumberList(setup, "monthlyBucketTransitionGovernorBoostedNumbers"))}` : ""}.`);
  notes.push(formatD1TerminalMomentumSetup(setup));
  notes.push("Review this draft before saving; copied values are starting points, not predictions made by Windfall.");

  inputs.notes = notes.join("\n");

  return {
    targetKind: "nextDraw",
    inputs: normalizePredictionJournalInputs(inputs),
    sourceSummary: notes,
  };
}

export function summarizePredictionJournalSetup(snapshot: AppPresetSnapshot | null | undefined): PredictionJournalSetupSummary | undefined {
  if (!snapshot) return undefined;
  const setup = snapshot as Partial<AppPresetSnapshot> & Record<string, any>;
  const knobs = (setup.knobs && typeof setup.knobs === "object" ? setup.knobs : {}) as Record<string, unknown>;
  const strictThresholdRaw = Number(setup.droughtBreakStrictThreshold ?? 6);
  const strictThreshold = Number.isFinite(strictThresholdRaw) && strictThresholdRaw > 0
    ? Math.round(strictThresholdRaw)
    : 6;
  const shortlistTopRaw = Number(setup.droughtBreakShortlistTop ?? 8);
  const shortlistTop = Number.isFinite(shortlistTopRaw) && shortlistTopRaw > 0
    ? Math.round(shortlistTopRaw)
    : 8;
  const strictDroughtQuota = buildStrictDroughtQuotaWatch(setup, strictThreshold, shortlistTop);
  const generation: string[] = [
    `Numbers diagnostic influence: ${setup.scoringGenerationInfluence ?? "off"}`,
    `Drought Evidence Governor: ${(setup.droughtEvidenceGovernorMode === "auto" || setup.droughtEvidenceGovernorMode === "manual") ? (setup.droughtEvidenceGovernorSummaryLabel ?? setup.droughtEvidenceGovernorMode) : "off"}`,
    `Monthly Bucket Transition Governor: ${normalizeMonthlyBucketTransitionGovernorMode(setup.monthlyBucketTransitionGovernorMode) !== "off" ? (setup.monthlyBucketTransitionGovernorSummaryLabel ?? monthlyBucketTransitionGovernorModeLabel(setup.monthlyBucketTransitionGovernorMode)) : "off"}`,
    formatD1TerminalMomentumSetup(setup),
    `Latest ${setup.latestNeighbourSupportMode === "pm1pm2" ? "+/-1/+/-2" : "+/-1"} support: ${setup.latestNeighbourSupportEnabled ? setup.latestNeighbourCountSettings?.enabled ? formatLatestNeighbourExactCounts(setup.latestNeighbourCountSettings) : "on" : "off"}`,
    formatStrictDroughtQuotaSetup(strictDroughtQuota),
    formatEmpiricalDroughtQuotaSetup(setup),
    `Month-end carry-over: ${setup.monthEndCarryOverBiasEnabled ? (setup.monthEndCarryOverStrength ?? "normal") : "off"}`,
    `Use counts when constructing candidates: ${setup.monthlyConstructiveEnabled ? "on" : "off"}`,
    `Acceptance needs counts: ${formatAcceptanceNeedsCounts(setup.acceptanceNeedsCounts)}`,
    `Extra MiAN post-filter: ${setup.acceptanceNeedsEnabled ? (setup.acceptanceNeedsHardExclude ? "hard exclude" : "on") : "off"}`,
  ];
  const filters: string[] = [
    `SDE1 ${knobs.enableSDE1 ? `on (${countList(setup.sde1Exclusions)})` : "off"}`,
    `HC3 ${knobs.enableHC3 ? `on (${countList(setup.hc3Exclusions)})` : "off"}`,
  ];
  if (setup.monthlyOriginProfile) {
    const origin = setup.monthlyOriginProfile;
    generation.push(`Monthly Bucket Origin Profile: ${origin.enabled ? "on" : "off"}; ${origin.planning?.mode === "afterHistory" ? "after loaded history; configuration experiment, known-result tuning is retrospective" : "calendar target"}; profile target ${origin.target?.targetDrawDate ?? "unavailable"}; calendar target ${origin.planning?.calendarTarget?.targetDrawDate ?? origin.target?.targetDrawDate ?? "unavailable"}; other panel targets unchanged`);
  }
  const sumFilter = formatSumFilter(setup.sumFilter);
  if (sumFilter) filters.push(sumFilter);
  if (setup.digitWidthConstraintEnabled) filters.push(`Digit width: ${setup.digitWidthSingleDigitPercent ?? "-"}%`);
  const repeatedTerminalFamiliesRule = normalizeRepeatedTerminalDigitFamilyRule({
    enabled: !!setup.repeatedTerminalFamiliesEnabled,
    mode: setup.repeatedTerminalFamiliesMode,
    count: setup.repeatedTerminalFamiliesCount,
    scope: setup.repeatedTerminalFamiliesScope,
  });
  if (repeatedTerminalFamiliesRule) {
    filters.push(`Repeated terminal digit families: ${formatRepeatedTerminalDigitFamilyRule(repeatedTerminalFamiliesRule)}`);
  }
  const lastDrawOverlap = formatLastDrawOverlapSetup(setup);
  if (lastDrawOverlap) filters.push(lastDrawOverlap);
  if (countList(setup.previousNeighbourConstraintNumbers) > 0) {
    filters.push(`Previous +/- targets: ${countList(setup.previousNeighbourConstraintNumbers)}`);
  }

  const selections: string[] = [];
  const selectionCounts: Array<[unknown, string]> = [
    [setup.userSelectedNumbers, "User-selected strip"],
    [setup.excludedNumbers, "User exclusions"],
    [setup.hotColdForcedNumbers, "Hot/cold forced"],
    [setup.hotColdExcludedNumbers, "Hot/cold excluded"],
    [setup.droughtBreakSelectedNumbers, "Drought-break forced"],
    [setup.pasteWeightedForcedNumbers, "Paste-weighted forced"],
    [setup.signalConfluenceForcedNumbers, "Signal Confluence forced"],
    [setup.selectedCarryOverBoostNumbers, "Carry-over boosted"],
    [setup.generationForcedNumbers, "Effective generation forced"],
    [setup.allExcludedNumbers, "Effective generation exclusions"],
  ];
  for (const [value, label] of selectionCounts) {
    const count = countList(value);
    if (count > 0) selections.push(`${label}: ${count}`);
  }
  const selectionInsights = normalizeSelectionInsightsSnapshotForJournal(setup.selectionInsightsSnapshot);
  if (selectionInsights?.enabled) {
    selections.push(`Selection insights: predicted companions ${formatDraftNumbers(selectionInsights.predictedCompanionNumbers)}`);
  }
  const neighbourAtlas = buildNeighbourAtlasProvenanceForJournal(
    setup.neighbourAtlasEvidence,
    setupNumberList(setup, "userSelectedNumbers"),
  );
  if (neighbourAtlas) {
    selections.push(`Neighbour Atlas: ${neighbourAtlas.snapshot.historySourceLabel}; ${neighbourAtlas.selectedTargetNumbers.length} selected-cloud matches; observe-only`);
  }

  return {
    window: formatWindowSummary(setup),
    oddEvenRatios: Array.isArray(setup.selectedRatios) && setup.selectedRatios.length
      ? setup.selectedRatios.join(", ")
      : "Off",
    generation: [...generation, `Terminal shape quotas: ${setup.terminalShapeQuotaEnabled
      ? Array.isArray(setup.selectedTerminalShapes) && setup.selectedTerminalShapes.length ? setup.selectedTerminalShapes.join(", ") : "ON; none selected"
      : "Off"}`, `Terminal shape selection: ${setup.terminalRunShapeLinkEnabled && setup.terminalRunRuleEnabled ? "Linked to selected runs" : terminalShapeSelectionModeLabel(setup.terminalShapeIndependentSettings?.selectionMode)}`, `Terminal shape allocation shares: ${setup.terminalShapeAllocationBasis === "equal" ? "equal manual plan, not historical support" : "real historical counts"}`, `Terminal run / shape link: ${setup.terminalRunShapeLinkEnabled
        ? setup.terminalRunRuleEnabled ? `On; ${setup.terminalShapeLinkEvidence?.matchingDraws ?? "unrecorded"} matching real draws; each draw counted once; historical association only`
          : "Paused; run rules off; independent shape settings"
        : "Off; independent shape settings"}`, `Exact terminal run rules: ${setup.terminalRunRuleEnabled
        ? `${setup.terminalRunUseAllObserved ? "all observed runs" : "manual selection"}; ${setup.terminalRunMode ?? "allocation"}${setup.terminalRunMode !== "requireAll" ? `; ${setup.terminalRunAllocationBasis === "equal" ? "equal user allocation, not historical support" : "real WFMQYH count shares"}` : ""}; ${Array.isArray(setup.selectedTerminalRuns) && setup.selectedTerminalRuns.length ? setup.selectedTerminalRuns.join(", ") : "none selected"}; maximal circular runs only`
        : "Off"}`],
    filters,
    selections,
  };
}

export function normalizePredictionJournalInputs(inputs: PredictionJournalInputs): PredictionJournalInputs {
  const output: PredictionJournalInputs = {};
  const oddEvenRatio = normalizeRatio(inputs.oddEvenRatio);
  const numbers = normalizeNumberListInOrder(inputs.numbers, 1, 45);
  const terminalDigits = normalizeTerminalDigits(inputs.terminalDigits);
  const monthlyBuckets = normalizeBucketCounts(inputs.monthlyBuckets);
  const lowMidHigh = normalizeCountObject(inputs.lowMidHigh, ["low", "mid", "high"] as const);
  const singleDouble = normalizeCountObject(inputs.singleDouble, ["single", "double"] as const);
  const sumRange = normalizeRange(inputs.sumRange);
  const ogaRange = normalizeRange(inputs.ogaRange);
  const confidence = normalizeInteger(inputs.confidence);
  const selectionReason = normalizePredictionSelectionReason(inputs.selectionReason);

  if (oddEvenRatio) output.oddEvenRatio = oddEvenRatio;
  if (numbers) output.numbers = numbers;
  if (monthlyBuckets) output.monthlyBuckets = monthlyBuckets;
  if (lowMidHigh) output.lowMidHigh = lowMidHigh;
  if (singleDouble) output.singleDouble = singleDouble;
  if (sumRange) output.sumRange = sumRange;
  if (terminalDigits) output.terminalDigits = terminalDigits;
  if (typeof inputs.trendRatio === "string" && inputs.trendRatio.trim()) output.trendRatio = inputs.trendRatio.trim();
  if (normalizeInteger(inputs.previousRepeatCount) !== undefined) output.previousRepeatCount = normalizeInteger(inputs.previousRepeatCount);
  if (normalizeInteger(inputs.previousNeighbourHitCount) !== undefined) output.previousNeighbourHitCount = normalizeInteger(inputs.previousNeighbourHitCount);
  if (normalizeInteger(inputs.droughtBreakCount) !== undefined) output.droughtBreakCount = normalizeInteger(inputs.droughtBreakCount);
  if (normalizeInteger(inputs.carryOverCount) !== undefined) output.carryOverCount = normalizeInteger(inputs.carryOverCount);
  if (ogaRange) output.ogaRange = ogaRange;
  if (confidence !== undefined) output.confidence = Math.min(100, confidence);
  if (Array.isArray(inputs.selectionReasons)) {
    const reasons = normalizePredictionSelectionReasons(inputs.selectionReasons);
    if (reasons.length) output.selectionReasons = reasons;
  }
  else if (selectionReason) output.selectionReason = selectionReason;
  if (typeof inputs.notes === "string" && inputs.notes.trim()) output.notes = inputs.notes.trim();

  return output;
}

export function drawFingerprint(draw: Draw): string {
  const main = normalizeNumberList(draw.main, 1, 45)?.join(",") ?? "";
  const supp = normalizeNumberList(draw.supp, 1, 45)?.join(",") ?? "";
  return `${draw.date}|main:${main}|supp:${supp}`;
}

export function normalizePredictionJournalShortlistInputs(inputs: PredictionJournalInputs): PredictionJournalInputs {
  return normalizePredictionJournalInputs({
    numbers: inputs.numbers,
    confidence: inputs.confidence,
    selectionReason: inputs.selectionReason,
    selectionReasons: inputs.selectionReasons,
    notes: inputs.notes,
  });
}

export function buildPredictionJournalEntry(options: BuildPredictionJournalEntryOptions): PredictionJournalEntry {
  const now = options.now ?? new Date().toISOString();
  const previous = options.previousEntry;
  if (options.windfallPredictor && !isWindfallPredictorSnapshot(options.windfallPredictor)) throw new Error("The Windfall Predictor receipt is invalid. Nothing was saved.");
  const windfallPredictor = previous?.windfallPredictor ?? (options.windfallPredictor
    ? JSON.parse(JSON.stringify(options.windfallPredictor)) as WindfallPredictorSnapshot : undefined);
  const evidencePortfolio = previous?.evidencePortfolio ?? (
    options.evidencePortfolio && isEvidencePortfolioSnapshot(options.evidencePortfolio)
      ? JSON.parse(JSON.stringify(options.evidencePortfolio)) as EvidencePortfolioSnapshot : undefined
  );
  // Notes, reasons and review edits must not rewrite the historical setup, including missing legacy data.
  const setupSnapshot = previous ? cloneSetupSnapshot(previous.setupSnapshot)
    : windfallPredictor ? undefined : evidencePortfolio ? cloneSetupSnapshot(evidencePortfolio.settingsSnapshot)
      : cloneSetupSnapshot(options.setupSnapshot);
  const inputMode = options.inputMode === null ? undefined : options.inputMode ?? previous?.inputMode;
  const inputs = inputMode === "shortlist"
    ? normalizePredictionJournalShortlistInputs(options.inputs)
    : normalizePredictionJournalInputs(options.inputs);
  const reviewStatus = normalizeReviewStatus(options.reviewStatus ?? previous?.reviewStatus);
  const reviewedAt = reviewStatus === "reviewedByUser"
    ? previous?.reviewStatus === "reviewedByUser" && previous.reviewedAt ? previous.reviewedAt : now
    : undefined;
  const captureBatch = options.captureBatch === undefined
    ? clonePredictionCaptureBatch(previous?.captureBatch)
    : clonePredictionCaptureBatch(options.captureBatch);
  const firstTargetDate = previous?.setupTiming?.firstTargetDate ?? evidencePortfolio?.targetDate
    ?? findNextHistoryDrawDate([options.latestDraw], now).targetDate;
  const emptyMonthWindow = options.targetKind === "restOfMonth" && firstTargetDate?.slice(0, 7) !== portfolioIsoDate(options.latestDraw.date).slice(0, 7);
  const setupTiming = previous && !previous.setupTiming ? undefined : setupSnapshot?.automaticSetupContext
    ? setupSaveTiming(emptyMonthWindow ? null : firstTargetDate, previous?.createdAt ?? now, now,
      setupSnapshot.monthlyOriginProfile?.planning?.configurationExperiment === true) : undefined;
  const gamePrizeReports = normalizeGamePrizeReports(options.gamePrizeReports ?? previous?.gamePrizeReports, captureBatch?.games.map(game => game.mainKey) ?? []);

  return {
    id: previous?.id ?? options.id ?? `prediction-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
    revision: previous ? previous.revision + 1 : 1,
    anchorLatestDrawDate: previous?.anchorLatestDrawDate ?? options.latestDraw.date,
    anchorDrawFingerprint: previous?.anchorDrawFingerprint ?? drawFingerprint(options.latestDraw),
    targetKind: evidencePortfolio || windfallPredictor ? "nextDraw" : options.targetKind,
    reviewStatus,
    reviewedAt,
    archivedAt: previous?.archivedAt,
    inputs,
    setupSnapshot,
    setupTiming,
    gamePrizeReports: Object.keys(gamePrizeReports).length ? gamePrizeReports : undefined,
    outcomeAnnotationsUpdatedAt: previous?.outcomeAnnotationsUpdatedAt,
    setupSummary: setupSnapshot ? summarizePredictionJournalSetup(setupSnapshot) : previous?.setupSummary,
    provenance: windfallPredictor ? undefined : buildPredictionJournalProvenance(inputs, setupSnapshot),
    captureBatch,
    inputMode,
    evidencePortfolio,
    windfallPredictor,
  };
}

export function parsePredictionJournalDate(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const iso = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    return Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  }

  const mdyy = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if (mdyy) {
    const year = Number(mdyy[3]);
    return Date.UTC(year < 100 ? 2000 + year : year, Number(mdyy[1]) - 1, Number(mdyy[2]));
  }

  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

const monthKeyFromTime = (time: number): string => {
  const date = new Date(time);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
};

const orderRealDraws = (history: Draw[]): OrderedDraw[] => history
  .map((draw, index) => ({ draw, index, time: parsePredictionJournalDate(draw.date), fingerprint: drawFingerprint(draw) }))
  .filter((row): row is Omit<OrderedDraw, "monthKey"> => !row.draw.isSimulated && row.time !== null)
  .map((row) => ({ ...row, monthKey: monthKeyFromTime(row.time) }))
  .sort((a, b) => (a.time - b.time) || (a.index - b.index));

const findAnchorIndex = (entry: PredictionJournalEntry, ordered: OrderedDraw[]): number => {
  const exact = ordered.findIndex((row) => row.fingerprint === entry.anchorDrawFingerprint);
  if (exact >= 0) return exact;
  return ordered.findIndex((row) => row.draw.date === entry.anchorLatestDrawDate);
};

export function predictionCaptureTargetDate(entry: PredictionJournalEntry): string | null {
  if (entry.setupTiming?.firstTargetDate) return portfolioIsoDate(entry.setupTiming.firstTargetDate) || null;
  return findNextHistoryDrawDate([{ date: entry.anchorLatestDrawDate, main: [], supp: [] }]).targetDate;
}

const targetDrawsForEntry = (entry: PredictionJournalEntry, ordered: OrderedDraw[], anchorIndex: number): Draw[] => {
  if (entry.windfallPredictor) return ordered.filter(row => portfolioIsoDate(row.draw.date) === entry.windfallPredictor!.targetDate).map(row => row.draw).slice(0, 1);
  if (entry.evidencePortfolio) {
    return ordered.filter(row => portfolioIsoDate(row.draw.date) === entry.evidencePortfolio!.targetDate).map(row => row.draw).slice(0, 1);
  }
  const anchor = ordered[anchorIndex];
  const future = ordered.slice(anchorIndex + 1);
  if (entry.targetKind === "nextDraw") return future.slice(0, 1).map((row) => row.draw);
  if (entry.targetKind === "next2Draws") return future.slice(0, 2).map((row) => row.draw);
  if (entry.targetKind === "next3Draws") return future.slice(0, 3).map((row) => row.draw);
  return future.filter((row) => row.monthKey === anchor.monthKey).map((row) => row.draw);
};

export function computePredictionJournalStatus(entry: PredictionJournalEntry, history: Draw[]): PredictionJournalComputedStatus {
  const ordered = orderRealDraws(history);
  const anchorIndex = findAnchorIndex(entry, ordered);

  if (anchorIndex < 0) {
    return {
      status: "void",
      canEdit: false,
      targetDraws: [],
      reason: "Anchor draw was not found in real draw history.",
    };
  }

  if (entry.captureBatch && entry.targetKind === "nextDraw" && !entry.windfallPredictor && !entry.evidencePortfolio) {
    const targetDate = predictionCaptureTargetDate(entry);
    const recorded = targetDate ? ordered.filter(row => portfolioIsoDate(row.draw.date) === targetDate).map(row => row.draw) : [];
    const target = targetDate && targetDate > portfolioIsoDate(entry.anchorLatestDrawDate)
      ? eligibleJournalPrizeTarget(recorded, recorded[0]) : undefined;
    if (target) return { status: "scored", canEdit: false, targetDraws: [target] };
    if (!targetDate || ordered.length > anchorIndex + 1) {
      return { status: "locked", canEdit: false, targetDraws: [], reason: "The intended draw result is missing or invalid. Later results are not substituted." };
    }
    return { status: "pending", canEdit: true, targetDraws: [] };
  }

  const targetDraws = targetDrawsForEntry(entry, ordered, anchorIndex);
  if (targetDraws.length === 0) {
    return { status: "pending", canEdit: true, targetDraws };
  }

  if (entry.targetKind === "restOfMonth") {
    const anchor = ordered[anchorIndex];
    const futureAfterMonth = ordered.slice(anchorIndex + 1).some((row) => row.monthKey !== anchor.monthKey && row.time > anchor.time);
    return {
      status: futureAfterMonth ? "scored" : "locked",
      canEdit: false,
      targetDraws,
      reason: futureAfterMonth ? undefined : "Locked because target month has started but has not closed in history yet.",
    };
  }

  const completeCount = TARGET_COMPLETE_COUNTS[entry.targetKind];
  return {
    status: targetDraws.length >= completeCount ? "scored" : "locked",
    canEdit: false,
    targetDraws,
    reason: targetDraws.length >= completeCount ? undefined : "Locked because at least one target draw has arrived.",
  };
}

export function canEditPredictionJournalEntry(entry: PredictionJournalEntry, history: Draw[]): boolean {
  return computePredictionJournalStatus(entry, history).canEdit;
}

const drawNumbers = (draw: Draw): number[] => [
  ...(normalizeNumberList(draw.main, 1, 45) ?? []),
  ...(normalizeNumberList(draw.supp, 1, 45) ?? []),
];

const drawSuppNumbers = (draw: Draw): number[] => (
  normalizeNumberList(draw.supp, 1, 45) ?? []
);

const targetNumbers = (draws: Draw[]): number[] => draws.flatMap(drawNumbers);

const countOddEven = (numbers: number[]): { odd: number; even: number } => numbers.reduce((acc, number) => {
  if (number % 2 === 0) acc.even += 1;
  else acc.odd += 1;
  return acc;
}, { odd: 0, even: 0 });

const formatNumberList = (numbers: number[]): string => numbers.join(", ");

const bucketKeyForCount = (count: number): PredictionBucketKey => {
  if (count <= 0) return "undrawn";
  if (count >= 8) return "times8";
  return `times${count}` as PredictionBucketKey;
};

const countMonthlyBucketMixForTargets = (targets: Draw[], history: Draw[]): PredictionBucketCounts => {
  const ordered = orderRealDraws(history);
  const output: PredictionBucketCounts = {};

  for (const target of targets) {
    const targetTime = parsePredictionJournalDate(target.date);
    if (targetTime === null) continue;
    const targetMonthKey = monthKeyFromTime(targetTime);
    const priorSameMonth = ordered.filter((row) => row.time < targetTime && row.monthKey === targetMonthKey);
    const priorCounts = new Map<number, number>();

    for (const row of priorSameMonth) {
      for (const number of drawNumbers(row.draw)) {
        priorCounts.set(number, (priorCounts.get(number) ?? 0) + 1);
      }
    }

    for (const number of drawNumbers(target)) {
      const key = bucketKeyForCount(priorCounts.get(number) ?? 0);
      output[key] = (output[key] ?? 0) + 1;
    }
  }

  return output;
};

const formatBucketCounts = (counts: PredictionBucketCounts, onlyKeys?: PredictionBucketKey[]): string => {
  const keys = onlyKeys ?? BUCKET_KEYS;
  const parts = keys
    .filter((key) => counts[key] !== undefined && counts[key] !== 0)
    .map((key) => `${BUCKET_LABELS[key]} ${counts[key]}`);
  return parts.length ? parts.join(", ") : "None";
};

const compareBucketCounts = (predicted: PredictionBucketCounts, actual: PredictionBucketCounts): { result: PredictionScoreResult; error: number } => {
  let error = 0;
  let compared = 0;
  for (const key of BUCKET_KEYS) {
    if (predicted[key] === undefined) continue;
    compared += 1;
    error += Math.abs((predicted[key] ?? 0) - (actual[key] ?? 0));
  }
  if (!compared) return { result: "recorded", error: 0 };
  if (error === 0) return { result: "hit", error };
  return { result: error <= 2 ? "partial" : "miss", error };
};

export function scorePredictionJournalEntry(entry: PredictionJournalEntry, history: Draw[]): ScoredPredictionJournalEntry {
  const status = computePredictionJournalStatus(entry, history);
  const inputs = entry.inputs;
  const actualNumbers = targetNumbers(status.targetDraws);
  const actualNumberSet = new Set(actualNumbers);
  const scores: PredictionScore[] = [];

  if (entry.windfallPredictor) {
    const checked = scoreWindfallPredictor(entry.windfallPredictor, history);
    if (checked.actual) checked.games.forEach((game, index) => scores.push({
      key: `windfallPredictorGame${index + 1}`, label: `${entry.windfallPredictor!.version} game ${index + 1} · ${game.recipe}`,
      predicted: `Mains ${game.main.join(", ")} · suggested supps ${game.supp.join(", ")}`,
      actual: `${game.hits}/8 overlap · six-main prize ${game.division}`,
      result: game.status === "Hit" ? "hit" : game.status === "Partial" ? "partial" : "miss",
      hitCount: game.hits!, predictedCount: 8, actualCount: 8,
      detail: "Hit means all eight overlap; partial means one to seven, not a prize. Prize checking uses only the six listed mains. Suggested supplementary roles are scored separately.",
    }));
    return { ...entry, ...status, scores };
  }

  if (status.targetDraws.length === 0 || entry.inputMode === "playedGames") {
    return { ...entry, ...status, scores };
  }

  if (entry.inputMode === "shortlist") {
    const pool = [...new Set(inputs.numbers ?? [])];
    const hits = pool.filter(number => actualNumberSet.has(number));
    if (pool.length) scores.push({
      key: "shortlistCoverage",
      label: "Shortlist coverage",
      predicted: formatNumberList(pool),
      actual: formatNumberList([...actualNumberSet].sort((a, b) => a - b)),
      result: "recorded",
      detail: `${hits.length} of ${actualNumberSet.size} distinct target numbers covered by a ${pool.length}-number pool. ${hits.length ? `Covered: ${formatNumberList(hits)}. ` : ""}Coverage only, not a played-game prize or a predictive hit/miss score. Larger pools naturally cover more numbers.`,
      hitCount: hits.length,
      predictedCount: pool.length,
      actualCount: actualNumberSet.size,
    });
    return { ...entry, ...status, scores };
  }

  if (inputs.oddEvenRatio) {
    const drawLevelRatios = status.targetDraws.map((draw) => {
      const counts = countOddEven(drawNumbers(draw));
      return `${counts.odd}:${counts.even}`;
    });
    scores.push({
      key: "oddEvenRatio",
      label: "Odd/even ratio",
      predicted: inputs.oddEvenRatio,
      actual: drawLevelRatios.join(", "),
      result: drawLevelRatios.includes(inputs.oddEvenRatio) ? "hit" : "miss",
      detail: status.targetDraws.length > 1
        ? "Draw-level ratio checked against each target draw in the window."
        : undefined,
    });
  }

  if (inputs.numbers?.length) {
    const hits = inputs.numbers.filter((number) => actualNumberSet.has(number));
    scores.push({
      key: "numbers",
      label: "Numbers",
      predicted: formatNumberList(inputs.numbers),
      actual: formatNumberList([...new Set(actualNumbers)].sort((a, b) => a - b)),
      result: hits.length === inputs.numbers.length ? "hit" : hits.length > 0 ? "partial" : "miss",
      detail: hits.length ? `Hits: ${formatNumberList(hits)}` : "No listed numbers appeared in the target draw window.",
      hitCount: hits.length,
      predictedCount: inputs.numbers.length,
      actualCount: actualNumberSet.size,
    });
  }

  const dgaAutoSupps = entry.provenance?.dgaAutoSupps
    ?? buildPredictionJournalProvenance(inputs, entry.setupSnapshot).dgaAutoSupps;
  if (dgaAutoSupps?.suppNumbers.length === 2) {
    const firstTargetDraw = status.targetDraws[0];
    const actualSupps = drawSuppNumbers(firstTargetDraw);
    const actualSuppSet = new Set(actualSupps);
    const suppHits = dgaAutoSupps.suppNumbers.filter((number) => actualSuppSet.has(number));
    scores.push({
      key: "dgaAutoSupps",
      label: "DGA Auto supps",
      predicted: formatNumberList(dgaAutoSupps.suppNumbers),
      actual: actualSupps.length ? formatNumberList(actualSupps) : "No supplementary numbers recorded",
      result: suppHits.length === 2 ? "hit" : suppHits.length === 1 ? "partial" : "miss",
      detail: `${suppHits.length}/2 Auto-suggested supp${suppHits.length === 1 ? "" : "s"} matched the first target draw${firstTargetDraw.date ? ` (${firstTargetDraw.date})` : ""}${suppHits.length ? `: ${formatNumberList(suppHits)}` : "."}`,
      hitCount: suppHits.length,
      predictedCount: 2,
      actualCount: actualSupps.length,
    });
  }

  const neighbourAtlas = entry.provenance?.neighbourAtlas
    ?? buildPredictionJournalProvenance(inputs, entry.setupSnapshot).neighbourAtlas;
  const neighbourAtlasCloud = neighbourAtlas?.snapshot.currentCloud;
  if (neighbourAtlasCloud?.targetNumbers.length) {
    const firstTargetDraw = status.targetDraws[0];
    const firstTargetNumbers = [...new Set(drawNumbers(firstTargetDraw))].sort((left, right) => left - right);
    const firstTargetSet = new Set(firstTargetNumbers);
    const cloudHits = neighbourAtlasCloud.targetNumbers.filter((number) => firstTargetSet.has(number));
    const ordinal = neighbourAtlas?.snapshot.ordinalEvidence ?? null;
    scores.push({
      key: "neighbourAtlasReplay",
      label: "Neighbour Atlas replay",
      predicted: formatNumberList(neighbourAtlasCloud.targetNumbers),
      actual: formatNumberList(firstTargetNumbers),
      result: "recorded",
      detail: [
        `${cloudHits.length}/${neighbourAtlasCloud.targetNumbers.length} unique cloud targets appeared in the first target draw${firstTargetDraw.date ? ` (${firstTargetDraw.date})` : ""}`,
        cloudHits.length ? `observed ${formatNumberList(cloudHits)}` : "no cloud targets observed",
        ordinal
          ? `${ordinal.sampleQuality.toLowerCase()} D${ordinal.drawOrdinal} reference (${ordinal.trials} trials)`
          : "draw-stage reference unavailable",
        "observe-only audit; not scored as a predictive hit or miss",
      ].join("; ") + ".",
      hitCount: cloudHits.length,
      predictedCount: neighbourAtlasCloud.targetNumbers.length,
      actualCount: firstTargetNumbers.length,
    });
  }

  if (inputs.monthlyBuckets) {
    const actualBuckets = countMonthlyBucketMixForTargets(status.targetDraws, history);
    const comparedKeys = BUCKET_KEYS.filter((key) => inputs.monthlyBuckets?.[key] !== undefined);
    const comparison = compareBucketCounts(inputs.monthlyBuckets, actualBuckets);
    scores.push({
      key: "monthlyBuckets",
      label: "Monthly bucket mix",
      predicted: formatBucketCounts(inputs.monthlyBuckets, comparedKeys),
      actual: formatBucketCounts(actualBuckets, comparedKeys),
      result: comparison.result,
      error: comparison.error,
    });
  }

  if (inputs.singleDouble && (inputs.singleDouble.single !== undefined || inputs.singleDouble.double !== undefined)) {
    const single = actualNumbers.filter((number) => number >= 1 && number <= 9).length;
    const double = actualNumbers.filter((number) => number >= 10 && number <= 45).length;
    const singleError = inputs.singleDouble.single === undefined ? 0 : Math.abs(inputs.singleDouble.single - single);
    const doubleError = inputs.singleDouble.double === undefined ? 0 : Math.abs(inputs.singleDouble.double - double);
    const error = singleError + doubleError;
    scores.push({
      key: "singleDouble",
      label: "Single/double digit",
      predicted: `${inputs.singleDouble.single ?? "-"} single / ${inputs.singleDouble.double ?? "-"} double`,
      actual: `${single} single / ${double} double`,
      result: error === 0 ? "hit" : error <= 2 ? "partial" : "miss",
      error,
    });
  }

  if (inputs.sumRange && (inputs.sumRange.min !== undefined || inputs.sumRange.max !== undefined)) {
    const sum = actualNumbers.reduce((total, number) => total + number, 0);
    const min = inputs.sumRange.min ?? Number.NEGATIVE_INFINITY;
    const max = inputs.sumRange.max ?? Number.POSITIVE_INFINITY;
    scores.push({
      key: "sumRange",
      label: "Sum range",
      predicted: `${inputs.sumRange.min ?? "-"}-${inputs.sumRange.max ?? "-"}`,
      actual: String(sum),
      result: sum >= min && sum <= max ? "hit" : "miss",
      error: sum < min ? min - sum : sum > max ? sum - max : 0,
    });
  }

  if (inputs.terminalDigits?.length) {
    const actualDigits = [...new Set(actualNumbers.map((number) => number % 10))].sort((a, b) => a - b);
    const actualDigitSet = new Set(actualDigits);
    const hits = inputs.terminalDigits.filter((digit) => actualDigitSet.has(digit));
    scores.push({
      key: "terminalDigits",
      label: "Terminal digits",
      predicted: formatNumberList(inputs.terminalDigits),
      actual: formatNumberList(actualDigits),
      result: hits.length === inputs.terminalDigits.length ? "hit" : hits.length > 0 ? "partial" : "miss",
      detail: hits.length ? `Observed digits: ${formatNumberList(hits)}` : "No listed terminal digits appeared.",
      hitCount: hits.length,
      predictedCount: inputs.terminalDigits.length,
      actualCount: actualDigits.length,
    });
  }

  const recordedFields: Array<[keyof PredictionJournalInputs, string, string]> = [
    ["trendRatio", "Trend ratio", inputs.trendRatio ?? ""],
    ["previousRepeatCount", "Previous-repeat count", inputs.previousRepeatCount === undefined ? "" : String(inputs.previousRepeatCount)],
    ["previousNeighbourHitCount", "Previous ±1/±2 count", inputs.previousNeighbourHitCount === undefined ? "" : String(inputs.previousNeighbourHitCount)],
    ["droughtBreakCount", "Drought-break count", inputs.droughtBreakCount === undefined ? "" : String(inputs.droughtBreakCount)],
    ["carryOverCount", "Carry-over count", inputs.carryOverCount === undefined ? "" : String(inputs.carryOverCount)],
  ];

  for (const [key, label, predicted] of recordedFields) {
    if (!predicted) continue;
    scores.push({
      key,
      label,
      predicted,
      actual: "Recorded for review; not scored in V1",
      result: "recorded",
    });
  }

  return { ...entry, ...status, scores };
}

const isPredictionJournalEntry = (value: unknown): value is PredictionJournalEntry => {
  if (!value || typeof value !== "object") return false;
  const entry = value as PredictionJournalEntry;
  return typeof entry.id === "string"
    && typeof entry.createdAt === "string"
    && typeof entry.updatedAt === "string"
    && typeof entry.revision === "number"
    && typeof entry.anchorLatestDrawDate === "string"
    && typeof entry.anchorDrawFingerprint === "string"
    && ["nextDraw", "next2Draws", "next3Draws", "restOfMonth"].includes(entry.targetKind)
    && !!entry.inputs
    && typeof entry.inputs === "object"
    && (entry.windfallPredictor === undefined || isWindfallPredictorSnapshot(entry.windfallPredictor));
};

const normalizeStoredPredictionJournalEntry = (entry: PredictionJournalEntry): PredictionJournalEntry => {
  const inputs = entry.inputMode === "shortlist"
    ? normalizePredictionJournalShortlistInputs(entry.inputs)
    : normalizePredictionJournalInputs(entry.inputs);
  const reviewStatus = normalizeReviewStatus(entry.reviewStatus);
  const evidencePortfolio = isEvidencePortfolioSnapshot(entry.evidencePortfolio) ? entry.evidencePortfolio : undefined;
  const windfallPredictor = isWindfallPredictorSnapshot(entry.windfallPredictor) ? entry.windfallPredictor : undefined;
  const captureBatch = clonePredictionCaptureBatch(entry.captureBatch);
  const gamePrizeReports = normalizeGamePrizeReports(entry.gamePrizeReports, captureBatch?.games.map(game => game.mainKey) ?? []);
  return {
    ...entry,
    targetKind: evidencePortfolio || windfallPredictor ? "nextDraw" : entry.targetKind,
    inputs,
    reviewStatus,
    reviewedAt: reviewStatus === "reviewedByUser" && typeof entry.reviewedAt === "string" ? entry.reviewedAt : undefined,
    archivedAt: typeof entry.archivedAt === "string" ? entry.archivedAt : undefined,
    provenance: windfallPredictor ? undefined : buildPredictionJournalProvenance(inputs, entry.setupSnapshot),
    captureBatch,
    gamePrizeReports: Object.keys(gamePrizeReports).length ? gamePrizeReports : undefined,
    outcomeAnnotationsUpdatedAt: typeof entry.outcomeAnnotationsUpdatedAt === "string" && Number.isFinite(Date.parse(entry.outcomeAnnotationsUpdatedAt)) ? entry.outcomeAnnotationsUpdatedAt : undefined,
    inputMode: entry.inputMode === "playedGames" || entry.inputMode === "shortlist" ? entry.inputMode : undefined,
    evidencePortfolio,
    windfallPredictor,
  };
};

const entryTimestamp = (entry: PredictionJournalEntry): number => {
  const parsed = Date.parse(entry.updatedAt);
  return Number.isFinite(parsed) ? parsed : 0;
};

const importedEntryIsNewer = (
  imported: PredictionJournalEntry,
  existing: PredictionJournalEntry,
): boolean => {
  if (imported.revision !== existing.revision) return imported.revision > existing.revision;
  return entryTimestamp(imported) > entryTimestamp(existing);
};

export function createPredictionJournalBackup(
  entries: PredictionJournalEntry[],
  options: { exportedAt?: string; sourceOrigin?: string } = {},
): PredictionJournalBackup {
  const sourceOrigin = options.sourceOrigin?.trim();
  return {
    format: PREDICTION_JOURNAL_BACKUP_FORMAT,
    version: PREDICTION_JOURNAL_BACKUP_VERSION,
    exportedAt: options.exportedAt ?? new Date().toISOString(),
    ...(sourceOrigin ? { sourceOrigin } : {}),
    entries: entries.filter(isPredictionJournalEntry),
  };
}

export function serializePredictionJournalBackup(
  entries: PredictionJournalEntry[],
  options: { exportedAt?: string; sourceOrigin?: string } = {},
): string {
  return JSON.stringify(createPredictionJournalBackup(entries, options), null, 2);
}

export function parsePredictionJournalBackup(raw: string): ParsedPredictionJournalBackup {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("The selected file is not valid JSON.");
  }

  const legacyArray = Array.isArray(parsed);
  let rawEntries: unknown[];
  let sourceOrigin: string | undefined;
  let exportedAt: string | undefined;

  if (Array.isArray(parsed)) {
    rawEntries = parsed;
  } else if (parsed && typeof parsed === "object") {
    const backup = parsed as Partial<PredictionJournalBackup> & { entries?: unknown };
    if (backup.format !== PREDICTION_JOURNAL_BACKUP_FORMAT) {
      throw new Error("This JSON file is not a Windfall Prediction Journal backup.");
    }
    if (backup.version !== PREDICTION_JOURNAL_BACKUP_VERSION) {
      throw new Error(`Prediction Journal backup version ${String(backup.version)} is not supported.`);
    }
    if (!Array.isArray(backup.entries)) {
      throw new Error("This Prediction Journal backup does not contain an entries list.");
    }
    rawEntries = backup.entries;
    sourceOrigin = typeof backup.sourceOrigin === "string" ? backup.sourceOrigin : undefined;
    exportedAt = typeof backup.exportedAt === "string" ? backup.exportedAt : undefined;
  } else {
    throw new Error("This JSON file does not contain Prediction Journal entries.");
  }

  const entries = rawEntries
    .filter(isPredictionJournalEntry)
    .map(normalizeStoredPredictionJournalEntry);

  return {
    entries,
    rejectedCount: rawEntries.length - entries.length,
    sourceOrigin,
    exportedAt,
    legacyArray,
  };
}

export function mergePredictionJournalEntries(
  existingEntries: PredictionJournalEntry[],
  importedEntries: PredictionJournalEntry[],
): PredictionJournalMergeResult {
  const merged = new Map<string, PredictionJournalEntry>();
  existingEntries.filter(isPredictionJournalEntry).forEach((entry) => merged.set(entry.id, entry));

  let addedCount = 0;
  let updatedCount = 0;
  let unchangedCount = 0;

  for (const imported of importedEntries.filter(isPredictionJournalEntry)) {
    const existing = merged.get(imported.id);
    if (!existing) {
      merged.set(imported.id, imported);
      addedCount += 1;
    } else if (importedEntryIsNewer(imported, existing)) {
      merged.set(imported.id, imported);
      updatedCount += 1;
    } else {
      unchangedCount += 1;
    }
  }

  const entries = [...merged.values()].sort((left, right) => (
    entryTimestamp(right) - entryTimestamp(left)
      || right.revision - left.revision
      || left.id.localeCompare(right.id)
  ));

  return { entries, addedCount, updatedCount, unchangedCount };
}

export function loadPredictionJournalEntries(storage: Storage = window.localStorage): PredictionJournalEntry[] {
  try {
    const raw = storage.getItem(PREDICTION_JOURNAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isPredictionJournalEntry).map(normalizeStoredPredictionJournalEntry);
  } catch {
    return [];
  }
}

export function savePredictionJournalEntries(entries: PredictionJournalEntry[], storage: Storage = window.localStorage): void {
  storage.setItem(PREDICTION_JOURNAL_STORAGE_KEY, JSON.stringify(entries.filter(isPredictionJournalEntry)));
  if (typeof window !== "undefined" && storage === window.localStorage) {
    window.dispatchEvent(new Event(PREDICTION_JOURNAL_UPDATED_EVENT));
  }
}

export function clearPredictionJournalEntries(storage: Storage = window.localStorage): void {
  storage.removeItem(PREDICTION_JOURNAL_STORAGE_KEY);
  if (typeof window !== "undefined" && storage === window.localStorage) {
    window.dispatchEvent(new Event(PREDICTION_JOURNAL_UPDATED_EVENT));
  }
}
