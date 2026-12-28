import React, { useMemo, useState, useEffect, useRef, useCallback } from "react";
import { SimulateButton } from "../shared/SimulateButton";
import { ForcedInclusionSummary, type ForcedInclusionSource } from "../shared/ForcedInclusionSummary";
import GenerationConflictSummary from "../GenerationConflictSummary";
import RwR45OutputSummary from "../RwR45OutputSummary";
import type { GenerationPreflight, GenerationPreflightTarget, ForcedRemoval } from "../../lib/generationPreflight";
import type { GeneratedCompositionSnapshot } from "../../lib/generatedComposition";
import { generateExhaustiveCombos } from "../../lib/exhaustiveGenerator";
import { terminalDigitBoostTrace, type TerminalDigitSelectionBoost } from "../../lib/terminalDigitSelectionBoost";
import { isDisplayedValueInRange } from "../../lib/generatedCandidateFilterUtils";
import { formatLatestNeighbourExactCounts, type LatestNeighbourExactCounts } from "../../lib/latestNeighbourExactCounts";
import {
  buildHistoricalPrizeBacktest,
  candidateTerminalComposition,
  formatCandidateRowsForPasteWeightedGenerator,
  selectRowsForCandidateExport,
  type GeneratedCandidateViewRow,
} from "../../lib/generatedCandidates";
import { computeOGA, getOGAPercentile } from "../../utils/oga";
import { CandidateSet, Draw } from "../../types";
import {
  computeWeekdayWindfallPrizeDivision,
  computeWeekdayWindfallPrizeScore,
} from "../../lib/prizeDivisions";
import { ogaPercentileToSimilarity } from "../../lib/ogaQuality";
import {
  MAX_USER_SELECTED_NUMBER,
  MIN_USER_SELECTED_NUMBER,
  normalizeUserSelectedNumbers,
  toggleUserSelectedNumber,
} from "../../lib/userSelectedNumbers";
import {
  normalizeUserExclusionLocks,
  removeUserExcludedNumbers,
} from "../../lib/userExclusionLocks";
import { normalizeManualPrizeCheckNumbers } from "../../lib/manualPrizeCheck";
import { terminalRepetitionShapeForSelection } from "../../lib/terminalShapeQuotas";
import { maximalTerminalDigitRuns } from "../../lib/terminalDigitRuns";
import { selectedTerminalRuleSummary, type SelectedTerminalRule } from "../../lib/selectedTerminalRule";
import {
  computeIdealMonthlyDraw,
  monthlyBucketDisplayForNumber,
  type MonthlyBucketSets,
  type MonthlyBucketNumberDisplay,
  type MonthlyIdealDrawState,
  type StageIdealDrawState,
} from "../../lib/monthlyDrawSummary";
import { computeVirtualRowWindow, type VirtualRowWindow } from "../../lib/virtualRows";
import { HigButton, InfoHelp } from "../shared/HigControls";
import { useOfficialDrawCheck } from "../../hooks/useOfficialDrawCheck";
import OfficialDrawCheckCard from "../OfficialDrawCheckCard";
import type { MonthlyBucketTransitionGovernorProfile } from "../../lib/monthlyBucketTransitionGovernor";
import { TransitionWatchCard } from "./TransitionWatchCard";
import { MonthlyTransitionInfluenceSummary } from "../MonthlyTransitionInfluenceSummary";
import { PredictionCaptureCard } from "./PredictionCaptureCard";
import type { PredictionNumberSourceInput } from "../../lib/predictionNumberSources";
import type {
  PredictionCaptureAction,
  PredictionCaptureBatch,
  PredictionCaptureSession,
} from "../../lib/predictionCapture";
import {
  matchNumbersToPreviousNeighbourAtlas,
  type PreviousNeighbourAtlasEvidenceSnapshot,
} from "../../lib/previousNeighbourAtlasEvidence";

const GENERATED_CANDIDATE_VISIBLE_COLUMN_COUNT = 23;
export const GENERATED_CANDIDATE_PLAY_COST_CENTS = 67;

export const formatGeneratedCandidatePlayCost = (candidateCount: number): string => {
  const safeCount = Number.isFinite(candidateCount) ? Math.max(0, Math.trunc(candidateCount)) : 0;
  return `$${((safeCount * GENERATED_CANDIDATE_PLAY_COST_CENTS) / 100).toFixed(2)}`;
};

/** Settings snapshot captured at export time — written as ## comment rows in CSV */
export interface ExportSettings {
  /** Random coverage mode: exactly 7 rows; hard inclusions/exclusions are honored before random fill. */
  rwr45Enabled?: boolean;
  selectedTerminalRule?: SelectedTerminalRule;
  terminalShapeQuotaOptions?: import("../../lib/terminalShapeQuotas").TerminalShapeQuotaOptions;
  monthlyOriginProfile?: ReturnType<typeof import("../../lib/monthlyBucketOriginProfile").monthlyOriginSnapshot>;
  excludedNumbers: number[];
  /** HC3-excluded numbers (overlap of last two draws) — silently injected by generateCandidates */
  hc3Exclusions: number[];
  /** SDE1-excluded numbers */
  sde1Exclusions: number[];
  selectedOddEvenRatios: string[];
  trendRatioFilter?: {
    lookback: number;
    threshold: number;
    allowedRatios: string[];
    coveragePercent: number;
  };
  lambdaEnabled: boolean;
  lambda: number;
  selectedBoostEnabled: boolean;
  selectedBoostFactor: number;
  monthlyBoostPenalize: boolean;
  /** Whether monthly constructive fill is active */
  monthlyConstructiveEnabled: boolean;
  /** Per-bucket required counts for constructive fill */
  monthlyConstructiveConstraints?: {
    undrawn: number; times1: number; times2: number; times3: number;
    times4: number; times5: number; times6: number; times7: number; times8: number;
  };
  minRecentMatches: number;
  maxLastDrawMatchesEnabled?: boolean;
  maxLastDrawMatchesValue?: number;
  recentMatchBias: number;
  previousNeighbourConstraintNumbers?: number[];
  latestNeighbourSupportEnabled?: boolean;
  latestNeighbourSupportMode?: "pm1" | "pm1pm2";
  latestNeighbourExactCounts?: LatestNeighbourExactCounts;
  entropyEnabled: boolean;
  entropyThreshold: number;
  hammingEnabled: boolean;
  hammingThreshold: number;
  jaccardEnabled: boolean;
  jaccardThreshold: number;
  /** Whether HC3 is enabled */
  enableHC3: boolean;
  /** Whether SDE1 is enabled */
  enableSDE1: boolean;
}

const clampOverlapCount = (value: unknown): number => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.max(0, Math.min(8, Math.trunc(numeric))) : 0;
};

const formatLastDrawOverlapExport = (settings: ExportSettings): string => {
  const min = clampOverlapCount(settings.minRecentMatches);
  const maxEnabled = settings.maxLastDrawMatchesEnabled === true;
  const max = clampOverlapCount(settings.maxLastDrawMatchesValue);
  const bias = settings.recentMatchBias;
  if (min === 0 && !maxEnabled) return `rule=off | bias=${bias}`;
  if (maxEnabled && min > 0 && max === min) return `rule=exactly ${min} | bias=${bias}`;
  if (maxEnabled && min === 0) return `rule=at most ${max} | bias=${bias}`;
  if (!maxEnabled && min > 0) return `rule=at least ${min} | bias=${bias}`;
  if (maxEnabled && min > max) return `rule=conflicting ${min}-${max} | bias=${bias}`;
  return `rule=between ${min}-${max} | bias=${bias}`;
};

export interface GeneratedCandidatesPanelProps {
  terminalDigitBoost?: TerminalDigitSelectionBoost;
  onTrace?: (line: string) => void;
  generationPreflight?: GenerationPreflight;
  undrawnNumbersReminder?: React.ReactNode;
  monthlyOriginPlanningControls?: React.ReactNode;
  forcedRemovalNotice?: ForcedRemoval[];
  onDismissForcedRemovalNotice?: () => void;
  onReviewGenerationConflict?: (target: GenerationPreflightTarget) => void;
  rwR45Composition?: GeneratedCompositionSnapshot | null;
  onGenerate: () => void;
  onStopGenerate?: () => void;
  /** Put every generation control back to its shipped default. */
  onResetGenerationSetup?: () => void;
  candidates: CandidateSet[];
  /** Settings fingerprint written as ## comment rows at the top of every CSV export */
  exportSettings?: ExportSettings;
  quotaWarning?: string;
  isGenerating?: boolean;
  numCandidates: number;
  setNumCandidates: (n: number) => void;
  rwr45Enabled?: boolean;
  setRwr45Enabled?: (enabled: boolean) => void;
  useSelectedTerminalShape?: boolean;
  useSelectedTerminalRuns?: boolean;
  onUseSelectedTerminalShapeChange?: (enabled: boolean) => void;
  onUseSelectedTerminalRunsChange?: (enabled: boolean) => void;
  selectedTerminalStatus?: string;
  monthlyTransitionWatchProfile?: MonthlyBucketTransitionGovernorProfile;
  monthlyTransitionInfluenceProfile?: MonthlyBucketTransitionGovernorProfile;
  monthlyTransitionTargetDrawOrdinal?: number;
  onReviewMonthlyTransitionEvidence?: () => void;
  neighbourAtlasEvidence?: PreviousNeighbourAtlasEvidenceSnapshot | null;
  generationSessionActive?: boolean;
  generationSessionCount?: number;
  onStartGenerationSession?: () => void;
  onEndGenerationSession?: () => void;
  onClearGenerationSession?: () => void;
  onExportGenerationSession?: () => void;
  predictionCaptureSession?: PredictionCaptureSession | null;
  predictionCaptureStorageState?: "loading" | "ready" | "error";
  predictionCaptureStorageMessage?: string;
  /** Panels holding numbers now, recorded per number on each line saved from this panel. */
  lineNumberSources?: readonly PredictionNumberSourceInput[];
  onStartPredictionCapture?: () => void;
  onEndPredictionCapture?: () => void;
  onClearPredictionCapture?: () => void;
  onReplacePredictionCapture?: (session: PredictionCaptureSession) => void;
  onSavePredictionCapture?: (batch: PredictionCaptureBatch) => void;
  onPredictionCaptureOutputAction?: (action: PredictionCaptureAction, candidates: CandidateSet[]) => void;
  forcedNumbers?: number[];
  forcedInclusionSources?: readonly ForcedInclusionSource[];
  onReviewForcedInclusions?: () => void;
  numberConstraintSummary?: React.ReactNode;
  excludedNumbers?: number[];
  userSelectedNumbers: number[];
  setUserSelectedNumbers: (nums: number[]) => void;

  onSelectCandidate: (idx: number) => void;
  onSimulateCandidate?: (idx: number) => void;
  onKeepCandidate?: (idx: number) => void;
  selectedCandidateIdx: number;

  mostRecentDraw: Draw | null;

  manualSimSelected: number[];
  setManualSimSelected: React.Dispatch<React.SetStateAction<number[]>>;
  onManualSimulationChanged?: (next: number[]) => void;
  manualNextDrawDate?: string;
  manualSaveDisabledReason?: string;
  isSavingManualAsNextDraw?: boolean;
  onSaveManualAsNextDraw?: (numbers: number[]) => void;

  activeOGABand?: { lower: number; upper: number } | null;

  ogaScoresRef?: number[];

  // Optional simulation visual state
  activeSimCandidateIdx?: number;
  simSourceKind?: "none" | "candidate" | "user" | "dga-strip";

  // Batch frequency debug
  batchSize: number;
  setBatchSize: (n: number) => void;
  onRunBatch: () => void;
  batchFreq: { n: number; count: number }[];
  isBatching?: boolean;
  batchSummary?: string;
  batchSessionRuns: number;
  setBatchSessionRuns: (n: number) => void;
  onRunBatchSession: () => void;
  isBatchSessionRunning?: boolean;
  batchSessionProgress?: number;
  batchSessionTopSeries?: { run: number; tops: { n: number; count: number }[] }[];
  batchSessionAggregate?: { n: number; count: number }[];
  onSimulateNumbers?: (nums: number[]) => void;
  monthlyAvgBuckets?: { times: number; avg: number }[];
  monthlyBuckets?: MonthlyBucketSets;
  monthlyIdealDrawState?: MonthlyIdealDrawState | null;
  idmTargetComposition?: number[] | null;
  idmTargetSourceLabel?: string;
  idmTargetDetail?: string;
  stageIdealDrawState?: StageIdealDrawState | null;
  historyForOGA?: Draw[];
  /** Full unfiltered draw history — used for the Historical Prize Backtest so all draws
   *  are checked regardless of the active generation window. Falls back to historyForOGA. */
  fullHistory?: Draw[];
  ogaRefScores?: number[];
  ogaSpokeCount?: number;
  attemptMultiplier?: number;
  onAttemptMultiplierChange?: (n: number) => void;
  overgenFactor?: number;
  onOvergenFactorChange?: (n: number) => void;
  /** Readiness score weights (IDM/Conv/OGA) — user-configurable */
  rdyWeights?: { idm: number; conv: number; oga: number };
  /** Whether OGA is enabled in WFMQYH — controls Rdy OGA component */
  enableOGA?: boolean;
  /** Odd/Even ratio options from draw history — used to populate the filter dropdown */
  ratioOptions?: { ratio: string }[];
}

const MONTHLY_BUCKET_LABELS = ["0x", "1x", "2x", "3x", "4x", "5x", "6x", "7x", "8x+"] as const;

const writeTextToClipboard = async (text: string): Promise<void> => {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "true");
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  textarea.style.top = "0";
  document.body.appendChild(textarea);
  textarea.select();
  try {
    const copied = document.execCommand("copy");
    if (!copied) throw new Error("Copy command was not accepted.");
  } finally {
    document.body.removeChild(textarea);
  }
};

const toNineBucketDistribution = (values: readonly number[] | null | undefined): number[] | null => {
  if (!values?.length) return null;
  return Array.from({ length: 9 }, (_, index) => {
    const value = values[index] ?? 0;
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  });
};

export const GeneratedCandidatesPanel: React.FC<GeneratedCandidatesPanelProps> = ({
  terminalDigitBoost,
  onTrace,
  onGenerate,
  onStopGenerate,
  onResetGenerationSetup,
  candidates,
  quotaWarning,
  isGenerating = false,
  numCandidates,
  setNumCandidates,
  rwr45Enabled = false,
  generationPreflight,
  undrawnNumbersReminder,
  monthlyOriginPlanningControls,
  forcedRemovalNotice,
  onDismissForcedRemovalNotice,
  onReviewGenerationConflict,
  rwR45Composition,
  setRwr45Enabled,
  useSelectedTerminalShape = false,
  useSelectedTerminalRuns = false,
  onUseSelectedTerminalShapeChange,
  onUseSelectedTerminalRunsChange,
  selectedTerminalStatus,
  monthlyTransitionWatchProfile,
  monthlyTransitionInfluenceProfile,
  monthlyTransitionTargetDrawOrdinal,
  onReviewMonthlyTransitionEvidence,
  neighbourAtlasEvidence = null,
  generationSessionActive = false,
  generationSessionCount = 0,
  onStartGenerationSession,
  onEndGenerationSession,
  onClearGenerationSession,
  onExportGenerationSession,
  predictionCaptureSession = null,
  predictionCaptureStorageState = "ready",
  predictionCaptureStorageMessage,
  lineNumberSources,
  onStartPredictionCapture,
  onEndPredictionCapture,
  onClearPredictionCapture,
  onReplacePredictionCapture,
  onSavePredictionCapture,
  onPredictionCaptureOutputAction,
  userSelectedNumbers,
  setUserSelectedNumbers,
  onSelectCandidate,
  onSimulateCandidate,
  onKeepCandidate,
  selectedCandidateIdx,
  mostRecentDraw,
  manualSimSelected,
  setManualSimSelected,
  onManualSimulationChanged,
  manualNextDrawDate,
  manualSaveDisabledReason,
  isSavingManualAsNextDraw = false,
  onSaveManualAsNextDraw,
  activeOGABand,
  ogaScoresRef,
  forcedNumbers = [],
  excludedNumbers = [],
  forcedInclusionSources,
  onReviewForcedInclusions,
  numberConstraintSummary,
  exportSettings,
  activeSimCandidateIdx,
  simSourceKind,
  batchSize,
  setBatchSize,
  onRunBatch,
  batchFreq,
  isBatching = false,
  batchSummary,
  batchSessionRuns,
  setBatchSessionRuns,
  onRunBatchSession,
  isBatchSessionRunning = false,
  batchSessionProgress = 0,
  batchSessionTopSeries = [],
  batchSessionAggregate = [],
  onSimulateNumbers,
  monthlyAvgBuckets = [],
  monthlyBuckets,
  monthlyIdealDrawState = null,
  idmTargetComposition = null,
  idmTargetSourceLabel,
  idmTargetDetail,
  stageIdealDrawState = null,
  historyForOGA,
  fullHistory,
  ogaRefScores,
  ogaSpokeCount,
  attemptMultiplier = 400,
  onAttemptMultiplierChange,
  overgenFactor = 50,
  onOvergenFactorChange,
  rdyWeights = { idm: 0, conv: 0, oga: 0 },
  enableOGA = true,
  ratioOptions = [],
}) => {
    const [exSource, setExSource] = useState<"user" | "manual" | "custom">("user");
    const [exCustomInput, setExCustomInput] = useState<string>("1,2,3,4,5,6,7,8");
    const [exCap, setExCap] = useState<number>(1000);
    const [exPageSize, setExPageSize] = useState<number>(50);
    const [exPage, setExPage] = useState<number>(0);
    const [exCombos, setExCombos] = useState<CandidateSet[]>([]);
    const [exTotal, setExTotal] = useState<number>(0);
    const [exCapped, setExCapped] = useState<boolean>(false);
    const [exEndingPriority, setExEndingPriority] = useState(false);
     const [pressedButton, setPressedButton] = useState<string | null>(null);
     const [copyPasteStatus, setCopyPasteStatus] = useState<string>("");
     const [lastKeptCandidateIdx, setLastKeptCandidateIdx] = useState<number | null>(null);
     const copyPasteStatusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const userExcludedNumbers = useMemo(
      () => normalizeUserExclusionLocks(excludedNumbers),
      [excludedNumbers],
    );
    const userExcludedSet = useMemo(() => new Set(userExcludedNumbers), [userExcludedNumbers]);
    const selectedAtlasCandidate = selectedCandidateIdx >= 0 ? candidates[selectedCandidateIdx] : null;
    const selectedAtlasMatch = useMemo(
      () => matchNumbersToPreviousNeighbourAtlas(
        selectedAtlasCandidate ? [...selectedAtlasCandidate.main, ...selectedAtlasCandidate.supp] : [],
        neighbourAtlasEvidence,
      ),
      [neighbourAtlasEvidence, selectedAtlasCandidate],
    );

    // --- Running clock for generation time ---
    const [elapsedMs, setElapsedMs] = useState<number>(0);
    const genStartRef = useRef<number>(0);
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

    useEffect(() => {
      if (isGenerating) {
        genStartRef.current = performance.now();
        setElapsedMs(0);
        timerRef.current = setInterval(() => {
          setElapsedMs(performance.now() - genStartRef.current);
        }, 100);
      } else {
        if (timerRef.current) {
          clearInterval(timerRef.current);
          timerRef.current = null;
        }
        // Keep the final elapsed time visible (don't reset to 0)
        if (genStartRef.current > 0) {
          setElapsedMs(performance.now() - genStartRef.current);
        }
      }
      return () => {
        if (timerRef.current) {
          clearInterval(timerRef.current);
          timerRef.current = null;
        }
      };
    }, [isGenerating]);

    useEffect(() => {
      return () => {
        if (copyPasteStatusTimerRef.current) {
          clearTimeout(copyPasteStatusTimerRef.current);
        }
      };
    }, []);

    const formatElapsed = useCallback((ms: number): string => {
      if (ms < 1000) return `${Math.round(ms)}ms`;
      return `${(ms / 1000).toFixed(1)}s`;
    }, []);

    // --- Column sorting ---
    type SortKey = "nrr" | "ns" | "win" | "rdy" | "idm" | "stageIdm" | "conv" | "comp" | "ogaRaw" | "ogaPct" | "selHits" | "recentHits" | "previousNeighbourHits" | "previousNeighbourDuplicateHits" | "previousNeighbourDirectionalHits" | "oddEven" | "terminalShape" | "terminalRuns" | "prize" | "b0x" | "b1x" | "b2x" | "b3x" | "b4x" | "b5x" | "b6x" | "b7x" | "b8x" | "recommended" | null;
    const [sortKey, setSortKey] = useState<SortKey>(null);
    const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
    const toggleSort = (key: SortKey) => {
      if (sortKey === key) {
        setSortDir((d) => (d === "asc" ? "desc" : "asc"));
      } else {
        setSortKey(key);
        setSortDir(key === "nrr" || key === "ns" || key === "win" || key === "rdy" || key === "idm" || key === "stageIdm" || key === "conv" || key === "comp" || key === "ogaPct" || key === "selHits" || key === "recentHits" || key === "previousNeighbourHits" || key === "previousNeighbourDuplicateHits" || key === "previousNeighbourDirectionalHits" || key === "prize" || key?.startsWith("b") ? "desc" : "asc");
      }
    };
    const sortIndicator = (key: SortKey): string => (sortKey === key ? (sortDir === "asc" ? " ▲" : " ▼") : "");
    const sortableStyle: React.CSSProperties = { cursor: "pointer", userSelect: "none" };
    const sortAria = (key: SortKey): "ascending" | "descending" | "none" => (
      sortKey === key ? (sortDir === "asc" ? "ascending" : "descending") : "none"
    );
    const renderMetricHeader = (key: Exclude<SortKey, null>, label: string, help: React.ReactNode, accessibleLabel = label, wrap = false) => (
      <th key={key} scope="col" aria-sort={sortAria(key)} style={candidateTh}>
        <span className="windfall-sortable-header">
          <button
            type="button"
            className="windfall-sortable-header__button"
            aria-label={`Sort by ${accessibleLabel}`}
            style={{ minHeight: 32, ...(wrap ? { whiteSpace: "normal", maxWidth: 60, lineHeight: 1.2 } : {}) }}
            onClick={() => toggleSort(key)}
          >
            {label}{sortIndicator(key)}
          </button>
          <InfoHelp label={`${accessibleLabel} metric explanation`}>
            {help}
          </InfoHelp>
        </span>
      </th>
    );

    const recentSet = useMemo(
      () => new Set([...(mostRecentDraw?.main || []), ...(mostRecentDraw?.supp || [])]),
      [mostRecentDraw],
    );

    // --- Multi-column range filter ---
    interface RangeFilter {
      /** exact dropdown match */
      oddEven: string;
      /** exact integer match */
      selHits: string;
      recentHits: string;
      b0x: string;
      b1x: string;
      b2x: string;
      b3x: string;
      b4x: string;
      b5x: string;
      b6x: string;
      b7x: string;
      b8x: string;
      /** comma/space-separated exact inclusion search */
      mainNumbers: string;
      suppNumbers: string;
      singleDigitNumbers: string;
      twoDigitNumbers: string;
      numberSearchMode: "all" | "any";
      /** range (min/max) fields */
      compMin: string; compMax: string;
      ogaRawMin: string; ogaRawMax: string;
      ogaPctMin: string; ogaPctMax: string;
      convMin: string; convMax: string;
      idmMin: string; idmMax: string;
      rdyMin: string; rdyMax: string;
      winMin: string; winMax: string;
      nrrMin: string; nrrMax: string;
      nsMin: string; nsMax: string;
    }
    const emptyFilter: RangeFilter = {
      oddEven: "", selHits: "", recentHits: "",
      b0x: "", b1x: "", b2x: "", b3x: "", b4x: "", b5x: "", b6x: "", b7x: "", b8x: "",
      mainNumbers: "", suppNumbers: "", singleDigitNumbers: "", twoDigitNumbers: "", numberSearchMode: "all",
      compMin: "", compMax: "",
      ogaRawMin: "", ogaRawMax: "",
      ogaPctMin: "", ogaPctMax: "",
      convMin: "", convMax: "",
      idmMin: "", idmMax: "",
      rdyMin: "", rdyMax: "",
      winMin: "", winMax: "",
      nrrMin: "", nrrMax: "",
      nsMin: "", nsMax: "",
    };
    const [rangeFilter, setRangeFilter] = useState<RangeFilter>(emptyFilter);
    /** Committed filter — only updated when user clicks Search */
    const [committedFilter, setCommittedFilter] = useState<RangeFilter>(emptyFilter);
    const [filterEnabled, setFilterEnabled] = useState(false);
    /** Sort by match: "off" = hide non-matches, "desc" = matches first, "asc" = matches last */
    const [filterPinned, setFilterPinned] = useState<"off" | "desc" | "asc">("off");

    // --- Historical Prize Backtest ---
    const [showHistoricalBacktest, setShowHistoricalBacktest] = useState(false);
    const [backtestWindow, setBacktestWindow] = useState<number | "all">(20);
    /** Which backtest row (by display index) is expanded to show qualifying candidates */
    const [expandedBacktestRow, setExpandedBacktestRow] = useState<number | null>(null);
    const toggleFilterPinned = () => {
      setFilterPinned((prev) => {
        if (prev === "off") return "desc";
        if (prev === "desc") return "asc";
        return "off";
      });
    };
    const updateFilter = (field: keyof RangeFilter, value: string) => {
      setRangeFilter((prev) => ({ ...prev, [field]: value }));
    };
    const applyFilter = () => {
      if (draftNumberSearchErrors.length > 0) return;
      setCommittedFilter(rangeFilter);
    };
    const [filterSaveFlash, setFilterSaveFlash] = useState<"saved" | "loaded" | null>(null);
    const saveFilter = () => {
      try {
        localStorage.setItem("wf_filter_saved", JSON.stringify(rangeFilter));
        setFilterSaveFlash("saved");
        setTimeout(() => setFilterSaveFlash(null), 1500);
      } catch { /* ignore */ }
    };
    const loadFilter = () => {
      try {
        const raw = localStorage.getItem("wf_filter_saved");
        if (raw) {
          const saved = JSON.parse(raw);
          const merged = { ...emptyFilter, ...saved } as RangeFilter;
          setRangeFilter(merged);
          setCommittedFilter(merged);
          setFilterSaveFlash("loaded");
          setTimeout(() => setFilterSaveFlash(null), 1500);
        }
      } catch { /* ignore */ }
    };
    const hasSavedFilter = !!(() => { try { return localStorage.getItem("wf_filter_saved"); } catch { return null; } })();
    const clearFilter = () => { setRangeFilter(emptyFilter); setCommittedFilter(emptyFilter); setFilterPinned("off"); };

    interface ParsedNumberSearch {
      numbers: number[];
      invalidTokens: string[];
    }

    const parseNumberSearchValue = useCallback((raw: string, min: number, max: number): ParsedNumberSearch => {
      const tokens = raw
        .split(/[\s,]+/)
        .map((token) => token.trim())
        .filter(Boolean);
      const numbers: number[] = [];
      const invalidTokens: string[] = [];
      const seen = new Set<number>();
      tokens.forEach((token) => {
        const parsed = Number(token);
        if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
          invalidTokens.push(token);
          return;
        }
        if (!seen.has(parsed)) {
          seen.add(parsed);
          numbers.push(parsed);
        }
      });
      return { numbers, invalidTokens };
    }, []);

    const draftMainNumberSearch = useMemo(
      (): ParsedNumberSearch => parseNumberSearchValue(rangeFilter.mainNumbers, 1, 45),
      [parseNumberSearchValue, rangeFilter.mainNumbers],
    );
    const draftSuppNumberSearch = useMemo(
      (): ParsedNumberSearch => parseNumberSearchValue(rangeFilter.suppNumbers, 1, 45),
      [parseNumberSearchValue, rangeFilter.suppNumbers],
    );
    const draftSingleDigitNumberSearch = useMemo(
      (): ParsedNumberSearch => parseNumberSearchValue(rangeFilter.singleDigitNumbers, 1, 9),
      [parseNumberSearchValue, rangeFilter.singleDigitNumbers],
    );
    const draftTwoDigitNumberSearch = useMemo(
      (): ParsedNumberSearch => parseNumberSearchValue(rangeFilter.twoDigitNumbers, 10, 45),
      [parseNumberSearchValue, rangeFilter.twoDigitNumbers],
    );
    const committedMainNumberSearch = useMemo(
      (): ParsedNumberSearch => parseNumberSearchValue(committedFilter.mainNumbers, 1, 45),
      [parseNumberSearchValue, committedFilter.mainNumbers],
    );
    const committedSuppNumberSearch = useMemo(
      (): ParsedNumberSearch => parseNumberSearchValue(committedFilter.suppNumbers, 1, 45),
      [parseNumberSearchValue, committedFilter.suppNumbers],
    );
    const committedSingleDigitNumberSearch = useMemo(
      (): ParsedNumberSearch => parseNumberSearchValue(committedFilter.singleDigitNumbers, 1, 9),
      [parseNumberSearchValue, committedFilter.singleDigitNumbers],
    );
    const committedTwoDigitNumberSearch = useMemo(
      (): ParsedNumberSearch => parseNumberSearchValue(committedFilter.twoDigitNumbers, 10, 45),
      [parseNumberSearchValue, committedFilter.twoDigitNumbers],
    );
    const draftNumberSearchMode = rangeFilter.numberSearchMode === "any" ? "any" : "all";
    const committedNumberSearchMode = committedFilter.numberSearchMode === "any" ? "any" : "all";
    const committedMainSearchSet = useMemo(() => new Set(committedMainNumberSearch.numbers), [committedMainNumberSearch]);
    const committedSuppSearchSet = useMemo(() => new Set(committedSuppNumberSearch.numbers), [committedSuppNumberSearch]);
    const committedSingleDigitSearchSet = useMemo(() => new Set(committedSingleDigitNumberSearch.numbers), [committedSingleDigitNumberSearch]);
    const committedTwoDigitSearchSet = useMemo(() => new Set(committedTwoDigitNumberSearch.numbers), [committedTwoDigitNumberSearch]);
    const hasCommittedNumberSearch = committedMainNumberSearch.numbers.length > 0
      || committedSuppNumberSearch.numbers.length > 0
      || committedSingleDigitNumberSearch.numbers.length > 0
      || committedTwoDigitNumberSearch.numbers.length > 0;
    const isFilteringActive = filterEnabled || hasCommittedNumberSearch;
    const draftNumberSearchErrors = [
      ...draftMainNumberSearch.invalidTokens.map((token) => `Main: ${token}`),
      ...draftSuppNumberSearch.invalidTokens.map((token) => `Supp: ${token}`),
      ...draftSingleDigitNumberSearch.invalidTokens.map((token) => `Single digit: ${token}`),
      ...draftTwoDigitNumberSearch.invalidTokens.map((token) => `Two digit: ${token}`),
    ];
    const applyNumberSearch = (): void => {
      if (draftNumberSearchErrors.length > 0) return;
      setCommittedFilter((prev) => ({
        ...prev,
        mainNumbers: rangeFilter.mainNumbers,
        suppNumbers: rangeFilter.suppNumbers,
        singleDigitNumbers: rangeFilter.singleDigitNumbers,
        twoDigitNumbers: rangeFilter.twoDigitNumbers,
        numberSearchMode: draftNumberSearchMode,
      }));
    };
    const clearNumberSearch = (): void => {
      setRangeFilter((prev) => ({
        ...prev,
        mainNumbers: "",
        suppNumbers: "",
        singleDigitNumbers: "",
        twoDigitNumbers: "",
        numberSearchMode: "all",
      }));
      setCommittedFilter((prev) => ({
        ...prev,
        mainNumbers: "",
        suppNumbers: "",
        singleDigitNumbers: "",
        twoDigitNumbers: "",
        numberSearchMode: "all",
      }));
      if (!filterEnabled) setFilterPinned("off");
    };

    const normalizedUserSelectedNumbers = useMemo(
      () => removeUserExcludedNumbers(normalizeUserSelectedNumbers(userSelectedNumbers), userExcludedNumbers),
      [userExcludedNumbers, userSelectedNumbers],
    );
    const selectedTerminalComposition = useMemo(() => ({
      shape: terminalRepetitionShapeForSelection(normalizedUserSelectedNumbers),
      runs: maximalTerminalDigitRuns(normalizedUserSelectedNumbers).map((run) => run.key),
    }), [normalizedUserSelectedNumbers]);
    const [manualPrizeCheckFollowsUserSelected, setManualPrizeCheckFollowsUserSelected] = useState(false);
    const syncedManualPrizeCheckNumbers = useMemo(
      () => normalizeManualPrizeCheckNumbers(userSelectedNumbers),
      [userSelectedNumbers],
    );
    useEffect(() => {
      if (!manualPrizeCheckFollowsUserSelected) return;
      setManualSimSelected(syncedManualPrizeCheckNumbers);
      onManualSimulationChanged?.(syncedManualPrizeCheckNumbers);
    }, [
      manualPrizeCheckFollowsUserSelected,
      onManualSimulationChanged,
      setManualSimSelected,
      syncedManualPrizeCheckNumbers,
    ]);
    const selSet = useMemo(() => new Set(normalizedUserSelectedNumbers), [normalizedUserSelectedNumbers]);
    const forcedSet = useMemo(() => new Set(forcedNumbers), [forcedNumbers]);
    const hitSet = useMemo(() => new Set<number>([...selSet, ...forcedSet]), [selSet, forcedSet]);
    const userSelectedNumberOptions = useMemo(
      () => Array.from(
        { length: MAX_USER_SELECTED_NUMBER - MIN_USER_SELECTED_NUMBER + 1 },
        (_, index) => MIN_USER_SELECTED_NUMBER + index,
      ),
      [],
    );
    const toggleUserSelection = useCallback((number: number): void => {
      if (userExcludedSet.has(number)) return;
      setUserSelectedNumbers(toggleUserSelectedNumber(normalizedUserSelectedNumbers, number));
    }, [normalizedUserSelectedNumbers, setUserSelectedNumbers, userExcludedSet]);
    const clearUserSelection = useCallback((): void => {
      setUserSelectedNumbers([]);
    }, [setUserSelectedNumbers]);
    const clearManualPrizeCheck = useCallback((): void => {
      setManualPrizeCheckFollowsUserSelected(false);
      setManualSimSelected([]);
      onManualSimulationChanged?.([]);
    }, [onManualSimulationChanged, setManualSimSelected]);

  const manualMainSet = useMemo(() => new Set(manualSimSelected.slice(0, 6)), [manualSimSelected]);
  const manualSuppSet = useMemo(() => new Set(manualSimSelected.slice(6, 8)), [manualSimSelected]);

  type MonthlyBucketCounts = {
    undrawn: number;
    times1: number;
    times2: number;
    times3: number;
    times4: number;
    times5: number;
    times6: number;
    times7: number;
    times8: number;
  };

  const effectiveMonthlyBuckets = monthlyIdealDrawState?.bucketSets ?? monthlyBuckets;

  const getMonthlyBucketCounts = (numbers: number[]): MonthlyBucketCounts | null => {
    if (!effectiveMonthlyBuckets) return null;
    const counts: MonthlyBucketCounts = {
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
    numbers.forEach((n) => {
      if (effectiveMonthlyBuckets.undrawn.has(n)) counts.undrawn += 1;
      else if (effectiveMonthlyBuckets.times1.has(n)) counts.times1 += 1;
      else if (effectiveMonthlyBuckets.times2.has(n)) counts.times2 += 1;
      else if (effectiveMonthlyBuckets.times3.has(n)) counts.times3 += 1;
      else if (effectiveMonthlyBuckets.times4.has(n)) counts.times4 += 1;
      else if (effectiveMonthlyBuckets.times5.has(n)) counts.times5 += 1;
      else if (effectiveMonthlyBuckets.times6.has(n)) counts.times6 += 1;
      else if (effectiveMonthlyBuckets.times7.has(n)) counts.times7 += 1;
      else if (effectiveMonthlyBuckets.times8.has(n)) counts.times8 += 1;
    });
    return counts;
  };

  // --- Convergence score ---
  // For each number 1–45, determine its current bucket index (0–8) from the
  // effective Monthly Draws Summary state, then compare candidate impact against
  // the robust Monthly Draws Summary target distribution.
  // For each candidate, simulate drawing its 8 numbers (each moves up one bucket)
  // and compute how much the distribution moves closer to the target.
  // Score = pre-draw SSD − post-draw SSD.  Higher is better (more convergent).

  /** Map a number to its current bucket index (0 = undrawn, 1 = times1, ..., 8 = times8+) */
  const numberToBucket = useMemo((): Map<number, number> | null => {
    if (!effectiveMonthlyBuckets) return null;
    const m = new Map<number, number>();
    const bucketSets = [
      effectiveMonthlyBuckets.undrawn,
      effectiveMonthlyBuckets.times1,
      effectiveMonthlyBuckets.times2,
      effectiveMonthlyBuckets.times3,
      effectiveMonthlyBuckets.times4,
      effectiveMonthlyBuckets.times5,
      effectiveMonthlyBuckets.times6,
      effectiveMonthlyBuckets.times7,
      effectiveMonthlyBuckets.times8,
    ];
    bucketSets.forEach((s, idx) => {
      s.forEach((n) => m.set(n, idx));
    });
    return m;
  }, [effectiveMonthlyBuckets]);

  /** Current distribution: how many numbers sit in each bucket (index 0–8) */
  const currentDist = useMemo((): number[] | null => {
    if (!numberToBucket) return null;
    const dist = Array(9).fill(0);
    numberToBucket.forEach((bucket) => { dist[bucket] += 1; });
    return dist;
  }, [numberToBucket]);

  /** Target distribution from Monthly Draws Summary.
   *  The shared state is authoritative because it uses the summary panel's
   *  robust/reconciled target. The rounded-average path is kept only as a
   *  legacy fallback for isolated renders and older tests. */
  const targetDist = useMemo((): number[] | null => {
    const sharedTarget = toNineBucketDistribution(monthlyIdealDrawState?.targetDistribution);
    if (sharedTarget) return sharedTarget;
    if (!monthlyAvgBuckets.length) return null;
    // Accumulate raw (un-rounded) averages per bucket to avoid overwrite loss
    const rawDist = Array(9).fill(0);
    monthlyAvgBuckets.forEach((b) => {
      const idx = Math.min(b.times, 8);
      if (idx > 0) rawDist[idx] += b.avg; // skip idx=0; undrawn derived below
    });
    const dist = rawDist.map((v, i) => (i > 0 ? Math.round(v) : 0));
    // 0x = numbers never drawn in a typical completed month
    const drawnTotal = dist.slice(1).reduce((a, v) => a + v, 0);
    dist[0] = Math.max(0, 45 - drawnTotal);
    return dist;
  }, [monthlyAvgBuckets, monthlyIdealDrawState]);

  /** SSD helper */
  const ssd = (a: number[], b: number[]): number => {
    let sum = 0;
    for (let i = 0; i < a.length; i++) {
      const d = a[i] - b[i];
      sum += d * d;
    }
    return sum;
  };

  /** Pre-draw SSD (same for every candidate, computed once) */
  const preSSD = useMemo((): number | null => {
    if (!currentDist || !targetDist) return null;
    return ssd(currentDist, targetDist);
  }, [currentDist, targetDist]);

  /**
   * Compute convergence score for a candidate's numbers.
   *
   * Returns preSSD − postSSD: positive means the draw moves the monthly
   * frequency distribution closer to the Monthly Draws Summary target, negative means
   * it moves further away.
   *
   * IMPORTANT: Empirical analysis of 30,000 candidates shows Conv direction
   * (positive vs negative) has NO correlation with prize outcomes. Winners
   * and non-winners have nearly identical Conv distributions (mean +6.4%
   * difference — within noise). A Div2 winner was observed at Conv = −8.0.
   * Conv is useful as an informational metric (shows distribution impact)
   * but should NOT be weighted heavily in predictive scoring.
   */
  const getConvergenceScore = (numbers: number[]): number | null => {
    if (!numberToBucket || !currentDist || !targetDist || preSSD === null) return null;
    // Clone current distribution and simulate the draw
    const postDist = [...currentDist];
    numbers.forEach((n) => {
      const bucket = numberToBucket.get(n);
      if (bucket === undefined) return;
      postDist[bucket] -= 1; // remove from current bucket
      const newBucket = Math.min(bucket + 1, 8); // move up (8 stays at 8)
      postDist[newBucket] += 1;
    });
    const postSSD = ssd(postDist, targetDist);
    return preSSD - postSSD; // positive = closer to the target = more convergent
  };

  /** Compute all convergence scores for candidates to find the best */
  const convergenceScores = useMemo((): (number | null)[] => {
    return candidates.map((c) => {
      const nums = [...c.main, ...c.supp];
      return getConvergenceScore(nums);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidates, numberToBucket, currentDist, targetDist, preSSD]);

  /** Best convergence score (for highlighting) */
  const bestConvergence = useMemo((): number | null => {
    const valid = convergenceScores.filter((s): s is number => s !== null);
    if (!valid.length) return null;
    return Math.max(...valid);
  }, [convergenceScores]);

  // --- Ideal Draw composition used by IDM/Rdy. A Bucket Mix Apply row can override the robust target. ---
  const robustIdealDrawComp = useMemo((): number[] | null => {
    const sharedIdeal = toNineBucketDistribution(monthlyIdealDrawState?.idealDrawBucketCounts);
    if (sharedIdeal) return sharedIdeal;
    if (!currentDist || !targetDist) return null;
    return computeIdealMonthlyDraw({
      currentDistribution: currentDist,
      targetDistribution: targetDist,
      drawSize: 8,
    }).bucketCounts.map(({ count }) => count);
  }, [currentDist, monthlyIdealDrawState, targetDist]);
  const appliedIdmTargetComp = useMemo(
    (): number[] | null => toNineBucketDistribution(idmTargetComposition),
    [idmTargetComposition],
  );
  const idealDrawComp = appliedIdmTargetComp ?? robustIdealDrawComp;
  const idmTargetSource = appliedIdmTargetComp
    ? (idmTargetSourceLabel || "Bucket Mix Combinatorics Apply")
    : "Robust Baseline / Ideal Draw";
  const idmTargetDescription = appliedIdmTargetComp
    ? (idmTargetDetail || "applied bucket mix")
    : (monthlyIdealDrawState?.effectiveMonthLabel ? monthlyIdealDrawState.effectiveMonthLabel : "Monthly Draws Summary robust target");

  /** Ideal Draw Match (IDM): similarity between candidate bucket composition and ideal draw.
   *  1.0 = perfect match, 0.0 = completely different. */
  const getIdealDrawMatch = useCallback((numbers: number[]): number | null => {
    if (!idealDrawComp || !numberToBucket) return null;
    const candidateComp = new Array(9).fill(0);
    numbers.forEach((n) => {
      const bucket = numberToBucket.get(n);
      if (bucket !== undefined) candidateComp[bucket] += 1;
    });
    let totalDiff = 0;
    for (let i = 0; i < 9; i++) totalDiff += Math.abs(candidateComp[i] - idealDrawComp[i]);
    return Math.max(0, 1 - totalDiff / 16);
  }, [idealDrawComp, numberToBucket]);

  /** Stage IDM uses the current-month stage snapshot from Monthly Draws Summary:
   *  it compares candidate bucket composition against the ideal draw for the next
   *  draw stage in comparable same-size months. Descriptive only. */
  const stageNumberToBucket = useMemo((): Map<number, number> | null => {
    if (!stageIdealDrawState?.bucketSets) return null;
    const m = new Map<number, number>();
    const bucketSets = [
      stageIdealDrawState.bucketSets.undrawn,
      stageIdealDrawState.bucketSets.times1,
      stageIdealDrawState.bucketSets.times2,
      stageIdealDrawState.bucketSets.times3,
      stageIdealDrawState.bucketSets.times4,
      stageIdealDrawState.bucketSets.times5,
      stageIdealDrawState.bucketSets.times6,
      stageIdealDrawState.bucketSets.times7,
      stageIdealDrawState.bucketSets.times8,
    ];
    bucketSets.forEach((set, idx) => {
      set.forEach((n) => m.set(n, idx));
    });
    return m;
  }, [stageIdealDrawState]);

  const stageIdealDrawComp = useMemo(
    (): number[] | null => toNineBucketDistribution(stageIdealDrawState?.idealDrawBucketCounts),
    [stageIdealDrawState],
  );

  const getStageIdealDrawMatch = useCallback((numbers: number[]): number | null => {
    if (!stageIdealDrawComp || !stageNumberToBucket) return null;
    const candidateComp = new Array(9).fill(0);
    numbers.forEach((n) => {
      const bucket = stageNumberToBucket.get(n);
      if (bucket !== undefined) candidateComp[bucket] += 1;
    });
    let totalDiff = 0;
    for (let i = 0; i < 9; i++) totalDiff += Math.abs(candidateComp[i] - stageIdealDrawComp[i]);
    return Math.max(0, 1 - totalDiff / 16);
  }, [stageIdealDrawComp, stageNumberToBucket]);

  /** Readiness (Rdy) score: weighted composite of IDM, Conv, and OGA.
   *  All-zero weights are neutral by design; they do not fall back to legacy defaults. */
  const readinessScores = useMemo((): (number | null)[] => {
    // Magnitude-based Conv normalisation: |Conv| / maxAbs — direction does not
    // predict winners (empirically verified), so positive and negative Conv
    // contribute equally based on their magnitude (impact on distribution).
    const validConv = convergenceScores.filter((s): s is number => s !== null);
    const maxAbsConv = validConv.length ? Math.max(...validConv.map(Math.abs)) : 1;
    const safeMaxAbsConv = maxAbsConv || 1;
    // When OGA is off, redistribute its weight to IDM and Conv
    const effectiveOga = enableOGA ? rdyWeights.oga : 0;
    const wSum = rdyWeights.idm + rdyWeights.conv + effectiveOga || 1;
    const wIdm = rdyWeights.idm / wSum;
    const wConv = rdyWeights.conv / wSum;
    const wOga = effectiveOga / wSum;
    return candidates.map((c, idx) => {
      const nums = [...c.main, ...c.supp];
      const idm = getIdealDrawMatch(nums);
      const conv = convergenceScores[idx];
      const ogaPct = c.ogaPercentile;
      if (idm === null) return null;
      const convNorm = conv !== null ? Math.abs(conv) / safeMaxAbsConv : 0;
      const ogaNorm = enableOGA && ogaPct !== undefined ? ogaPercentileToSimilarity(ogaPct) : 0;
      return wIdm * idm + wConv * convNorm + wOga * ogaNorm;
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidates, convergenceScores, idealDrawComp, numberToBucket, rdyWeights, enableOGA]);

  const bestReadiness = useMemo((): number | null => {
    const valid = readinessScores.filter((s): s is number => s !== null);
    if (!valid.length) return null;
    return Math.max(...valid);
  }, [readinessScores]);

  /** Per-candidate IDM scores for the IDM column */
  const idmScores = useMemo((): (number | null)[] => {
    return candidates.map((c) => {
      const nums = [...c.main, ...c.supp];
      return getIdealDrawMatch(nums);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidates, idealDrawComp, numberToBucket]);

  const bestIdm = useMemo((): number | null => {
    const valid = idmScores.filter((s): s is number => s !== null);
    if (!valid.length) return null;
    return Math.max(...valid);
  }, [idmScores]);

  /** Per-candidate Stage IDM scores for next-stage bucket alignment. */
  const stageIdmScores = useMemo((): (number | null)[] => {
    return candidates.map((c) => getStageIdealDrawMatch([...c.main, ...c.supp]));
  }, [candidates, getStageIdealDrawMatch]);

  const bestStageIdm = useMemo((): number | null => {
    const valid = stageIdmScores.filter((s): s is number => s !== null);
    if (!valid.length) return null;
    return Math.max(...valid);
  }, [stageIdmScores]);

  /**
   * WinScore (recalibrated) — candidate-pool diagnostic designed to rank
   * generated rows without requiring Manual Prize Check.
   *
   * Internal candidate-sample recalibration from 71K generated candidates:
   *   - 2x bucket count (numbers drawn exactly 2× this month) was the strongest
   *     observed association in that sample.
   *   - |Conv| magnitude used as within-tier tiebreaker
   *
   * Algorithm: Gate tier on 2x count (major) + |Conv| rank (minor)
   *   Tier A:  2x ≥ 3  → highest observed-association cluster
   *   Tier B:  2x = 2  → elevated observed-association cluster
   *   Tier C:  2x = 1  → moderate observed-association cluster
   *   Tier D:  2x = 0  → baseline
   *
   * This is not a calibrated next-draw probability. Sort Win DESCENDING to rank
   * candidates by this diagnostic.
   * Use the Recommended button for the full multi-signal recommended sort.
   */
  const winScores = useMemo((): (number | null)[] => {
    // Pre-compute |Conv| range for within-tier normalisation
    const convMags = candidates.map((_, idx) => Math.abs(convergenceScores[idx] ?? 0));
    const maxConvMag = Math.max(...convMags, 1);

    return candidates.map((c, idx) => {
      const nums = [...c.main, ...c.supp];
      const bc = getMonthlyBucketCounts(nums);
      if (bc === null) return null;

      const t2 = bc.times2; // primary observed-association signal

      // Gate tier (each tier separated by 100 points)
      let tierBonus: number;
      if (t2 >= 3) {
        tierBonus = 400; // Tier A
      } else if (t2 === 2) {
        tierBonus = 300; // Tier B
      } else if (t2 === 1) {
        tierBonus = 200; // Tier C
      } else {
        tierBonus = 100; // Tier D (still differentiable within tier via |Conv|)
      }

      // Within-tier secondary: |Conv| magnitude normalised to 0–99
      const convMagNorm = (convMags[idx] / maxConvMag) * 99;

      return tierBonus + convMagNorm;
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidates, convergenceScores]);

  const bestWinScore = useMemo((): number | null => {
    const valid = winScores.filter((s): s is number => s !== null);
    if (!valid.length) return null;
    return Math.max(...valid);
  }, [winScores]);

  /** Get the tier label for a WinScore value (recalibrated: based on 2x bucket count) */
  const getWinTier = (score: number | null): string => {
    if (score === null) return "—";
    if (score >= 400) return "A"; // 2x ≥ 3
    if (score >= 300) return "B"; // 2x = 2
    if (score >= 200) return "C"; // 2x = 1
    if (score >= 100) return "D"; // 2x = 0
    return "—";
  };

  /**
   * Nrr (Number Rarity Rank) — Scores candidates by how RARE their numbers
   * are within the generated candidate pool.
   *
   * Internal candidate-sample analysis found that prize-matching numbers were
   * overrepresented among rarer generated-pool numbers. Treat this as an
   * uncalibrated batch diagnostic, not as a guaranteed lift or next-draw
   * probability.
   *
   * Algorithm:
   *   1. Count appearances of each number 1–45 across all candidates
   *   2. MaxFreq = highest count among all 45 numbers
   *   3. Rarity(n) = MaxFreq - Freq(n)  (higher = rarer in pool)
   *   4. Nrr(candidate) = sum of Rarity for all 8 numbers, normalised to 0–100
   */
  const numberPoolFreq = useMemo((): Map<number, number> => {
    const freq = new Map<number, number>();
    for (const c of candidates) {
      for (const n of [...c.main, ...c.supp]) {
        freq.set(n, (freq.get(n) || 0) + 1);
      }
    }
    return freq;
  }, [candidates]);

  const nrrScores = useMemo((): (number | null)[] => {
    if (!candidates.length) return [];
    const maxFreq = Math.max(...Array.from(numberPoolFreq.values()), 1);
    // Compute max possible rarity sum for normalisation
    // (8 numbers, each with maxFreq - minFreq rarity)
    const allRarities = Array.from({ length: 45 }, (_, i) => maxFreq - (numberPoolFreq.get(i + 1) || 0));
    allRarities.sort((a, b) => b - a);
    const maxRaritySum = allRarities.slice(0, 8).reduce((s, v) => s + v, 0) || 1;

    return candidates.map((c) => {
      const nums = [...c.main, ...c.supp];
      const raritySum = nums.reduce((sum, n) => sum + (maxFreq - (numberPoolFreq.get(n) || 0)), 0);
      return (raritySum / maxRaritySum) * 100;
    });
  }, [candidates, numberPoolFreq]);

  const bestNrr = useMemo((): number | null => {
    const valid = nrrScores.filter((s): s is number => s !== null);
    if (!valid.length) return null;
    return Math.max(...valid);
  }, [nrrScores]);

  /**
   * NS (NumSum Score) — percentile rank of the candidate's number sum within
   * the historical draw distribution loaded from windfall_history_lottolyzer.csv.
   *
   * Formula (data-driven):
   *   historicalSums = sum of all 8 numbers (main + supp) for each past draw
   *   NS = (# historical draws with sum ≤ candidate sum) / (# draws) × 100
   *   → range 0–100, where 50 = median historical sum
   *
   * Fallback (no history available):
   *   NS = (sum / 360) × 100  using theoretical max 8 × 45
   *
   * Higher NS means the candidate's numbers are collectively higher-valued than
   * most historical draws — prize-winning candidates trend toward the upper
   * percentiles of this distribution.
   *
   * NS is wholly independent of Conv, IDM, Rdy and Nrr — it adds a pure
   * "number-value gravity" axis derived from the actual draw history.
   */
  const nsScores = useMemo((): number[] => {
    // Build sorted array of historical draw sums from the loaded CSV history
    const historicalSums: number[] = [];
    if (historyForOGA && historyForOGA.length > 0) {
      for (const draw of historyForOGA) {
        historicalSums.push([...draw.main, ...draw.supp].reduce((s, n) => s + n, 0));
      }
      historicalSums.sort((a, b) => a - b);
    }

    return candidates.map((c) => {
      const total = [...c.main, ...c.supp].reduce((s, n) => s + n, 0);
      if (historicalSums.length === 0) {
        // Fallback: normalise against theoretical max (8 × 45 = 360)
        return (total / 360) * 100;
      }
      // Percentile rank: fraction of historical draws whose sum ≤ candidate sum
      let lo = 0;
      let hi = historicalSums.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (historicalSums[mid] <= total) lo = mid + 1;
        else hi = mid;
      }
      return (lo / historicalSums.length) * 100;
    });
  }, [candidates, historyForOGA]);

  const bestNs = useMemo((): number | null => {
    if (!nsScores.length) return null;
    return Math.max(...nsScores);
  }, [nsScores]);

  /** Sorted candidates — preserves original index for callbacks */
  const terminalCompositions = useMemo(() => candidates.map(candidateTerminalComposition), [candidates]);

  const sortedCandidates = useMemo((): GeneratedCandidateViewRow[] => {
    const indexed = candidates.map((c, i) => ({ c, origIdx: i }));
    if (!sortKey) return indexed;
    const dir = sortDir === "asc" ? 1 : -1;
    return indexed.sort((a, b) => {
      let va: number;
      let vb: number;
      const numsA: number[] = [...a.c.main, ...a.c.supp];
      const numsB: number[] = [...b.c.main, ...b.c.supp];
      switch (sortKey) {
        case "terminalShape":
        case "terminalRuns": {
          const compositionA = terminalCompositions[a.origIdx];
          const compositionB = terminalCompositions[b.origIdx];
          if (!compositionA.shape || !compositionB.shape) {
            return Number(!compositionA.shape) - Number(!compositionB.shape) || a.origIdx - b.origIdx;
          }
          const valueA = sortKey === "terminalShape" ? compositionA.shape : compositionA.runs.join(" · ");
          const valueB = sortKey === "terminalShape" ? compositionB.shape : compositionB.runs.join(" · ");
          return valueA.localeCompare(valueB, "en", { numeric: true }) * dir || a.origIdx - b.origIdx;
        }
        case "nrr":
          va = nrrScores[a.origIdx] ?? -Infinity;
          vb = nrrScores[b.origIdx] ?? -Infinity;
          break;
        case "ns":
          va = nsScores[a.origIdx] ?? -Infinity;
          vb = nsScores[b.origIdx] ?? -Infinity;
          break;
        case "win":
          va = winScores[a.origIdx] ?? -Infinity;
          vb = winScores[b.origIdx] ?? -Infinity;
          break;
        case "rdy":
          va = readinessScores[a.origIdx] ?? -Infinity;
          vb = readinessScores[b.origIdx] ?? -Infinity;
          break;
        case "idm":
          va = idmScores[a.origIdx] ?? -Infinity;
          vb = idmScores[b.origIdx] ?? -Infinity;
          break;
        case "stageIdm":
          va = stageIdmScores[a.origIdx] ?? -Infinity;
          vb = stageIdmScores[b.origIdx] ?? -Infinity;
          break;
        case "conv":
          va = convergenceScores[a.origIdx] ?? -Infinity;
          vb = convergenceScores[b.origIdx] ?? -Infinity;
          break;
        case "comp":
          va = a.c.finalCompositeAdj ?? -Infinity;
          vb = b.c.finalCompositeAdj ?? -Infinity;
          break;
        case "ogaRaw":
          va = a.c.ogaScore ?? -Infinity;
          vb = b.c.ogaScore ?? -Infinity;
          break;
        case "ogaPct":
          va = a.c.ogaPercentile ?? -Infinity;
          vb = b.c.ogaPercentile ?? -Infinity;
          break;
        case "selHits":
          va = a.c.selHits ?? numsA.filter((n: number) => hitSet.has(n)).length;
          vb = b.c.selHits ?? numsB.filter((n: number) => hitSet.has(n)).length;
          break;
        case "recentHits":
          va = a.c.recentHits ?? numsA.filter((n: number) => recentSet.has(n)).length;
          vb = b.c.recentHits ?? numsB.filter((n: number) => recentSet.has(n)).length;
          break;
        case "previousNeighbourHits":
          va = a.c.previousNeighbourHits ?? -Infinity;
          vb = b.c.previousNeighbourHits ?? -Infinity;
          break;
        case "previousNeighbourDuplicateHits":
          va = a.c.previousNeighbourDuplicateHits ?? -Infinity;
          vb = b.c.previousNeighbourDuplicateHits ?? -Infinity;
          break;
        case "previousNeighbourDirectionalHits":
          va = a.c.previousNeighbourDirectionalHits ?? -Infinity;
          vb = b.c.previousNeighbourDirectionalHits ?? -Infinity;
          break;
        case "oddEven":
          va = numsA.filter((n: number) => n % 2 === 1).length;
          vb = numsB.filter((n: number) => n % 2 === 1).length;
          break;
        case "prize": {
          va = computePrizeScore(a.c.main, manualMainSet, manualSuppSet);
          vb = computePrizeScore(b.c.main, manualMainSet, manualSuppSet);
          break;
        }
        case "b0x": case "b1x": case "b2x": case "b3x": case "b4x":
        case "b5x": case "b6x": case "b7x": case "b8x": {
          const bcA = getMonthlyBucketCounts(numsA);
          const bcB = getMonthlyBucketCounts(numsB);
          const bucketMap: Record<string, keyof MonthlyBucketCounts> = {
            b0x: "undrawn", b1x: "times1", b2x: "times2", b3x: "times3",
            b4x: "times4", b5x: "times5", b6x: "times6", b7x: "times7", b8x: "times8",
          };
          const field = bucketMap[sortKey];
          va = bcA ? bcA[field] : -Infinity;
          vb = bcB ? bcB[field] : -Infinity;
          break;
        }
        case "recommended": {
          // Multi-signal recommended ranking (always descending):
          //   1st: 2x bucket count (strongest observed sample association)
          //   2nd: Nrr (number rarity rank within the generated pool)
          //   3rd: |Conv| magnitude
          const bc2xA = getMonthlyBucketCounts(numsA)?.times2 ?? 0;
          const bc2xB = getMonthlyBucketCounts(numsB)?.times2 ?? 0;
          if (bc2xA !== bc2xB) return bc2xB - bc2xA;
          const nrrA = nrrScores[a.origIdx] ?? 0;
          const nrrB = nrrScores[b.origIdx] ?? 0;
          if (Math.abs(nrrA - nrrB) > 0.01) return nrrB - nrrA;
          const convMagA = Math.abs(convergenceScores[a.origIdx] ?? 0);
          const convMagB = Math.abs(convergenceScores[b.origIdx] ?? 0);
          return convMagB - convMagA;
        }
        default:
          return 0;
      }
      return (va - vb) * dir;
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    candidates,
    sortKey,
    sortDir,
    convergenceScores,
    readinessScores,
    idmScores,
    stageIdmScores,
    winScores,
    nrrScores,
    nsScores,
    manualMainSet,
    manualSuppSet,
    hitSet,
    recentSet,
    terminalCompositions,
  ]);

  // --- Multi-column range filter applied to sorted candidates ---
  const filteredCandidates = useMemo((): Required<GeneratedCandidateViewRow>[] => {
    if (!isFilteringActive) return sortedCandidates.map((r) => ({ ...r, matched: true }));
    const parse = (v: string): number | null => {
      if (v.trim() === "") return null;
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    };
    const oddEvenV    = committedFilter.oddEven.trim();
    const selHitsV    = parse(committedFilter.selHits);
    const recentHitsV = parse(committedFilter.recentHits);
    const b0xV = parse(committedFilter.b0x);
    const b1xV = parse(committedFilter.b1x);
    const b2xV = parse(committedFilter.b2x);
    const b3xV = parse(committedFilter.b3x);
    const b4xV = parse(committedFilter.b4x);
    const b5xV = parse(committedFilter.b5x);
    const b6xV = parse(committedFilter.b6x);
    const b7xV = parse(committedFilter.b7x);
    const b8xV = parse(committedFilter.b8x);
    const mainSearchNums = committedMainNumberSearch.numbers;
    const suppSearchNums = committedSuppNumberSearch.numbers;
    const singleDigitSearchNums = committedSingleDigitNumberSearch.numbers;
    const twoDigitSearchNums = committedTwoDigitNumberSearch.numbers;
    const matchesNumberSearch = (pool: number[], searchNums: number[]): boolean => {
      if (searchNums.length === 0) return true;
      if (committedNumberSearchMode === "any") return searchNums.some((n) => pool.includes(n));
      return searchNums.every((n) => pool.includes(n));
    };
    // Range pairs
    const compMin = parse(committedFilter.compMin);      const compMax = parse(committedFilter.compMax);
    const ogaRawMin = parse(committedFilter.ogaRawMin);  const ogaRawMax = parse(committedFilter.ogaRawMax);
    const ogaPctMin = parse(committedFilter.ogaPctMin);  const ogaPctMax = parse(committedFilter.ogaPctMax);
    const convMin = parse(committedFilter.convMin);      const convMax = parse(committedFilter.convMax);
    const idmMin = parse(committedFilter.idmMin);        const idmMax = parse(committedFilter.idmMax);
    const rdyMin = parse(committedFilter.rdyMin);        const rdyMax = parse(committedFilter.rdyMax);
    const winMin = parse(committedFilter.winMin);        const winMax = parse(committedFilter.winMax);
    const nrrMin = parse(committedFilter.nrrMin);        const nrrMax = parse(committedFilter.nrrMax);
    const nsMin  = parse(committedFilter.nsMin);         const nsMax  = parse(committedFilter.nsMax);

    // All fields empty → return unfiltered
    const allEmpty = oddEvenV === "" && selHitsV === null && recentHitsV === null
      && b0xV === null && b1xV === null && b2xV === null && b3xV === null && b4xV === null
      && b5xV === null && b6xV === null && b7xV === null && b8xV === null
      && mainSearchNums.length === 0 && suppSearchNums.length === 0
      && singleDigitSearchNums.length === 0 && twoDigitSearchNums.length === 0
      && compMin === null && compMax === null
      && ogaRawMin === null && ogaRawMax === null
      && ogaPctMin === null && ogaPctMax === null
      && convMin === null && convMax === null
      && idmMin === null && idmMax === null
      && rdyMin === null && rdyMax === null
      && winMin === null && winMax === null
      && nrrMin === null && nrrMax === null
      && nsMin === null && nsMax === null;
    if (allEmpty) return sortedCandidates.map((r) => ({ ...r, matched: true }));

    const testMatch = ({ c, origIdx }: GeneratedCandidateViewRow): boolean => {
      const nums: number[] = [...c.main, ...c.supp];
      const candidateSingleDigits = nums.filter((n) => n < 10);
      const candidateTwoDigits = nums.filter((n) => n >= 10);
      if (!matchesNumberSearch(c.main, mainSearchNums)) return false;
      if (!matchesNumberSearch(c.supp, suppSearchNums)) return false;
      if (!matchesNumberSearch(candidateSingleDigits, singleDigitSearchNums)) return false;
      if (!matchesNumberSearch(candidateTwoDigits, twoDigitSearchNums)) return false;
      // Odd/Even: exact ratio string match
      if (oddEvenV !== "") {
        const odds = nums.filter((n: number) => n % 2 !== 0).length;
        const evens = nums.length - odds;
        if (`${odds}:${evens}` !== oddEvenV) return false;
      }
      // SelHits: exact integer
      if (selHitsV !== null) {
        const sh = c.selHits ?? nums.filter((n: number) => hitSet.has(n)).length;
        if (sh !== selHitsV) return false;
      }
      // RecentHits: exact integer
      if (recentHitsV !== null) {
        const rh = c.recentHits ?? nums.filter((n: number) => recentSet.has(n)).length;
        if (rh !== recentHitsV) return false;
      }
      const bucketCounts = getMonthlyBucketCounts(nums);
      if (b0xV !== null && (bucketCounts?.undrawn ?? null) !== b0xV) return false;
      if (b1xV !== null && (bucketCounts?.times1 ?? null) !== b1xV) return false;
      if (b2xV !== null && (bucketCounts?.times2 ?? null) !== b2xV) return false;
      if (b3xV !== null && (bucketCounts?.times3 ?? null) !== b3xV) return false;
      if (b4xV !== null && (bucketCounts?.times4 ?? null) !== b4xV) return false;
      if (b5xV !== null && (bucketCounts?.times5 ?? null) !== b5xV) return false;
      if (b6xV !== null && (bucketCounts?.times6 ?? null) !== b6xV) return false;
      if (b7xV !== null && (bucketCounts?.times7 ?? null) !== b7xV) return false;
      if (b8xV !== null && (bucketCounts?.times8 ?? null) !== b8xV) return false;
      // Ranking points include additive bonuses and may exceed 100; they are not a percentage.
      if (!isDisplayedValueInRange(c.finalCompositeAdj === undefined ? undefined : c.finalCompositeAdj * 100, compMin, compMax, 2)) return false;
      // OGA Raw
      if (!isDisplayedValueInRange(c.ogaScore, ogaRawMin, ogaRawMax, 2)) return false;
      // OGA%
      if (!isDisplayedValueInRange(c.ogaPercentile, ogaPctMin, ogaPctMax, 1)) return false;
      // Conv
      if (!isDisplayedValueInRange(convergenceScores[origIdx], convMin, convMax, 1)) return false;
      // IDM%: raw is idmScores[i] * 100
      const idmRaw = (idmScores[origIdx] ?? null) !== null ? (idmScores[origIdx] as number) * 100 : null;
      if (!isDisplayedValueInRange(idmRaw, idmMin, idmMax, 1)) return false;
      // Rdy%: raw is readinessScores[i] * 100
      const rdyRaw = (readinessScores[origIdx] ?? null) !== null ? (readinessScores[origIdx] as number) * 100 : null;
      if (!isDisplayedValueInRange(rdyRaw, rdyMin, rdyMax, 1)) return false;
      // Win
      if (!isDisplayedValueInRange(winScores[origIdx], winMin, winMax, 0)) return false;
      // Nrr
      if (!isDisplayedValueInRange(nrrScores[origIdx], nrrMin, nrrMax, 1)) return false;
      // NS
      if (!isDisplayedValueInRange(nsScores[origIdx], nsMin, nsMax, 1)) return false;
      return true;
    };
    if (filterPinned !== "off") {
      // Sort mode: "desc" = matches first, "asc" = matches last — all rows visible
      const matched: Required<GeneratedCandidateViewRow>[] = [];
      const unmatched: Required<GeneratedCandidateViewRow>[] = [];
      for (const row of sortedCandidates) {
        if (testMatch(row)) {
          matched.push({ ...row, matched: true });
        } else {
          unmatched.push({ ...row, matched: false });
        }
      }
      return filterPinned === "desc"
        ? [...matched, ...unmatched]
        : [...unmatched, ...matched];
    }
    // Default: hide non-matching rows
    return sortedCandidates
      .filter((row) => testMatch(row))
      .map((r) => ({ ...r, matched: true }));
  }, [sortedCandidates, isFilteringActive, committedFilter, filterPinned, committedMainNumberSearch, committedSuppNumberSearch, committedNumberSearchMode, nrrScores, nsScores, readinessScores, idmScores, convergenceScores, winScores, hitSet, recentSet]);
  /** Count of rows matching the current filter (for UI labels) */
  const matchedCount = useMemo(() => filteredCandidates.filter((r) => r.matched).length, [filteredCandidates]);
  const hasActiveFilter = isFilteringActive && matchedCount < sortedCandidates.length;

  /** Prize-qualifying counts — requires Manual Prize Check to be fully populated (6M + 2S) */
  const prizeQualifyingCount = useMemo((): number => {
    if (manualMainSet.size < 6 || manualSuppSet.size < 2) return 0;
    return candidates.filter(
      (c) => computePrizeDivision(c.main, manualMainSet, manualSuppSet) !== "—"
    ).length;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidates, manualMainSet, manualSuppSet]);

  /** Prize-qualifying breakdown by division for tooltip */
  const prizeBreakdown = useMemo((): Record<string, number> => {
    if (manualMainSet.size < 6 || manualSuppSet.size < 2) return {};
    const tally: Record<string, number> = {};
    for (const c of candidates) {
      const div = computePrizeDivision(c.main, manualMainSet, manualSuppSet);
      if (div !== "—") tally[div] = (tally[div] ?? 0) + 1;
    }
    return tally;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidates, manualMainSet, manualSuppSet]);

  /** Prize-qualifying count within the current filtered view */
  const prizeQualifyingFilteredCount = useMemo((): number => {
    if (manualMainSet.size < 6 || manualSuppSet.size < 2) return 0;
    return filteredCandidates.filter(
      ({ c, matched }) => matched && computePrizeDivision(c.main, manualMainSet, manualSuppSet) !== "—"
    ).length;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredCandidates, manualMainSet, manualSuppSet]);

  /** Prize-qualifying percentages for all candidates and the current filtered view */
  const prizeQualifyingPercent = useMemo((): number => {
    if (candidates.length === 0) return 0;
    return (prizeQualifyingCount / candidates.length) * 100;
  }, [candidates.length, prizeQualifyingCount]);

  const prizeQualifyingFilteredPercent = useMemo((): number => {
    if (matchedCount === 0) return 0;
    return (prizeQualifyingFilteredCount / matchedCount) * 100;
  }, [matchedCount, prizeQualifyingFilteredCount]);

  /**
   * Historical Prize Backtest — for each past draw in historyForOGA, checks
   * whether the manual prize-check candidate would have qualified for any prize
   * if played for that draw. Sorted most-recent draw first.
   *
   * This answers: "If I had played this manual prize-check candidate in past draws,
   * how often would I have won a prize, and in which division?"
   */
  const historicalBacktest = useMemo((): {
    draw: Draw;
    tally: Record<string, number>;
    total: number;
    bestDiv: string;
    qualifying: { idx: number; div: string }[];
  }[] => {
    return buildHistoricalPrizeBacktest({
      history: fullHistory ?? historyForOGA,
      manualSelection: manualSimSelected,
    });
  }, [manualSimSelected, historyForOGA, fullHistory]);

  /** Aggregate totals across all historical draws */
  const backtestOverallSummary = useMemo(() => {
    const overall: Record<string, number> = {};
    let totalInstances = 0;
    let drawsWithAnyPrize = 0;
    for (const row of historicalBacktest) {
      if (row.total > 0) drawsWithAnyPrize++;
      for (const [div, cnt] of Object.entries(row.tally)) {
        overall[div] = (overall[div] ?? 0) + cnt;
        totalInstances += cnt;
      }
    }
    return { overall, totalInstances, drawsWithAnyPrize };
  }, [historicalBacktest]);

  // backtestRatioCount removed — single manual sim candidate, no multi-candidate ratio filter needed

  // --- Row virtualization ---
  const ROW_HEIGHT = 32;           // estimated px height per row
  const OVERSCAN = 5;              // extra rows above/below viewport
  const VIRTUAL_THRESHOLD = 80;    // only virtualise when row count exceeds this
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [viewportHeight, setViewportHeight] = useState(600);
  const [virtualWindow, setVirtualWindow] = useState<VirtualRowWindow>(() => computeVirtualRowWindow({
    totalRows: 0,
    scrollTop: 0,
    rowHeight: ROW_HEIGHT,
    viewportHeight: 600,
    overscan: OVERSCAN,
    enabled: false,
  }));
  const virtualWindowRef = useRef(virtualWindow);
  const scrollRafRef = useRef<number | null>(null);
  const pendingScrollTopRef = useRef(0);

  const shouldVirtualise = filteredCandidates.length > VIRTUAL_THRESHOLD;
  const totalRows = filteredCandidates.length;

  const updateVirtualWindow = useCallback((scrollTopValue: number, nextViewportHeight = viewportHeight) => {
    const nextWindow = computeVirtualRowWindow({
      totalRows,
      scrollTop: scrollTopValue,
      rowHeight: ROW_HEIGHT,
      viewportHeight: nextViewportHeight,
      overscan: OVERSCAN,
      enabled: shouldVirtualise,
    });
    const current = virtualWindowRef.current;
    if (
      nextWindow.startIdx !== current.startIdx ||
      nextWindow.endIdx !== current.endIdx ||
      nextWindow.topPad !== current.topPad ||
      nextWindow.bottomPad !== current.bottomPad
    ) {
      virtualWindowRef.current = nextWindow;
      setVirtualWindow(nextWindow);
    }
  }, [shouldVirtualise, totalRows, viewportHeight]);

  // Reset scroll when candidates or sort or filter change
  useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
    updateVirtualWindow(0);
  }, [candidates, sortKey, sortDir, filterEnabled, committedFilter, updateVirtualWindow]);

  const handleTableScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    pendingScrollTopRef.current = e.currentTarget.scrollTop;
    if (scrollRafRef.current != null) return;
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      updateVirtualWindow(pendingScrollTopRef.current);
    });
  }, [updateVirtualWindow]);

  // Observe container resize for accurate viewport height
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const nextHeight = entry.contentRect.height;
        setViewportHeight(nextHeight);
        updateVirtualWindow(el.scrollTop, nextHeight);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [candidates.length, updateVirtualWindow]);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current != null) {
        window.cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, []);

  const { startIdx, endIdx, topPad, bottomPad } = virtualWindow;
  const visibleCandidates = shouldVirtualise
    ? filteredCandidates.slice(startIdx, endIdx)
    : filteredCandidates;

  const exhaustivePool = useMemo(() => {
    const parseCustom = (txt: string) => {
      return txt
        .split(/[^0-9]+/)
        .map((s) => Number(s))
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= 45);
    };
    const pool = exSource === "user"
      ? userSelectedNumbers
      : exSource === "manual"
      ? manualSimSelected
      : parseCustom(exCustomInput);
    return Array.from(new Set(pool)).sort((a, b) => a - b);
  }, [exSource, userSelectedNumbers, manualSimSelected, exCustomInput]);

  const poolHasEnough = exhaustivePool.length >= 8;

  const exPageCombos = useMemo(() => {
    const start = exPage * exPageSize;
    return exCombos.slice(start, start + exPageSize);
  }, [exCombos, exPage, exPageSize]);

  const exTotalPages = useMemo(() => {
    if (exPageSize <= 0) return 0;
    return Math.ceil(exCombos.length / exPageSize);
  }, [exCombos.length, exPageSize]);

  React.useEffect(() => {
    if (exTotalPages === 0 && exPage !== 0) {
      setExPage(0);
    } else if (exTotalPages > 0 && exPage >= exTotalPages) {
      setExPage(exTotalPages - 1);
    }
  }, [exTotalPages, exPage]);

  const handleExhaustiveGenerate = () => {
    const cappedValue = Math.max(1, exCap);
    setExCap(cappedValue);
    const { combos, total, capped, endingPriorityApplied } = generateExhaustiveCombos(exhaustivePool, { cap: cappedValue, terminalDigitBoost });
    setExEndingPriority(!!endingPriorityApplied);
    if (terminalDigitBoost) onTrace?.(terminalDigitBoostTrace("Exhaustive generator", terminalDigitBoost,
      endingPriorityApplied ? "priority by selected-ending count in the capped subset"
        : "no ending priority needed for this pool and cap", combos.length > 0, ""));

    let combosWithOga: CandidateSet[] = combos;
    if (historyForOGA && historyForOGA.length) {
      const ref = ogaRefScores && ogaRefScores.length ? ogaRefScores : undefined;
      const spoke = ogaSpokeCount ?? 9;
      combosWithOga = combos.map((combo) => {
        const nums = [...combo.main, ...combo.supp];
        const raw = computeOGA(nums, historyForOGA, spoke);
        const pct = ref ? getOGAPercentile(raw, ref) : undefined;
        return { ...combo, ogaScore: raw, ogaPercentile: pct } as CandidateSet;
      });
    }

    setExCombos(combosWithOga);
    setExTotal(total);
    setExCapped(capped);
    setExPage(0);
  };

  /**
   * What the colours in the candidate table mean. The meanings used to live only in
   * each row's hover title, which the HIG says not to rely on for anything essential,
   * so they are stated here where they can be read without a mouse.
   */
  const CandidateColourKey: React.FC = () => {
    const swatch: React.CSSProperties = {
      width: 22, height: 13, borderRadius: 3, display: "inline-block",
      border: "1px solid rgba(15,23,42,0.18)", flex: "0 0 auto",
    };
    const item: React.CSSProperties = { display: "inline-flex", alignItems: "center", gap: 5, whiteSpace: "nowrap" };
    const group: React.CSSProperties = { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 14px" };
    const heading: React.CSSProperties = { fontWeight: 700, color: "#334155", flex: "0 0 auto" };
    return (
      <div
        style={{
          display: "grid", gap: 6, margin: "0 0 8px", padding: "8px 10px",
          border: "1px solid #dbe4ee", borderRadius: 8, background: "#fbfdff",
          fontSize: 11, color: "#475569", lineHeight: 1.4,
        }}
      >
        <div style={group}>
          <span style={heading}>Row</span>
          <span style={item}>
            <span style={{ ...swatch, background: "linear-gradient(90deg,#e4effa,#a8cbee)" }} aria-hidden="true" />
            Holds your selected or forced numbers &mdash; deeper blue means more of them (SelHits 1 to 8)
          </span>
          <span style={item}>
            <span style={{ ...swatch, background: "#fff", borderLeft: "4px solid #f9a825" }} aria-hidden="true" />
            The row you clicked
          </span>
          <span style={item}>
            <span style={{ ...swatch, background: "#fff", outline: "2px solid #2e7d32", outlineOffset: -1 }} aria-hidden="true" />
            Best convergence score
          </span>
          <span style={item}>
            <span style={{ ...swatch, background: "#f0eded", opacity: 0.5, borderLeft: "3px solid #ccc" }} aria-hidden="true" />
            Does not match the active filter
          </span>
        </div>
        <div style={group}>
          <span style={heading}>Number</span>
          <span style={item}>
            <span style={{ ...swatch, background: "#fff59d" }} aria-hidden="true" />
            In the most recent draw
          </span>
          <span style={item}>
            <span style={{ ...swatch, background: "#fff", color: "#d32f2f", fontWeight: 700, textAlign: "center", fontSize: 10, lineHeight: "11px", textDecoration: "underline" }} aria-hidden="true">12</span>
            You selected it
          </span>
          <span style={item}>
            <span style={{ ...swatch, background: "linear-gradient(90deg,#ffe58a,#fff3c4)", color: "#c62828", fontWeight: 700, textAlign: "center", fontSize: 10, lineHeight: "11px", textDecoration: "underline" }} aria-hidden="true">12</span>
            Both
          </span>
          <span style={item}>
            <span style={{ ...swatch, background: "#fff", border: "1px dashed rgba(123,31,162,0.85)" }} aria-hidden="true" />
            Matches your number search
          </span>
        </div>
        <div style={{ color: "#64748b" }}>
          Colour says where a number came from or what a row contains. It never says a row is
          more likely to win.
        </div>
      </div>
    );
  };

  const totalCombosEstimate = useMemo(() => exTotal || 0, [exTotal]);
 
   const renderDots = (count: number, color: string, emptyColor: string, ariaLabel: string) => (
     <span aria-label={`${ariaLabel}: ${count}`} style={{ display: "inline-flex", alignItems: "center", gap: 1 }}>
       {count > 0
         ? Array.from({ length: count }, (_, idx) => (
             <span
               key={`${ariaLabel}-${idx}`}
               style={{ width: 8, height: 8, borderRadius: "50%", background: color, display: "inline-block" }}
             />
           ))
         : (
             <span
               style={{ width: 8, height: 8, borderRadius: "50%", border: `1px solid ${emptyColor}`, display: "inline-block" }}
             />
           )}
     </span>
   );

   /** A standard entry is the candidate's six main numbers; its supp slots are not played. */
   function computePrizeDivision(main: number[], manualMain: Set<number>, manualSupp: Set<number>): string {
     return computeWeekdayWindfallPrizeDivision(main, manualMain, manualSupp);
   }

   /** Composite prize sort score: division rank × 100 + mainHits × 10 + suppHits, where both
    *  hit counts come from the six played numbers. Within the same division, an entry whose six
    *  numbers also caught a drawn supplementary sorts higher. */
   function computePrizeScore(main: number[], manualMain: Set<number>, manualSupp: Set<number>): number {
     return computeWeekdayWindfallPrizeScore(main, manualMain, manualSupp);
   }

     const numberFreq = useMemo(() => {
       const counts = new Map<number, number>();
       candidates.forEach((c) => {
         [...c.main, ...c.supp].forEach((n: number) => {
           counts.set(n, (counts.get(n) || 0) + 1);
         });
       });
       return Array.from(counts.entries()).sort((a, b) => {
         const diff = b[1] - a[1];
         if (diff !== 0) return diff;
         return a[0] - b[0];
       });
     }, [candidates]);

     const activeSortLabel = sortKey
       ? `${sortKey === "terminalShape" ? "Terminal shape" : sortKey === "terminalRuns" ? "Terminal runs" : sortKey}${sortDir === "asc" ? " ↑" : " ↓"}`
       : "generated order";
     const visibleRowsLabel = candidates.length === 0
       ? "0"
       : isFilteringActive
         ? `${matchedCount}/${sortedCandidates.length}`
         : `${sortedCandidates.length}`;
     const manualSimLabel = `${Math.min(manualSimSelected.length, 8)}/8`;
     const generatedPlayCostLabel = useMemo(
       () => formatGeneratedCandidatePlayCost(candidates.length),
       [candidates.length],
     );
     const sessionPlayCostLabel = useMemo(
       () => formatGeneratedCandidatePlayCost(generationSessionCount),
       [generationSessionCount],
     );
     const showGenerationSessionCost = generationSessionActive || generationSessionCount > 0;

     function renderNumberWithCount(n: number, count: number) {
       return (
         <span key={n} style={{ display: "inline-flex", alignItems: "center", gap: 4, marginRight: 8 }}>
           {renderNumber(n)}
           <span style={{ fontSize: 11, color: "red", fontVariantNumeric: "tabular-nums" }}>×{count}</span>
         </span>
       );
     }

   function formatOGATooltip(ogaScore?: number, ogaPct?: number): string | undefined {
     if (ogaScore === undefined || ogaPct === undefined) return undefined;
     const ref = Array.isArray(ogaScoresRef) ? ogaScoresRef : undefined;
     if (!ref || ref.length === 0) return `OGA raw ${ogaScore.toFixed(2)} • ${ogaPct.toFixed(1)}%`;
     const sorted = ref.slice().sort((a, b) => a - b);
     // rank = number of ref scores <= candidate
     let rank = 0;
     for (let i = 0; i < sorted.length; i++) if (sorted[i] <= ogaScore) rank++;
     const nearestIdx = (() => {
       let idx = 0;
       let best = Infinity;
       for (let i = 0; i < sorted.length; i++) {
         const d = Math.abs(sorted[i] - ogaScore);
         if (d < best) { best = d; idx = i; }
       }
       return idx;
     })();
     const nearestRaw = sorted[nearestIdx];
     return `OGA raw ${ogaScore.toFixed(2)} • ${ogaPct.toFixed(1)}%\nRef: rank ${rank}/${sorted.length}, nearest ${nearestRaw.toFixed(2)}`;
   }

   function renderNumber(n: number, _simRole?: "main" | "supp", isSearchMatched: boolean = false, compact: boolean = false) {
      const isSel = selSet.has(n);
      const isRecent = recentSet.has(n);
      const searchAccent: React.CSSProperties | null = isSearchMatched
        ? {
            border: "1px dashed rgba(123,31,162,0.85)",
            boxShadow: "0 0 0 2px rgba(123,31,162,0.9) inset, 0 0 0 1px rgba(123,31,162,0.18)",
          }
        : null;
      const base: React.CSSProperties = {
        padding: compact ? "0 2px" : "0 4px",
        margin: compact ? "0 1px" : "0 2px",
        borderRadius: 14,
        display: "inline-block",
        fontVariantNumeric: "tabular-nums",
        fontSize: 12,
        border: "1px solid transparent",
      };
      const titleSuffix = isSearchMatched ? " • Matches number search" : "";
      if (isSel && isRecent) {
        return (
          <span
            key={n}
            style={{
              ...base,
              background: "linear-gradient(90deg,#ffe58a,#fff3c4)",
              fontWeight: 700,
              color: "#c62828",
              textDecoration: "underline",
              ...(searchAccent ?? {}),
            }}
            title={`User-selected & Recently drawn${titleSuffix}`}
          >
            {n}
          </span>
        );
      } else if (isSel) {
        return (
          <span
            key={n}
            style={{
              ...base,
              color: "#d32f2f",
              fontWeight: 700,
              textDecoration: "underline",
              ...(searchAccent ?? {}),
            }}
            title={`User-selected${titleSuffix}`}
          >
            {n}
          </span>
        );
      } else if (isRecent) {
        return (
          <span
            key={n}
            style={{
              ...base,
              background: "#fff59d",
              fontWeight: 600,
              ...(searchAccent ?? {}),
            }}
            title={`Recently drawn${titleSuffix}`}
          >
            {n}
          </span>
        );
      } else {
        return (
          <span key={n} style={{ ...base, ...(searchAccent ?? {}) }} title={isSearchMatched ? "Matches number search" : undefined}>
            {n}
          </span>
        );
      }
    }

   function toggleManualPick(n: number) {
     if (manualPrizeCheckFollowsUserSelected) return;
     setManualSimSelected((prev) => {
       const next = prev.includes(n)
         ? prev.filter((x) => x !== n)
         : prev.length >= 8
         ? prev
         : [...prev, n];

       onManualSimulationChanged?.(next);
       return next;
     });
   }

   const simulateTopList = (tops: { n: number; count: number }[]) => {
      if (!onSimulateNumbers) return;
      const numbers = tops.map((t) => t.n).slice(0, 8);
      if (numbers.length < 8) return;
      // mains first 6, supp next 2; leave order as listed
      onSimulateNumbers(numbers);
    };

    const bucketColorForNumber = (n: number): { color: string; hasBaseline: boolean } | null => {
      if (!monthlyBuckets) return null;
      if (monthlyBuckets.undrawn.has(n)) return { color: colorForTimes(0), hasBaseline: true };
      if (monthlyBuckets.times1.has(n)) return { color: colorForTimes(1), hasBaseline: true };
      if (monthlyBuckets.times2.has(n)) return { color: colorForTimes(2), hasBaseline: true };
      if (monthlyBuckets.times3.has(n)) return { color: colorForTimes(3), hasBaseline: true };
      if (monthlyBuckets.times4.has(n)) return { color: colorForTimes(4), hasBaseline: true };
      if (monthlyBuckets.times5.has(n)) return { color: colorForTimes(5), hasBaseline: true };
      if (monthlyBuckets.times6.has(n)) return { color: colorForTimes(6), hasBaseline: true };
      if (monthlyBuckets.times7.has(n)) return { color: colorForTimes(7), hasBaseline: true };
      if (monthlyBuckets.times8.has(n)) return { color: colorForTimes(8), hasBaseline: true };
      return null;
    };

    const pickBucketColor = (n: number, count: number): { color: string; hasBaseline: boolean } => {
      const direct = bucketColorForNumber(n);
      if (direct) return direct;
      if (monthlyAvgBuckets.length) {
        let best = monthlyAvgBuckets[0];
        let bestDiff = Math.abs(count - best.avg);
        for (let i = 1; i < monthlyAvgBuckets.length; i++) {
          const b = monthlyAvgBuckets[i];
          const diff = Math.abs(count - b.avg);
          if (diff < bestDiff) { best = b; bestDiff = diff; }
        }
        return { color: colorForTimes(best.times), hasBaseline: true };
      }
      return { color: "#1976d2", hasBaseline: false };
    };
  
     const makePressHandlers = (key: string) => ({
       onMouseDown: () => setPressedButton(key),
       onMouseUp: () => setPressedButton(null),
       onMouseLeave: () => setPressedButton((prev) => (prev === key ? null : prev)),
     });

     const showCopyPasteStatus = useCallback((message: string) => {
       setCopyPasteStatus(message);
       if (copyPasteStatusTimerRef.current) {
         clearTimeout(copyPasteStatusTimerRef.current);
       }
       copyPasteStatusTimerRef.current = setTimeout(() => {
         setCopyPasteStatus("");
         copyPasteStatusTimerRef.current = null;
       }, 3500);
     }, []);

     /** Export candidates to CSV — when filter is active, only filtered rows are exported */
     const exportCSV = useCallback(() => {
       const exportData = selectRowsForCandidateExport(isFilteringActive ? filteredCandidates : sortedCandidates, isFilteringActive);
       if (!exportData.length) return;
       const headers = [
         "#", "Main (6)", "Supp (2)", "Prize", "Odd/Even",
         "Terminal repetition shape", "Terminal runs", "Assigned terminal run quota",
         "Ranking pts", "OGA Raw", "OGA%", "SelHits", "RecentHits", "Prev±2 of 6", "Dup±2", "Dir±2",
         "0x", "1x", "2x", "3x", "4x", "5x", "6x", "7x", "8x+",
          "Conv", "IDM", "StageIDM", "Rdy", "Win", "WinTier", "Nrr", "NS",
        ];
       const rows = exportData.map(({ c, origIdx }, displayIdx) => {
         const i = origIdx;
         const nums = [...c.main, ...c.supp];
         const odd = nums.filter((n: number) => n % 2 === 1).length;
         const even = nums.length - odd;
         const prizeLabel = computePrizeDivision(c.main, manualMainSet, manualSuppSet);
         const terminalComposition = terminalCompositions[i];
         const ogaRaw = c.ogaScore;
         const ogaPct = c.ogaPercentile;
         const selHits = c.selHits ?? nums.filter((n: number) => hitSet.has(n)).length;
         const recentHits = c.recentHits ?? nums.filter((n: number) => recentSet.has(n)).length;
         const bc = getMonthlyBucketCounts(nums);
         const convScore = convergenceScores[i];
         const idmScore = idmScores[i];
         const stageIdmScore = stageIdmScores[i];
         const rdyScore = readinessScores[i];
         return [
           displayIdx + 1,
           c.main.join(" "),
           c.supp.join(" "),
           prizeLabel,
           `${odd}:${even}`,
           terminalComposition.shape ?? "",
           terminalComposition.runs.join(" | "),
           terminalComposition.assignedRun ?? "",
           c.finalCompositeAdj !== undefined ? (c.finalCompositeAdj * 100).toFixed(2) : "",
           ogaRaw !== undefined ? ogaRaw.toFixed(2) : "",
           ogaPct !== undefined ? ogaPct.toFixed(1) : "",
           selHits,
           recentHits,
           c.previousNeighbourHits ?? "",
           c.previousNeighbourDuplicateHits ?? "",
           c.previousNeighbourDirectionalPattern ?? "",
           bc ? bc.undrawn : "",
           bc ? bc.times1 : "",
           bc ? bc.times2 : "",
           bc ? bc.times3 : "",
           bc ? bc.times4 : "",
           bc ? bc.times5 : "",
           bc ? bc.times6 : "",
           bc ? bc.times7 : "",
           bc ? bc.times8 : "",
           convScore !== null ? convScore.toFixed(1) : "",
           idmScore !== null ? (idmScore * 100).toFixed(1) : "",
           stageIdmScore !== null ? (stageIdmScore * 100).toFixed(1) : "",
            rdyScore !== null ? (rdyScore * 100).toFixed(1) : "",
            winScores[i] !== null ? (winScores[i] as number).toFixed(1) : "",
            getWinTier(winScores[i]),
             nrrScores[i] !== null ? (nrrScores[i] as number).toFixed(1) : "",
             nsScores[i] !== undefined ? nsScores[i].toFixed(1) : "",
          ].map((v) => {
           const s = String(v);
           return s.includes(",") || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
         }).join(",");
       });
       // --- Settings fingerprint (## comment rows before header) ---
       const fp: string[] = ["## WINDFALL CANDIDATES EXPORT"];
       const tag = (label: string, value: string) => fp.push(`## ${label}: ${value}`);

       tag("Generated", new Date().toISOString());
       tag("Candidates",
         `${exportData.length} exported | ${numCandidates} requested | overgen ${overgenFactor}x | attempts ${attemptMultiplier}x | filtered ${isFilteringActive && matchedCount !== sortedCandidates.length ? "YES" : "NO"}`
       );
       tag("Draw window", `${historyForOGA?.length ?? 0} draws`);
       tag("OGA", `${enableOGA ? "ON" : "OFF"} | Spokes ${ogaSpokeCount ?? 9}`);

      if (exportSettings) {
         const es = exportSettings;
         tag("RwR45 / PNUaRW45", es.rwr45Enabled
           ? "ON — Count ignored; 7 random coverage rows; hard inclusions/exclusions honored; evidence filters bypassed"
           : "OFF"
         );
         tag("Selected terminal template", selectedTerminalRuleSummary(es.selectedTerminalRule));
         if (es.terminalShapeQuotaOptions) tag("Terminal repetition shape quotas", JSON.stringify(es.terminalShapeQuotaOptions));
         if (es.monthlyOriginProfile) tag("Monthly Bucket Origin Profile", JSON.stringify(es.monthlyOriginProfile));

         // All effective exclusions — user, SDE1, HC3 clearly separated
         const userExcl = es.excludedNumbers.length > 0
           ? `(${es.excludedNumbers.length}): [${es.excludedNumbers.join(", ")}]`
           : "(0): none";
         tag("Excluded (user)", userExcl);

         if (es.enableHC3 || es.hc3Exclusions.length > 0) {
           tag("HC3 exclusions",
             es.hc3Exclusions.length > 0
               ? `(${es.hc3Exclusions.length}): [${es.hc3Exclusions.join(", ")}] — in both last two draws`
               : "(0): none (HC3 " + (es.enableHC3 ? "ON but no overlap" : "OFF") + ")"
           );
         }
         if (es.enableSDE1 || es.sde1Exclusions.length > 0) {
           tag("SDE1 exclusions",
             es.sde1Exclusions.length > 0
               ? `(${es.sde1Exclusions.length}): [${es.sde1Exclusions.join(", ")}]`
               : "(0): none (SDE1 OFF)"
           );
         }

         tag("Lambda",
           `${es.lambdaEnabled ? `ON (λ=${es.lambda})` : `OFF (λ=${es.lambda})`}`
         );
         tag("Entropy/Hamming/Jaccard",
           `Entropy ${es.entropyEnabled ? `ON (≥${es.entropyThreshold})` : "OFF"} | Hamming ${es.hammingEnabled ? `ON (≥${es.hammingThreshold})` : "OFF"} | Jaccard ${es.jaccardEnabled ? `ON (≤${(es.jaccardThreshold * 100).toFixed(0)}%)` : "OFF"}`
         );
         tag("User boost",
           `${es.selectedBoostEnabled ? `ON (${es.selectedBoostFactor}x)` : "OFF"} | Selected (${userSelectedNumbers.length}): ${userSelectedNumbers.length ? `[${userSelectedNumbers.join(", ")}]` : "none"}`
         );
         tag("Odd/Even filter",
           es.selectedOddEvenRatios.length
             ? `(${es.selectedOddEvenRatios.length}): [${es.selectedOddEvenRatios.join(", ")}]`
             : "none (all ratios allowed)"
         );
         tag("Trend ratio filter",
           es.trendRatioFilter?.allowedRatios.length
             ? `(${es.trendRatioFilter.allowedRatios.length}): [${es.trendRatioFilter.allowedRatios.join(", ")}] | lookback=${es.trendRatioFilter.lookback} | threshold=${es.trendRatioFilter.threshold} | historical coverage=${es.trendRatioFilter.coveragePercent.toFixed(2)}%`
             : "none (all trend ratios allowed)"
         );
         tag("Last-draw overlap", formatLastDrawOverlapExport(es));
         tag(
           "Latest ±1/±2 required targets",
           es.previousNeighbourConstraintNumbers?.length
             ? `[${es.previousNeighbourConstraintNumbers.join(", ")}]`
             : "none",
         );
         tag(
           "Automatic latest support mode",
           es.latestNeighbourSupportEnabled === false ? "Off" : es.latestNeighbourExactCounts ? formatLatestNeighbourExactCounts(es.latestNeighbourExactCounts)
             : es.latestNeighbourSupportMode === "pm1pm2" ? "LD±1/±2" : "LD±1",
         );
         tag("Monthly boostPenalize", es.monthlyBoostPenalize ? "ON" : "OFF");

         // Constructive fill — critical for understanding bucket overrepresentation
         if (es.monthlyConstructiveEnabled && es.monthlyConstructiveConstraints) {
           const c = es.monthlyConstructiveConstraints;
           const parts = Object.entries(c)
             .filter(([, v]) => v > 0)
             .map(([k, v]) => `${k}≥${v}`)
             .join(", ");
           tag("Constructive fill", `ON | constraints: [${parts || "none"}]`);
         } else {
           tag("Constructive fill", `${es.monthlyConstructiveEnabled ? "ON (no constraints)" : "OFF"}`);
         }
       }

       tag("Forced/Trend",
         forcedNumbers.length > 0
           ? `(${forcedNumbers.length}): [${forcedNumbers.join(", ")}]`
           : "(0): none"
       );

       // Monthly bucket snapshot
       if (monthlyBuckets) {
         const bucketTiers = [
           "times1", "times2", "times3", "times4",
           "times5", "times6", "times7", "times8",
         ] as const;
         for (const tier of bucketTiers) {
           const nums = Array.from(monthlyBuckets[tier]).sort((a: number, b: number) => a - b);
           if (nums.length > 0) {
             tag(`Monthly ${tier}`, `(${nums.length}): [${nums.join(", ")}]`);
           }
         }
         const undrawn = Array.from(monthlyBuckets.undrawn).sort((a: number, b: number) => a - b);
         if (undrawn.length > 0) {
           tag("Monthly undrawn", `(${undrawn.length}): [${undrawn.join(", ")}]`);
         }
       } else {
         tag("Monthly buckets", "none (monthly panel not configured)");
       }

       const fingerprint = fp.join("\n") + "\n";
       const csv = fingerprint + [headers.join(","), ...rows].join("\n");
       const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
       const url = URL.createObjectURL(blob);
       const a = document.createElement("a");
       a.href = url;
       a.download = isFilteringActive && matchedCount !== sortedCandidates.length
         ? `candidates_filtered.csv`
         : `candidates.csv`;
       a.click();
       URL.revokeObjectURL(url);
       onPredictionCaptureOutputAction?.("exported", exportData.map(({ c }) => c));
    // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [sortedCandidates, filteredCandidates, isFilteringActive, matchedCount, convergenceScores, idmScores, stageIdmScores, readinessScores, winScores, nrrScores, nsScores, terminalCompositions, exportSettings, enableOGA, numCandidates, overgenFactor, attemptMultiplier, ogaSpokeCount, forcedNumbers, userSelectedNumbers, monthlyBuckets, historyForOGA, onPredictionCaptureOutputAction]);

     const copyCandidatesForPasteWeightedGenerator = useCallback(async () => {
       const copyRows = selectRowsForCandidateExport(
         isFilteringActive ? filteredCandidates : sortedCandidates,
         isFilteringActive,
       );
       if (!copyRows.length) return;

       const text = formatCandidateRowsForPasteWeightedGenerator(copyRows);
       try {
         await writeTextToClipboard(text);
         showCopyPasteStatus(`Copied ${copyRows.length} candidate row${copyRows.length === 1 ? "" : "s"} for Paste-Weighted input.`);
         onPredictionCaptureOutputAction?.("copied", copyRows.map(({ c }) => c));
       } catch (error) {
         showCopyPasteStatus(`Copy failed: ${error instanceof Error ? error.message : "clipboard unavailable"}`);
       }
     }, [filteredCandidates, isFilteringActive, onPredictionCaptureOutputAction, showCopyPasteStatus, sortedCandidates]);

     const handleKeepCandidate = useCallback((idx: number) => {
       if (!onKeepCandidate) return;
       onKeepCandidate(idx);
       setLastKeptCandidateIdx(idx);
       showCopyPasteStatus(`Kept candidate #${idx + 1} in Portfolio Compression and Paste-Weighted rows.`);
     }, [onKeepCandidate, showCopyPasteStatus]);

     return (
     <section style={panel}>
       {onStartPredictionCapture
         && onEndPredictionCapture
         && onClearPredictionCapture
         && onReplacePredictionCapture
         && onSavePredictionCapture ? (
           <PredictionCaptureCard
             numberSources={lineNumberSources}
             session={predictionCaptureSession}
             storageState={predictionCaptureStorageState}
             storageMessage={predictionCaptureStorageMessage}
             onStart={onStartPredictionCapture}
             onEnd={onEndPredictionCapture}
             onClear={onClearPredictionCapture}
             onReplaceSession={onReplacePredictionCapture}
             onSaveAsPrediction={onSavePredictionCapture}
           />
         ) : null}
       <MonthlyTransitionInfluenceSummary
         profile={monthlyTransitionInfluenceProfile}
         bypassedByRandomCoverage={rwr45Enabled}
         onEdit={onReviewMonthlyTransitionEvidence}
       />
       {monthlyTransitionWatchProfile
         && monthlyTransitionInfluenceProfile
         && Number.isInteger(monthlyTransitionTargetDrawOrdinal) ? (
           <TransitionWatchCard
             evidenceProfile={monthlyTransitionWatchProfile}
             influenceProfile={monthlyTransitionInfluenceProfile}
             targetDrawOrdinal={monthlyTransitionTargetDrawOrdinal as number}
             bypassedByRandomCoverage={rwr45Enabled}
             onReviewEvidence={onReviewMonthlyTransitionEvidence}
           />
         ) : null}
       <div
         data-testid="generated-candidates-neighbour-atlas"
         style={{
           marginBottom: 10,
           border: "1px solid #bfdbfe",
           borderRadius: 8,
           background: "#f7fbff",
           padding: "9px 10px",
           display: "grid",
           gap: 5,
           color: "#334155",
           fontSize: 12,
           lineHeight: 1.4,
         }}
       >
         <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
           <strong style={{ color: "#0f172a" }}>Neighbour Atlas candidate reference</strong>
           <span style={{ color: "#1d4ed8", fontSize: 11, fontWeight: 850 }}>Observe-only · no rank or filter effect</span>
         </div>
         {neighbourAtlasEvidence ? (
           <>
             <div>
               {neighbourAtlasEvidence.historySourceLabel} · {neighbourAtlasEvidence.scope === "mains" ? "mains only" : "mains + supps"} · lookback {neighbourAtlasEvidence.lookbackDraws} · D{neighbourAtlasEvidence.targetDrawOrdinal ?? "?"}{neighbourAtlasEvidence.targetMonthExpectedDrawCount ? ` of ${neighbourAtlasEvidence.targetMonthExpectedDrawCount}` : ""} · cloud {neighbourAtlasEvidence.currentCloud?.targetCount ?? 0}.
             </div>
             {selectedAtlasCandidate ? (
               <div>
                 Selected row #{selectedCandidateIdx + 1}: {selectedAtlasMatch.matchedNumbers.length} unique Atlas target{selectedAtlasMatch.matchedNumbers.length === 1 ? "" : "s"}{selectedAtlasMatch.matchedNumbers.length ? ` (${selectedAtlasMatch.matchedNumbers.join(", ")})` : ""} · direction paths {selectedAtlasMatch.directionalPattern} · ambiguous {selectedAtlasMatch.ambiguousNumbers.length ? selectedAtlasMatch.ambiguousNumbers.join(", ") : "none"}.
               </div>
             ) : (
               <div style={{ color: "#64748b" }}>Select a candidate row to inspect its coverage of the current shared Atlas cloud.</div>
             )}
           </>
         ) : (
           <div style={{ color: "#64748b" }}>Atlas evidence is unavailable. Candidate generation continues unchanged.</div>
         )}
       </div>
       {monthlyOriginPlanningControls}
       {generationPreflight && onReviewGenerationConflict && <GenerationConflictSummary result={generationPreflight}
         removals={forcedRemovalNotice} onDismissRemovals={onDismissForcedRemovalNotice} onReview={onReviewGenerationConflict} />}
       <RwR45OutputSummary snapshot={rwR45Composition} />
       {undrawnNumbersReminder}
       <header style={hdr}>
          <label style={{ fontSize: 12, display: "inline-flex", alignItems: "center", gap: 6 }}>
           Count
            <input
              aria-label="Generated candidate count"
              type="number"
              min={1}
              disabled={rwr45Enabled}
              value={numCandidates}
              onChange={(e) =>
                setNumCandidates(Math.max(1, Number(e.target.value) || 1))
              }
             style={{ width: 80, opacity: rwr45Enabled ? 0.55 : 1 }}
           />
            <InfoHelp label="Candidate count help">
              Defaults to the active draw window size until you type a manual count. RwR45 ignores Count and always creates exactly 7 candidates.
            </InfoHelp>
         </label>
         {setRwr45Enabled && (
           <label
             style={{
               fontSize: 12,
               display: "inline-flex",
               alignItems: "center",
               gap: 6,
               padding: "4px 8px",
               border: `1px solid ${rwr45Enabled ? "#111827" : "#d8dee8"}`,
               borderRadius: 999,
               background: rwr45Enabled ? "#111827" : "#f8fafc",
               color: rwr45Enabled ? "#fff" : "#334155",
               fontWeight: 800,
             }}
           >
             <input
               type="checkbox"
               aria-label="Toggle RwR45 random coverage mode"
               checked={rwr45Enabled}
               onChange={(event) => setRwr45Enabled(event.currentTarget.checked)}
             />
             RwR45
             <InfoHelp label="RwR45 random coverage help">
               PNUaRW45 is a random coverage mode. When On, Generate ignores Count and constructs 7 rows. Active odd/even selections allocate those rows using rebalanced WFMQYH shares, rounded to whole rows, across all 8 numbers. Use shape and Use runs beneath the user-selection strip also apply. With no active ratios or selected terminal template, the original construction is unchanged. Forced inclusions, hard exclusions and Monthly Draws Summary Use counts remain honored. With no constraints, it assigns 42 globally unique mains and uses the 3 leftovers for supps. Constraints can require global main reuse; Trace discloses actual coverage. Readiness/session post-filters can reduce displayed rows.
             </InfoHelp>
           </label>
         )}
         {rwr45Enabled && (
           <span style={{ color: "#334155", fontSize: 12, fontWeight: 700 }}>
             Count ignored · 7 forced-aware random coverage rows
           </span>
         )}
           <HigButton variant="primary" disabled={isGenerating || !!generationPreflight?.blockers.length} onClick={onGenerate}>
             {isGenerating ? "Generating…" : "Generate"}
           </HigButton>
           {onResetGenerationSetup && (
             <HigButton
               variant="secondary"
               disabled={isGenerating}
               onClick={() => {
                 if (window.confirm(
                   "Reset every generation control to its shipped default?\n\n"
                   + "Kept: your selected numbers, your manual exclusions, and the active window.\n"
                   + "Cleared: all quotas, filters, weightings, boosts and governors, plus forced "
                   + "numbers contributed by other panels.\n\n"
                   + "Loaded history and saved presets are untouched.",
                 )) onResetGenerationSetup();
               }}
               aria-label="Reset every generation control to its shipped default, keeping your selected numbers, exclusions and window"
               title="Back to a clean slate: every quota, filter, weighting and boost off. Your selected numbers, manual exclusions and active window are kept."
             >
               Reset setup
             </HigButton>
           )}
           {isGenerating && onStopGenerate && (
             <HigButton
               variant="secondary"
               onClick={onStopGenerate}
               aria-label="Stop generating and show accepted candidates so far"
             >
               Stop and show partial
             </HigButton>
           )}
           {(onStartGenerationSession || onEndGenerationSession || onClearGenerationSession || onExportGenerationSession) && (
             <div
               aria-label="Generation session controls"
               style={{
                 display: "inline-flex",
                 alignItems: "center",
                 gap: 6,
                 flexWrap: "wrap",
                 padding: "4px 6px",
                 border: "1px solid rgba(15,23,42,0.12)",
                 borderRadius: 8,
                 background: generationSessionActive ? "rgba(220,38,38,0.07)" : "rgba(255,255,255,0.74)",
               }}
             >
               <span
                 role="status"
                 style={{
                   fontSize: 12,
                   color: generationSessionActive ? "#991b1b" : "#475569",
                   fontWeight: 800,
                   fontVariantNumeric: "tabular-nums",
                 }}
               >
                 {generationSessionActive ? "Session active" : "Session off"} · {generationSessionCount} stored · {sessionPlayCostLabel}
               </span>
               <HigButton
                 variant={generationSessionActive ? "primary" : "secondary"}
                 disabled={generationSessionActive || isGenerating || !onStartGenerationSession}
                 onClick={onStartGenerationSession}
                 aria-label="Start generation session"
               >
                 {generationSessionActive ? "Session active" : "Start session"}
               </HigButton>
               <HigButton
                 variant="secondary"
                 disabled={!generationSessionActive || isGenerating || !onEndGenerationSession}
                 onClick={onEndGenerationSession}
                 aria-label="End generation session"
               >
                 End session
               </HigButton>
               <HigButton
                 variant="quiet"
                 disabled={generationSessionCount === 0 || isGenerating || !onClearGenerationSession}
                 onClick={onClearGenerationSession}
                 aria-label="Clear generation session"
               >
                 Clear session
               </HigButton>
               <HigButton
                 variant="secondary"
                 disabled={generationSessionCount === 0 || isGenerating || !onExportGenerationSession}
                 onClick={onExportGenerationSession}
                 aria-label="Export generation session to Portfolio Compression and Paste-Weighted Candidate Generator"
                 title="Exports stored session rows through the existing shared receiver. Portfolio and Paste-Weighted receive mains plus supps where available."
               >
                 Export session
               </HigButton>
               <InfoHelp label="Generation session help">
                 While active, displayed generated candidates are stored locally and candidates with the same six main numbers as an existing session row are rejected. Session cost is the stored session row count multiplied by $0.67 and updates as the session ledger grows. Export sends stored rows to Portfolio Compression and Paste-Weighted as mains plus supps where available, then clears the session storage. Export does not change whether capture is active.
               </InfoHelp>
             </div>
           )}
           <HigButton
             variant="quiet"
             disabled={candidates.length === 0}
             onClick={exportCSV}
             aria-label="Export all candidates to CSV in the current sort order"
           >
             Export CSV
           </HigButton>
           <HigButton
             variant="secondary"
             disabled={candidates.length === 0}
             onClick={copyCandidatesForPasteWeightedGenerator}
             aria-label="Copy generated candidate rows as comma-separated rows for the Paste-Weighted Candidate Generator"
             title="Copies the current table rows as comma-separated mains plus supplementary lines, ready for Paste-Weighted Candidate Generator input."
           >
             Copy candidates
           </HigButton>
          {copyPasteStatus && (
            <span role="status" style={{ fontSize: 12, color: "#166534", fontWeight: 700 }}>
              {copyPasteStatus}
            </span>
          )}
          {(isGenerating || elapsedMs > 0) && (
            <span
              style={{
                fontSize: 12,
                fontWeight: 700,
                fontVariantNumeric: "tabular-nums",
                color: isGenerating ? "#2563eb" : "#16a34a",
                minWidth: 50,
                textAlign: "center",
              }}
              aria-label={isGenerating ? "Generation in progress" : "Last generation time"}
            >
             {formatElapsed(elapsedMs)}
           </span>
          )}
         {onAttemptMultiplierChange && (
           <label style={{ fontSize: 12, display: "inline-flex", alignItems: "center", gap: 5 }}>
             Attempts ×
              <input
                type="number"
                min={1}
                step={10}
                value={attemptMultiplier}
                onChange={(e) => {
                  const next = Number(e.target.value) || 400;
                  onAttemptMultiplierChange(Math.max(1, next));
                }}
               style={{ width: 70 }}
             />
              <InfoHelp label="Attempt multiplier help">
                Attempt budget equals Count times multiplier. Increase it when constraints are tight and generation cannot fill the requested count.
              </InfoHelp>
           </label>
         )}
         {attemptMultiplier > 50 && (
            <span style={{ color: "#d32f2f", fontSize: 11, fontWeight: 700 }}>
              Warning: high multiplier ({attemptMultiplier}×) may slow generation
            </span>
          )}
          {onOvergenFactorChange && (
            <label style={{ fontSize: 12, display: "inline-flex", alignItems: "center", gap: 5 }}>
              Overgen ×
              <input
                type="number"
                min={1}
                step={10}
                value={overgenFactor}
                onChange={(e) => {
                  const next = Number(e.target.value) || 50;
                  onOvergenFactorChange(Math.max(1, next));
                }}
                style={{ width: 70 }}
              />
              <InfoHelp label="Over-generation help">
                Over-generation pool equals Count times Overgen. A larger pool gives post-filters more candidates to choose from.
              </InfoHelp>
            </label>
          )}
         {overgenFactor > 200 && (
            <span style={{ color: "#d32f2f", fontSize: 11, fontWeight: 700 }}>
              Warning: high overgen ({overgenFactor}×) may use significant memory
            </span>
          )}
         {quotaWarning && (
           <span style={{ color: "#d32f2f", fontSize: 12 }}>{quotaWarning}</span>
         )}
         {activeOGABand && (
           <div style={{ fontSize: 12, color: "#555", marginTop: 6 }}>
             OGA raw filter: {activeOGABand.lower.toFixed(2)} – {activeOGABand.upper.toFixed(2)}
           </div>
         )}
       </header>

       <div
         data-testid="generated-user-selected-strip"
         aria-label="User selected numbers"
         style={userSelectionStrip}
       >
         <div style={userSelectionMeta}>
           <span style={userSelectionTitle}>User selected numbers</span>
           <span style={userSelectionHint}>
             {normalizedUserSelectedNumbers.length === 0
               ? "none selected"
               : `${normalizedUserSelectedNumbers.length} selected`}
           </span>
         </div>
         <div style={userSelectionNumberGrid}>
           {userSelectedNumberOptions.map((number) => {
             const isSelected = selSet.has(number);
             const isForced = forcedSet.has(number);
             const isUnavailable = userExcludedSet.has(number);
             const bucketDisplay = monthlyBucketDisplayForNumber(monthlyBuckets, number);
             const bucketTitle = bucketDisplay ? ` Monthly bucket: ${bucketDisplay.label}.` : "";
             return (
               <button
                 key={number}
                 type="button"
                 aria-pressed={isSelected}
                 aria-label={isUnavailable
                   ? `Number ${number} is unavailable because it is excluded`
                   : `Toggle user selected number ${number}`}
                 disabled={isUnavailable}
                 onClick={() => toggleUserSelection(number)}
                 style={userSelectionNumberButton(isSelected, isForced, bucketDisplay, isUnavailable)}
                 title={isUnavailable
                   ? `Clear the active exclusion or turn off the rule before selecting ${number}.${bucketTitle}`
                   : isForced
                     ? `${number} is a forced inclusion from another control.${bucketTitle} Click to toggle a separate user selection.`
                     : isSelected
                       ? `Remove ${number} from user selected numbers.${bucketTitle}`
                       : `Add ${number} to user selected numbers.${bucketTitle}`}
               >
                 {number}
                 {isForced && <sup aria-label="Forced inclusion" style={{ fontSize: 9, marginLeft: 2 }}>F</sup>}
               </button>
             );
           })}
         </div>
         <button
           type="button"
           onClick={clearUserSelection}
           disabled={normalizedUserSelectedNumbers.length === 0}
           style={userSelectionClearButton(normalizedUserSelectedNumbers.length === 0)}
           title="Clear user selected numbers"
         >
           Clear
         </button>
         <div
           role="group"
           aria-label="User selected terminal composition"
           aria-live="polite"
           data-testid="selected-terminal-composition"
           id="generated-selected-terminal-rules"
           tabIndex={-1}
           style={userSelectionComposition}
         >
           <span style={userSelectionCompositionMetric}>
             <span>Terminal shape:</span>
             <strong data-testid="selected-terminal-shape" style={{ overflowWrap: "anywhere" }}>
               {selectedTerminalComposition.shape ?? "—"}
             </strong>
             {onUseSelectedTerminalShapeChange && <label style={{ display: "inline-flex", alignItems: "center", gap: 5, minHeight: 32 }}>
               <input type="checkbox" aria-label="Use selected terminal shape as a generation rule" checked={useSelectedTerminalShape}
                 disabled={isGenerating} onChange={(event) => onUseSelectedTerminalShapeChange(event.target.checked)} /> Use shape
             </label>}
           </span>
           <span style={userSelectionCompositionMetric}>
             <span>Terminal runs:</span>
             <strong data-testid="selected-terminal-runs" style={{ overflowWrap: "anywhere" }}>
               {normalizedUserSelectedNumbers.length
                 ? selectedTerminalComposition.runs.join(" · ") || "None"
                 : "—"}
             </strong>
             {onUseSelectedTerminalRunsChange && <label style={{ display: "inline-flex", alignItems: "center", gap: 5, minHeight: 32 }}>
               <input type="checkbox" aria-label="Use selected terminal runs as a generation rule" checked={useSelectedTerminalRuns}
                 disabled={isGenerating} onChange={(event) => onUseSelectedTerminalRunsChange(event.target.checked)} /> Use runs
             </label>}
           </span>
           <InfoHelp label="About user selected terminal composition">
             Uses all currently checked numbers, after active exclusions. Forced-only numbers are not added.
             Shape counts each ending-digit family, largest count first; partial selections and pools larger than eight describe the selection, not a full eight-number candidate.
             Runs are separate maximal sequences of ending digits, including wraparound such as 9-0-1. None means no two consecutive ending digits are present.
             Use shape and Use runs are separate, default-off generation rules for normal, batch and RwR45 generation.
             Select exactly eight numbers to use a template. No selection leaves the current behavior unchanged; a partial selection needs attention when a rule is on.
             Shape matches the family counts without forcing particular numbers. Runs must match the full set of separate maximal runs exactly, with no extra runs; None requires no runs.
             Other active rules still apply, and conflicts are reported rather than silently relaxed. RwR45 can reuse mains globally to satisfy the template; Trace reports actual coverage.
           </InfoHelp>
           {selectedTerminalStatus && <span style={{ flexBasis: "100%", fontSize: 11 }}>{selectedTerminalStatus}</span>}
         </div>
         {numberConstraintSummary ?? <ForcedInclusionSummary numbers={forcedNumbers} sources={forcedInclusionSources} onReview={onReviewForcedInclusions} />}
       </div>

       <div style={summaryStrip}>
         {[
           { label: "Generated", value: String(candidates.length) },
           { label: "Visible", value: visibleRowsLabel },
           { label: "Play cost", value: generatedPlayCostLabel },
           ...(showGenerationSessionCost ? [{ label: "Session cost", value: sessionPlayCostLabel }] : []),
           { label: "Prize-qualified", value: manualSimSelected.length >= 8 ? String(prizeQualifyingCount) : "manual off" },
           { label: "Manual Check", value: manualSimLabel },
           { label: "Sort", value: activeSortLabel },
         ].map((item) => (
           <div key={item.label} style={summaryItem}>
             <span style={summaryLabel}>{item.label}</span>
             <span style={summaryValue}>{item.value}</span>
           </div>
         ))}
       </div>

       {numberFreq.length > 0 ? (
         <details style={numberCountDisclosure}>
           <summary style={{ cursor: "pointer", fontWeight: 600, color: "#374151" }}>
             Number counts across displayed candidates
           </summary>
           <div style={{ color: "#6b7280", fontSize: 11, lineHeight: 1.35, marginTop: 6 }}>
             Counts show how often a number appears in the displayed rows. In RwR45/PNUaRW45 they can reflect quota pressure, not predictive strength.
           </div>
           <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6, fontSize: 12, marginTop: 8 }}>
             {numberFreq.map(([n, c]) => renderNumberWithCount(n, c))}
           </div>
         </details>
       ) : null}

       {/* Multi-column range filter */}
       {candidates.length > 0 && (
         <div style={{ marginBottom: 8 }}>
             <button
               type="button"
               onClick={() => setFilterEnabled((prev) => !prev)}
               style={{
                 padding: "4px 10px", borderRadius: 4, fontSize: 11, fontWeight: 600,
                 border: filterEnabled ? "1px solid #1565c0" : "1px solid #ccc",
                 background: filterEnabled ? "#e3f2fd" : "#f5f5f5",
                 color: filterEnabled ? "#1565c0" : "#555",
                 cursor: "pointer",
               }}
               title="Toggle multi-column range filter to narrow candidates by Nrr, Rdy%, IDM%, Ranking pts, OGA Raw"
             >
               Filter {filterEnabled ? "ON" : "OFF"}
                {hasActiveFilter && (
                  <span style={{ marginLeft: 6, fontWeight: 700, color: "#c62828" }}>
                    ({matchedCount} of {sortedCandidates.length})
                  </span>
                )}
             </button>
             <button
               type="button"
               onClick={() => { setSortKey("recommended"); setSortDir("desc"); }}
               style={{
                 padding: "4px 10px", borderRadius: 4, fontSize: 11, fontWeight: 600,
                 border: sortKey === "recommended" ? "1px solid #2e7d32" : "1px solid #ccc",
                 background: sortKey === "recommended" ? "#e8f5e9" : "#f5f5f5",
                 color: sortKey === "recommended" ? "#2e7d32" : "#555",
                 cursor: "pointer",
               }}
               title={`Recommended Ranking Strategy (diagnostic):\n1. 2x bucket count ↓  (strongest observed association in the internal candidate sample)\n2. Nrr ↓  (number rarity rank within this generated pool)\n3. |Conv| magnitude ↓  (distribution impact)\n\nThis ranks candidates by historical candidate-sample diagnostics. It is not a calibrated next-draw win probability.`}
             >
               Recommended
             </button>
             <button
               type="button"
               aria-pressed={sortKey === null}
               onClick={() => setSortKey(null)}
               style={{
                 padding: "4px 10px", borderRadius: 4, fontSize: 11, fontWeight: 600,
                 border: sortKey === null ? "1px solid #1565c0" : "1px solid #ccc",
                 background: sortKey === null ? "#e3f2fd" : "#f5f5f5",
                 color: sortKey === null ? "#1565c0" : "#555",
                 cursor: "pointer",
               }}
               title="Reset to the exact order candidates were produced by the generation engine. This is the default view and does not rank by Prize or diagnostics."
             >
               Generated order
             </button>
            {prizeQualifyingCount > 0 && (() => {
              const divOrder = ["Div1","Div2","Div3","Div4","Div5","Div6"];
              const breakdownStr = divOrder
                .filter((d) => prizeBreakdown[d])
                .map((d) => `${d}: ${prizeBreakdown[d]}`)
                .join(" · ");
              const filteredDiffNote = hasActiveFilter && prizeQualifyingFilteredCount !== prizeQualifyingCount
                ? `\n${prizeQualifyingFilteredCount} in current filter view (${prizeQualifyingFilteredPercent.toFixed(1)}%)`
                : "";
              return (
                <span
                  style={{
                    display: "inline-flex", alignItems: "center", gap: 4,
                    padding: "3px 10px", borderRadius: 12,
                    background: "rgba(255,193,7,0.18)", border: "1px solid #f9a825",
                    color: "#7b5800", fontSize: 11, fontWeight: 700,
                    cursor: "default",
                  }}
                  title={`${prizeQualifyingCount} candidate${prizeQualifyingCount !== 1 ? "s" : ""} qualify for a prize division (${prizeQualifyingPercent.toFixed(1)}%)\n${breakdownStr}${filteredDiffNote}`}
               >
                  {prizeQualifyingCount} prize-qualifying ({prizeQualifyingPercent.toFixed(1)}%)
                  {hasActiveFilter && prizeQualifyingFilteredCount !== prizeQualifyingCount && (
                    <span style={{ fontWeight: 400, color: "#b45309" }}>
                      &nbsp;({prizeQualifyingFilteredCount} in filter · {prizeQualifyingFilteredPercent.toFixed(1)}%)
                    </span>
                  )}
                </span>
              );
            })()}
           {filterEnabled && (
             <div style={{
               display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-end",
               marginTop: 6, padding: "8px 10px",
               background: "#f8f9ff", border: "1px solid #c5cae9", borderRadius: 5,
               fontSize: 11,
             }}>
               {/* ── Exact-match fields ── */}
               {/* Odd/Even dropdown */}
               <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                 <div style={{ display: "flex", alignItems: "center", gap: 3 }}>
                   <span style={{ fontWeight: 600, color: "#333", whiteSpace: "nowrap" }}>Odd/Even</span>
                   <span style={{ display: "inline-flex", flexDirection: "column", lineHeight: 0.7, cursor: "pointer", userSelect: "none" }}>
                     <span onClick={() => { setSortKey("oddEven"); setSortDir("asc"); }} style={{ fontSize: 9, color: sortKey === "oddEven" && sortDir === "asc" ? "#1565c0" : "#bbb" }} title="Sort ascending">▲</span>
                     <span onClick={() => { setSortKey("oddEven"); setSortDir("desc"); }} style={{ fontSize: 9, color: sortKey === "oddEven" && sortDir === "desc" ? "#1565c0" : "#bbb" }} title="Sort descending">▼</span>
                   </span>
                 </div>
                 <select value={rangeFilter.oddEven} onChange={(e) => updateFilter("oddEven", e.target.value)}
                   style={{ width: 72, padding: "2px 4px", borderRadius: 3, border: "1px solid #ccc", fontSize: 11 }}>
                   <option value="">Any</option>
                   {ratioOptions.map(({ ratio }) => (<option key={ratio} value={ratio}>{ratio}</option>))}
                 </select>
               </div>
               {/* Exact integer filters */}
               {([
                 { lbl: "SelHits", fKey: "selHits", sk: "selHits" },
                 { lbl: "RcntHits", fKey: "recentHits", sk: "recentHits" },
                 { lbl: "0x", fKey: "b0x", sk: "b0x" },
                 { lbl: "1x", fKey: "b1x", sk: "b1x" },
                 { lbl: "2x", fKey: "b2x", sk: "b2x" },
                 { lbl: "3x", fKey: "b3x", sk: "b3x" },
                 { lbl: "4x", fKey: "b4x", sk: "b4x" },
                 { lbl: "5x", fKey: "b5x", sk: "b5x" },
                 { lbl: "6x", fKey: "b6x", sk: "b6x" },
                 { lbl: "7x", fKey: "b7x", sk: "b7x" },
                 { lbl: "8x+", fKey: "b8x", sk: "b8x" },
               ] as const).map(({ lbl, fKey, sk }) => {
                 return (
                   <div key={lbl} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                     <div style={{ display: "flex", alignItems: "center", gap: 3 }}>
                       <span style={{ fontWeight: 600, color: "#333", whiteSpace: "nowrap" }}>{lbl}</span>
                       <span style={{ display: "inline-flex", flexDirection: "column", lineHeight: 0.7, cursor: "pointer", userSelect: "none" }}>
                         <span onClick={() => { setSortKey(sk); setSortDir("asc"); }} style={{ fontSize: 9, color: sortKey === sk && sortDir === "asc" ? "#1565c0" : "#bbb" }}>▲</span>
                         <span onClick={() => { setSortKey(sk); setSortDir("desc"); }} style={{ fontSize: 9, color: sortKey === sk && sortDir === "desc" ? "#1565c0" : "#bbb" }}>▼</span>
                       </span>
                     </div>
                     <input type="number" step="1" placeholder="exact" value={rangeFilter[fKey]}
                       onChange={(e) => updateFilter(fKey, e.target.value)}
                       onKeyDown={(e) => { if (e.key === "Enter") applyFilter(); }}
                       style={{ width: 52, padding: "2px 4px", borderRadius: 3, border: "1px solid #ccc", fontSize: 11 }} />
                   </div>
                 );
               })}

               {/* ── Range (min / max) fields ── */}
               {([
                 { label: "Ranking pts", sk: "comp"    as SortKey, minK: "compMin"   as const, maxK: "compMax"   as const },
                 { label: "OGA Raw", sk: "ogaRaw"     as SortKey, minK: "ogaRawMin" as const, maxK: "ogaRawMax" as const },
                 { label: "OGA%",    sk: "ogaPct"     as SortKey, minK: "ogaPctMin" as const, maxK: "ogaPctMax" as const },
                 { label: "Conv",    sk: "conv"        as SortKey, minK: "convMin"   as const, maxK: "convMax"   as const },
                 { label: "IDM%",    sk: "idm"         as SortKey, minK: "idmMin"    as const, maxK: "idmMax"    as const },
                 { label: "Rdy%",    sk: "rdy"         as SortKey, minK: "rdyMin"    as const, maxK: "rdyMax"    as const },
                 { label: "Win",     sk: "win"         as SortKey, minK: "winMin"    as const, maxK: "winMax"    as const },
                 { label: "Nrr",     sk: "nrr"         as SortKey, minK: "nrrMin"    as const, maxK: "nrrMax"    as const },
                 { label: "NS",      sk: "ns"          as SortKey, minK: "nsMin"     as const, maxK: "nsMax"     as const },
               ] as { label: string; sk: SortKey; minK: keyof RangeFilter; maxK: keyof RangeFilter }[]).map(({ label, sk, minK, maxK }) => (
                 <div key={label} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                   <div style={{ display: "flex", alignItems: "center", gap: 3 }}>
                     <span style={{ fontWeight: 600, color: "#333", whiteSpace: "nowrap" }}>{label}</span>
                     <span style={{ display: "inline-flex", flexDirection: "column", lineHeight: 0.7, cursor: "pointer", userSelect: "none" }}>
                       <span onClick={() => { setSortKey(sk); setSortDir("asc"); }} style={{ fontSize: 9, color: sortKey === sk && sortDir === "asc" ? "#1565c0" : "#bbb" }} title={`Sort ${label} ▲`}>▲</span>
                       <span onClick={() => { setSortKey(sk); setSortDir("desc"); }} style={{ fontSize: 9, color: sortKey === sk && sortDir === "desc" ? "#1565c0" : "#bbb" }} title={`Sort ${label} ▼`}>▼</span>
                     </span>
                   </div>
                   <div style={{ display: "flex", gap: 2, alignItems: "center" }}>
                     <input type="number" step="any" placeholder="min"
                       value={rangeFilter[minK]}
                       onChange={(e) => updateFilter(minK, e.target.value)}
                       onKeyDown={(e) => { if (e.key === "Enter") applyFilter(); }}
                       style={{ width: 52, padding: "2px 3px", borderRadius: 3, border: "1px solid #ccc", fontSize: 11 }} />
                     <span style={{ color: "#aaa", fontSize: 10 }}>–</span>
                     <input type="number" step="any" placeholder="max"
                       value={rangeFilter[maxK]}
                       onChange={(e) => updateFilter(maxK, e.target.value)}
                       onKeyDown={(e) => { if (e.key === "Enter") applyFilter(); }}
                       style={{ width: 52, padding: "2px 3px", borderRadius: 3, border: "1px solid #ccc", fontSize: 11 }} />
                   </div>
                 </div>
               ))}
               <button
                 type="button"
                 onClick={applyFilter}
                 style={{
                   padding: "4px 12px", borderRadius: 4, border: "1px solid #1565c0",
                   background: "#1565c0", color: "#fff", cursor: "pointer", fontSize: 11,
                   fontWeight: 700, alignSelf: "flex-end",
                 }}
                 title="Apply filter ranges to narrow candidates"
               >
                 Search
               </button>
                <button
                  type="button"
                  onClick={clearFilter}
                  style={{ padding: "3px 8px", borderRadius: 3, border: "1px solid #ccc", background: "#fff", cursor: "pointer", fontSize: 11, alignSelf: "flex-end" }}
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={saveFilter}
                  style={{
                    padding: "3px 8px", borderRadius: 3, fontSize: 11, fontWeight: 600,
                    border: filterSaveFlash === "saved" ? "1px solid #2e7d32" : "1px solid #ccc",
                    background: filterSaveFlash === "saved" ? "#e8f5e9" : "#fff",
                    color: filterSaveFlash === "saved" ? "#2e7d32" : "#555",
                    cursor: "pointer", alignSelf: "flex-end",
                  }}
                  title="Save current filter values to browser storage so you can reload them later"
                >
                  {filterSaveFlash === "saved" ? "Saved" : "Save"}
                </button>
                {hasSavedFilter && (
                  <button
                    type="button"
                    onClick={loadFilter}
                    style={{
                      padding: "3px 8px", borderRadius: 3, fontSize: 11, fontWeight: 600,
                      border: filterSaveFlash === "loaded" ? "1px solid #1565c0" : "1px solid #ccc",
                      background: filterSaveFlash === "loaded" ? "#e3f2fd" : "#f5f5f5",
                      color: filterSaveFlash === "loaded" ? "#1565c0" : "#555",
                      cursor: "pointer", alignSelf: "flex-end",
                    }}
                    title="Load previously saved filter values"
                  >
                    {filterSaveFlash === "loaded" ? "Loaded" : "Load"}
                  </button>
                )}
               {hasActiveFilter && (
                 <button
                   type="button"
                   onClick={toggleFilterPinned}
                   style={{
                     padding: "4px 10px", borderRadius: 4, fontSize: 11, fontWeight: 600,
                     border: filterPinned !== "off" ? "1px solid #e65100" : "1px solid #888",
                     background: filterPinned !== "off" ? "#fff3e0" : "#f5f5f5",
                     color: filterPinned !== "off" ? "#e65100" : "#555",
                     cursor: "pointer", alignSelf: "flex-end",
                   }}
                   title={filterPinned === "off"
                     ? "Sort matching rows to the top (▼ descending)"
                     : filterPinned === "desc"
                       ? "Matching rows at top. Click to sort matches to bottom (▲ ascending)."
                       : "Matching rows at bottom. Click to turn off match sorting."}
                 >
                   {filterPinned === "off" ? "↕ Sort matches" : filterPinned === "desc" ? "▼ Matches first" : "▲ Matches last"}
                 </button>
               )}
               <span style={{ color: "#888", alignSelf: "flex-end" }}>
                 {!hasActiveFilter
                   ? "All candidates shown"
                   : filterPinned === "desc"
                     ? `${matchedCount} sorted to top of ${sortedCandidates.length}`
                     : filterPinned === "asc"
                       ? `${matchedCount} sorted to bottom of ${sortedCandidates.length}`
                       : `${matchedCount} of ${sortedCandidates.length} match`}
               </span>
             </div>
           )}
         </div>
       )}

       {candidates.length === 0 ? (
          <div style={{ color: "#777", fontSize: 13 }}>
            No candidates yet. Click Generate.
          </div>
        ) : (
          <>
          {/* Ideal draw composition banner */}
          {idealDrawComp && (
            <div style={{
              fontSize: 12, color: "#333", background: "#f0f4ff", border: "1px solid #c5cae9",
              borderRadius: 5, padding: "6px 10px", marginBottom: 8, display: "flex", alignItems: "center", gap: 8,
              flexWrap: "wrap",
            }}>
              <b style={{ color: "#1565c0" }}>IDM target:</b>
              <span style={{ color: "#1e3a8a", fontWeight: 800 }}>{idmTargetSource}</span>
              {MONTHLY_BUCKET_LABELS.map((label, idx) => (
                <span key={label} style={{
                  background: idx === 0 ? "#f0f0f0" : "#e3f2fd",
                  border: idx === 0 ? "1px solid #ccc" : "1px solid #90caf9",
                  borderRadius: 3, padding: "1px 6px",
                  fontWeight: idealDrawComp[idx] > 0 ? 600 : 400,
                  color: idealDrawComp[idx] > 0 ? "#333" : "#aaa",
                }}>
                  {label}={idealDrawComp[idx]}
                </span>
              ))}
              <span style={{ color: "#888", marginLeft: 4 }}>
                ({idmTargetDescription}; draw {idealDrawComp.reduce((a: number, b: number) => a + b, 0)} numbers from these buckets. Descriptive alignment only, not a win forecast.)
              </span>
            </div>
          )}
          {stageIdealDrawState && stageIdealDrawComp && (
            <div style={{
              fontSize: 12, color: "#333", background: "#f4fbff", border: "1px solid #9fd3ee",
              borderRadius: 5, padding: "6px 10px", marginBottom: 8, display: "flex", alignItems: "center", gap: 8,
              flexWrap: "wrap",
            }}>
              <b style={{ color: "#0f5f8f" }}>Stage IDM target:</b>
              <span style={{ color: "#445", fontWeight: 600 }}>
                {stageIdealDrawState.workingMonthLabel} · draw {stageIdealDrawState.targetStageDrawCount} of a {stageIdealDrawState.expectedDrawCount}-draw month
              </span>
              <span style={{ color: "#667" }}>
                · {stageIdealDrawState.comparableMonthCount} comparable month{stageIdealDrawState.comparableMonthCount === 1 ? "" : "s"} · descriptive alignment only
              </span>
              {MONTHLY_BUCKET_LABELS.map((label, idx) => (
                <span key={`stage-${label}`} style={{
                  background: stageIdealDrawComp[idx] > 0 ? "#e0f2fe" : "#f3f4f6",
                  border: stageIdealDrawComp[idx] > 0 ? "1px solid #7dd3fc" : "1px solid #d1d5db",
                  borderRadius: 3, padding: "1px 6px",
                  fontWeight: stageIdealDrawComp[idx] > 0 ? 700 : 400,
                  color: stageIdealDrawComp[idx] > 0 ? "#0f172a" : "#9ca3af",
                }}>
                  {label}={stageIdealDrawComp[idx]}
                </span>
              ))}
            </div>
          )}
          <div style={{
            marginBottom: 10,
            padding: "8px 10px",
            background: "#f8f9ff",
            border: "1px solid #c5cae9",
            borderRadius: 5,
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-end" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 220, flex: "1 1 220px" }}>
                <label style={{ fontSize: 11, fontWeight: 600, color: "#333" }} htmlFor="candidate-main-search">
                  Main number search
                </label>
                <input
                  id="candidate-main-search"
                  type="text"
                  value={rangeFilter.mainNumbers}
                  placeholder="e.g. 4, 12, 28"
                  onChange={(e) => updateFilter("mainNumbers", e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") applyNumberSearch(); }}
                  style={{ padding: "5px 7px", borderRadius: 4, border: "1px solid #ccc", fontSize: 12 }}
                />
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 220, flex: "1 1 220px" }}>
                <label style={{ fontSize: 11, fontWeight: 600, color: "#333" }} htmlFor="candidate-supp-search">
                  Supp number search
                </label>
                <input
                  id="candidate-supp-search"
                  type="text"
                  value={rangeFilter.suppNumbers}
                  placeholder="e.g. 7, 18"
                  onChange={(e) => updateFilter("suppNumbers", e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") applyNumberSearch(); }}
                  style={{ padding: "5px 7px", borderRadius: 4, border: "1px solid #ccc", fontSize: 12 }}
                />
              </div>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-end" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 220, flex: "1 1 220px" }}>
                <label style={{ fontSize: 11, fontWeight: 600, color: "#333" }} htmlFor="candidate-single-digit-search">
                  Single-digit search
                </label>
                <input
                  id="candidate-single-digit-search"
                  type="text"
                  value={rangeFilter.singleDigitNumbers}
                  placeholder="e.g. 4, 7, 9"
                  onChange={(e) => updateFilter("singleDigitNumbers", e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") applyNumberSearch(); }}
                  style={{ padding: "5px 7px", borderRadius: 4, border: "1px solid #ccc", fontSize: 12 }}
                />
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 220, flex: "1 1 220px" }}>
                <label style={{ fontSize: 11, fontWeight: 600, color: "#333" }} htmlFor="candidate-two-digit-search">
                  Two-digit search
                </label>
                <input
                  id="candidate-two-digit-search"
                  type="text"
                  value={rangeFilter.twoDigitNumbers}
                  placeholder="e.g. 11, 20, 42"
                  onChange={(e) => updateFilter("twoDigitNumbers", e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") applyNumberSearch(); }}
                  style={{ padding: "5px 7px", borderRadius: 4, border: "1px solid #ccc", fontSize: 12 }}
                />
              </div>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-end" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                <span style={{ fontSize: 11, fontWeight: 600, color: "#333" }}>Match mode</span>
                <div style={{ display: "inline-flex", border: "1px solid #c5cae9", borderRadius: 4, overflow: "hidden" }}>
                  {(["all", "any"] as const).map((mode) => {
                    const active = draftNumberSearchMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => updateFilter("numberSearchMode", mode)}
                        style={{
                          padding: "5px 10px",
                          border: "none",
                          borderRight: mode === "all" ? "1px solid #c5cae9" : "none",
                          background: active ? "#1565c0" : "#fff",
                          color: active ? "#fff" : "#555",
                          cursor: "pointer",
                          fontSize: 12,
                          fontWeight: active ? 700 : 500,
                        }}
                        title={mode === "all"
                          ? "Candidate must include all entered numbers in each populated section"
                          : "Candidate may include any entered number in each populated section"}
                      >
                        {mode === "all" ? "Match all" : "Match any"}
                      </button>
                    );
                  })}
                </div>
              </div>
              <button
                type="button"
                onClick={applyNumberSearch}
                disabled={draftNumberSearchErrors.length > 0}
                style={{
                  padding: "5px 12px",
                  borderRadius: 4,
                  border: draftNumberSearchErrors.length > 0 ? "1px solid #bdbdbd" : "1px solid #1565c0",
                  background: draftNumberSearchErrors.length > 0 ? "#eeeeee" : "#1565c0",
                  color: draftNumberSearchErrors.length > 0 ? "#888" : "#fff",
                  cursor: draftNumberSearchErrors.length > 0 ? "not-allowed" : "pointer",
                  fontSize: 12,
                  fontWeight: 700,
                }}
                title="Apply main, supp, single-digit, and two-digit search to the generated candidates table"
              >
                Search numbers
              </button>
              <button
                type="button"
                onClick={clearNumberSearch}
                style={{
                  padding: "5px 10px",
                  borderRadius: 4,
                  border: "1px solid #ccc",
                  background: "#fff",
                  color: "#555",
                  cursor: "pointer",
                  fontSize: 12,
                }}
              >
                Clear search
              </button>
              <span style={{ fontSize: 11, color: hasCommittedNumberSearch ? "#1565c0" : "#777", fontWeight: hasCommittedNumberSearch ? 600 : 400, alignSelf: "center" }}>
                {hasCommittedNumberSearch
                  ? `${matchedCount} of ${sortedCandidates.length} match the current ${committedNumberSearchMode === "any" ? "match-any" : "match-all"} number search`
                  : "Enter comma- or space-separated main, supp, single-digit, and/or two-digit numbers, then choose match all or match any."}
              </span>
            </div>
            {hasCommittedNumberSearch && (
              <span style={{ fontSize: 11, color: "#6a1b9a", fontWeight: 600 }}>
                Matched numbers in candidate rows are marked with a purple dashed search accent.
              </span>
            )}
            {draftNumberSearchErrors.length > 0 && (
              <div style={{ width: "100%", fontSize: 11, color: "#c62828", fontWeight: 600 }}>
                Invalid search values: {draftNumberSearchErrors.join(", ")} (Main/Supp: 1–45, Single digit: 1–9, Two digit: 10–45)
              </div>
            )}
          </div>
          {shouldVirtualise && (
            <div style={{ fontSize: 11, color: "#888", marginBottom: 4 }}>
              Showing rows {startIdx + 1}–{endIdx} of {totalRows}
              {filterPinned !== "off" && hasActiveFilter && (
                <span style={{ color: "#e65100", fontWeight: 600, marginLeft: 8 }}>
                  {filterPinned === "desc" ? "▼" : "▲"} {matchedCount} matches {filterPinned === "desc" ? "first" : "last"}
                </span>
              )}
            </div>
          )}
          <CandidateColourKey />
          <div
            ref={scrollContainerRef}
            data-testid="generated-candidates-scroll"
            onScroll={handleTableScroll}
            style={{
              maxHeight: shouldVirtualise ? 600 : undefined,
              overflowY: shouldVirtualise ? "auto" : undefined,
              overflowX: "auto",
              position: "relative",
            }}
          >
          <table className="generated-candidates-table" style={tbl}>
            <thead>
               <tr style={{ background: "#fafafa" }}>
                 <th style={{ ...candidateTh, width: 142 }}>Main (6)</th>
                 <th style={candidateTh}>Supp (2)</th>
                 <th style={candidateTh}>Manual (M/S)</th>
                 <th style={{ ...candidateTh, ...sortableStyle }} onClick={() => toggleSort("prize")}>Prize{sortIndicator("prize")}</th>
                 <th
                   style={{ ...candidateTh, ...sortableStyle }}
                   onClick={() => toggleSort("oddEven")}
                   title="Odd/even split of all 8 candidate numbers (mains + supps), which is the unit the odd/even quotas use. A standard entry plays only the 6 mains, so the line bought can have a different split."
                 >Odd/Even (8){sortIndicator("oddEven")}</th>
                 {renderMetricHeader("terminalShape", "Terminal shape", <>
                   Terminal Repetition Shapes use all 6 mains + 2 supps. Each value is a terminal-family count, largest first.
                   {" "}For example, 2+2+1+1+1+1 means two families occur twice and four occur once.
                   {" "}This shows the actual candidate shape even when shape quotas are Off; it is not a score.
                 </>, "Terminal Repetition Shapes", true)}
                 {renderMetricHeader("terminalRuns", "Terminal runs", <>
                   Terminal Run Quotas: all separate exact maximal runs across the 6 mains + 2 supps are shown, including wraparound such as 9-0-1.
                   {" "}2-3-4-5 is one run, not overlapping 2-3-4 and 3-4-5 runs. None means no adjacent terminal digits.
                   {" "}An asterisk (*) marks the run assigned for quota credit when this row was generated; unmarked runs are present but have no recorded allocation.
                   {" "}Runs remain visible when rules are Off. Sorting groups the actual runs, not predictive strength.
                 </>, "Terminal Run Quotas", true)}
                 <th style={{ ...candidateTh, ...sortableStyle }} onClick={() => toggleSort("recentHits")}>RecentHits{sortIndicator("recentHits")}</th>
                 <th
                   style={{ ...candidateTh, ...sortableStyle }}
                   onClick={() => toggleSort("previousNeighbourHits")}
                   title="How many of the six numbers this entry plays are ±1 or ±2 from one of the latest draw's eight numbers. The cloud is built from all eight drawn numbers; only the counted side is the played six, because a neighbour in an unplayed supplementary slot is not on the line you buy. Observe-only diagnostic; generation can separately require user-selected ±1/±2 targets."
                 >
                   Prev±2 of 6{sortIndicator("previousNeighbourHits")}
                 </th>
                 <th
                   style={{ ...candidateTh, ...sortableStyle }}
                   onClick={() => toggleSort("previousNeighbourDuplicateHits")}
                   title="Of the six numbers this entry plays, how many are ±1/±2 neighbour targets from more than one latest-draw source/offset."
                 >
                   Dup±2{sortIndicator("previousNeighbourDuplicateHits")}
                 </th>
                 <th
                   style={{ ...candidateTh, ...sortableStyle }}
                   onClick={() => toggleSort("previousNeighbourDirectionalHits")}
                   title="Directional fingerprint of the six played numbers as -2/-1/+1/+2 counts. One number can count in more than one direction."
                 >
                   Dir±2{sortIndicator("previousNeighbourDirectionalHits")}
                 </th>
                 <th style={{ ...candidateTh, ...sortableStyle }} onClick={() => toggleSort("b0x")}>0x{sortIndicator("b0x")}</th>
                 <th style={{ ...candidateTh, ...sortableStyle }} onClick={() => toggleSort("b1x")}>1x{sortIndicator("b1x")}</th>
                 <th style={{ ...candidateTh, ...sortableStyle }} onClick={() => toggleSort("b2x")}>2x{sortIndicator("b2x")}</th>
                 <th style={{ ...candidateTh, ...sortableStyle }} onClick={() => toggleSort("b3x")}>3x{sortIndicator("b3x")}</th>
                 <th style={{ ...candidateTh, ...sortableStyle }} onClick={() => toggleSort("b4x")}>4x{sortIndicator("b4x")}</th>
                 <th style={{ ...candidateTh, ...sortableStyle }} onClick={() => toggleSort("b5x")}>5x{sortIndicator("b5x")}</th>
                 <th style={{ ...candidateTh, ...sortableStyle }} onClick={() => toggleSort("b6x")}>6x{sortIndicator("b6x")}</th>
                 <th style={{ ...candidateTh, ...sortableStyle }} onClick={() => toggleSort("b7x")}>7x{sortIndicator("b7x")}</th>
                 <th style={{ ...candidateTh, ...sortableStyle }} onClick={() => toggleSort("b8x")}>8x+{sortIndicator("b8x")}</th>
                 {renderMetricHeader("conv", "Conv", "Convergence measures how much this candidate moves the month's distribution toward (+) or away from (-) the Monthly Draws Summary target. Direction is informational only and is not a prize-winning prediction.")}
                 {renderMetricHeader("stageIdm", "Stage IDM", "Stage IDM measures how closely this candidate's bucket composition matches the next draw-stage target from comparable same-size months. It is descriptive alignment, not a probability.")}
                 <th style={candidateTh}>Actions</th>
              </tr>
           </thead>
            <tbody>
              {shouldVirtualise && topPad > 0 && (
                <tr style={{ height: topPad }} aria-hidden="true"><td colSpan={GENERATED_CANDIDATE_VISIBLE_COLUMN_COUNT} /></tr>
              )}
              {visibleCandidates.map(({ c, origIdx, matched: isMatched }, sliceIdx) => {
                const i = origIdx;
                const isDimmed = filterPinned !== "off" && !isMatched;
                const isSelRow = i === selectedCandidateIdx;
                const nums: number[] = [...c.main, ...c.supp];
                const selHits = c.selHits ?? nums.filter((n: number) => hitSet.has(n)).length;
                const recentHits = c.recentHits ?? nums.filter((n: number) => recentSet.has(n)).length;
                const previousNeighbourHits = c.previousNeighbourHits;
                const previousNeighbourDuplicateHits = c.previousNeighbourDuplicateHits;
                const previousNeighbourDirectionalHits = c.previousNeighbourDirectionalHits;
                const previousNeighbourDirectionalPattern = c.previousNeighbourDirectionalPattern;
                const odd = nums.filter((n: number) => n % 2 === 1).length;
                const even = nums.length - odd;
                const terminalComposition = terminalCompositions[i];
                // Prize hits come from the six played numbers, matching the division label.
                // The candidate's supp slots are not part of a standard entry.
                const manualMainHits = c.main.filter((n: number) => manualMainSet.has(n)).length;
                const manualSuppHits = c.main.filter((n: number) => manualSuppSet.has(n)).length;
                const prizeLabel = computePrizeDivision(c.main, manualMainSet, manualSuppSet);
                // The row fill carries one fact only: how many of the user's selected or
                // forced numbers this candidate holds. Until 2026-12-28 the clicked row and
                // the best convergence score also competed for the fill and lost to it, so a
                // blue row could silently be the clicked row, or the best score, with no way
                // to tell. Those two now have cues of their own below.
                const shade = selHits
                  ? `rgba(25,118,210,${0.08 + 0.3 * (selHits / 8)})`
                  : undefined;
                 const isActiveSim = simSourceKind === "candidate" && activeSimCandidateIdx === i;
                 const bucketCounts = getMonthlyBucketCounts(nums);
                 const convScore = convergenceScores[i];
                 const isBestConv = convScore !== null && bestConvergence !== null && convScore === bestConvergence && convScore > 0;
                 const stageIdmScore = stageIdmScores[i];
                 const isBestStageIdm = stageIdmScore !== null && bestStageIdm !== null && stageIdmScore === bestStageIdm && stageIdmScore > 0;
                 const effectiveShade = isDimmed ? "#f0eded" : shade;
                 // Best convergence is always the green outline now, whether or not the row
                 // is blue, rather than changing from fill to outline depending on the blue.
                 const outlineColor = isBestConv ? "#2e7d32" : undefined;
                 // The clicked row is marked on its edge, where nothing else is competing.
                 const edgeMarker = isDimmed ? "3px solid #ccc" : isSelRow ? "4px solid #f9a825" : undefined;
                 // Insert a visual separator row at the boundary between matched and unmatched
                 const prevSliceIdx = sliceIdx - 1;
                 const prevItem = prevSliceIdx >= 0 ? visibleCandidates[prevSliceIdx] : null;
                 // Show separator at the boundary between matched/unmatched groups
                 const showSeparator = filterPinned !== "off" && prevItem != null && prevItem.matched !== isMatched;
                 return (
                   <React.Fragment key={i}>
                   {showSeparator && (
                     <tr aria-hidden="true">
                       <td colSpan={GENERATED_CANDIDATE_VISIBLE_COLUMN_COUNT} style={{ padding: 0, border: "none" }}>
                         <div style={{
                           height: 4,
                           background: "linear-gradient(90deg, #e65100 0%, #ff9800 50%, #e65100 100%)",
                           boxShadow: "0 2px 6px rgba(230,81,0,0.35)",
                           margin: "2px 0",
                         }} />
                         <div style={{
                           fontSize: 10, color: "#e65100", fontWeight: 700,
                           textAlign: "center", padding: "1px 0",
                           background: "#fff3e0",
                         }}>
                           {filterPinned === "desc"
                             ? `▼ ${filteredCandidates.length - matchedCount} non-matching rows below ▼`
                             : `▲ ${matchedCount} matching rows below ▲`}
                         </div>
                       </td>
                     </tr>
                   )}
                   <tr
                     data-generated-position={i + 1}
                     style={{
                       background: effectiveShade,
                       cursor: "pointer",
                       transition: "background 0.12s",
                       outline: outlineColor && !isDimmed ? `2px solid ${outlineColor}` : undefined,
                       opacity: isDimmed ? 0.38 : undefined,
                       borderLeft: edgeMarker,
                     }}
                     data-row-selected={isSelRow ? "true" : undefined}
                     data-row-best-convergence={isBestConv ? "true" : undefined}
                     onClick={() => onSelectCandidate(i)}
                     title={`#${i + 1}${isSelRow ? " • Selected row" : ""}${isBestConv ? " • Best convergence" : ""} SelHits=${selHits} RecentHits=${recentHits}${previousNeighbourHits !== undefined ? ` Prev±2=${previousNeighbourHits}` : ""}${previousNeighbourDuplicateHits !== undefined ? ` Dup±2=${previousNeighbourDuplicateHits}` : ""}${previousNeighbourDirectionalPattern ? ` Dir±2=${previousNeighbourDirectionalPattern}` : previousNeighbourDirectionalHits !== undefined ? ` Dir±2=${previousNeighbourDirectionalHits}` : ""}${convScore !== null ? ` Conv=${convScore.toFixed(1)}` : ""}${stageIdmScore !== null ? ` StageIDM=${(stageIdmScore * 100).toFixed(1)}%` : ""}`}
                  >
                    <td style={candidateMainTd}>{c.main.map((n: number) => renderNumber(
                      n,
                      isActiveSim ? "main" : undefined,
                      hasCommittedNumberSearch && (
                        committedMainSearchSet.has(n)
                        || (n < 10 && committedSingleDigitSearchSet.has(n))
                        || (n >= 10 && committedTwoDigitSearchSet.has(n))
                      ),
                      true,
                    ))}</td>
                    <td style={candidateSuppTd}>{c.supp.map((n: number) => renderNumber(
                      n,
                      isActiveSim ? "supp" : undefined,
                      hasCommittedNumberSearch && (
                        committedSuppSearchSet.has(n)
                        || (n < 10 && committedSingleDigitSearchSet.has(n))
                        || (n >= 10 && committedTwoDigitSearchSet.has(n))
                      ),
                      true,
                    ))}</td>
                   <td
                     style={manualTd}
                     title="Prize hits from this candidate's six played numbers: red = winning main hits, green = winning supplementary hits. A standard entry is six numbers, so the supp slots are not counted."
                   >
                     {renderDots(manualMainHits, "#c62828", "#999", "Manual main hits from the six played numbers")}
                     <span style={{ color: "#bbb", padding: "0 2px" }}>/</span>
                     {renderDots(manualSuppHits, "#2e7d32", "#999", "Manual supp hits from the six played numbers")}
                   </td>
                    <td style={candidateTdCenter}>{prizeLabel}</td>
                    <td style={candidateTdCenter}>{`${odd}:${even}`}</td>
                    <td style={candidateTerminalTd} data-terminal-shape={terminalComposition.shape ?? ""}>
                      {terminalComposition.shape ?? "—"}
                    </td>
                    <td style={candidateTerminalTd} data-terminal-runs={terminalComposition.runs.join(" | ")}>
                      {terminalComposition.shape ? (terminalComposition.runs.length ? terminalComposition.runs.map((run, index) => (
                        <React.Fragment key={run}>
                          {index > 0 && " · "}
                          <span
                            aria-label={run === terminalComposition.assignedRun ? `${run}, assigned quota` : run}
                            style={{ fontWeight: run === terminalComposition.assignedRun ? 700 : undefined }}
                          >{run}{run === terminalComposition.assignedRun ? "*" : ""}</span>
                        </React.Fragment>
                      )) : "None") : "—"}
                    </td>
                   <td style={candidateTdCenter}>{recentHits}</td>
                   <td style={candidateTdCenter} title="Played numbers that are ±1 or ±2 from one of the latest draw's eight numbers">{previousNeighbourHits ?? "—"}</td>
                   <td style={candidateTdCenter} title="Played numbers that are ±1/±2 neighbour targets from more than one latest-draw source or offset">{previousNeighbourDuplicateHits ?? "—"}</td>
                   <td style={candidateTdCenter} title={previousNeighbourDirectionalPattern ? `Directional fingerprint of the played six: ${previousNeighbourDirectionalPattern}` : "Directional fingerprint of the played six as -2/-1/+1/+2 counts"}>
                     {previousNeighbourDirectionalPattern
                       ? previousNeighbourDirectionalPattern.replace(/-2:|-1:|\+1:|\+2:/g, "").replace(/\s+/g, "/")
                       : "—"}
                   </td>
                   <td style={candidateTdCenter}>{bucketCounts ? bucketCounts.undrawn : "—"}</td>
                   <td style={candidateTdCenter}>{bucketCounts ? bucketCounts.times1 : "—"}</td>
                   <td style={candidateTdCenter}>{bucketCounts ? bucketCounts.times2 : "—"}</td>
                   <td style={candidateTdCenter}>{bucketCounts ? bucketCounts.times3 : "—"}</td>
                   <td style={candidateTdCenter}>{bucketCounts ? bucketCounts.times4 : "—"}</td>
                   <td style={candidateTdCenter}>{bucketCounts ? bucketCounts.times5 : "—"}</td>
                   <td style={candidateTdCenter}>{bucketCounts ? bucketCounts.times6 : "—"}</td>
                   <td style={candidateTdCenter}>{bucketCounts ? bucketCounts.times7 : "—"}</td>
                    <td style={candidateTdCenter}>{bucketCounts ? bucketCounts.times8 : "—"}</td>
                    <td style={{
                      ...candidateTdCenter,
                      fontWeight: isBestConv ? 700 : undefined,
                      color: convScore !== null ? (convScore > 0 ? "#2e7d32" : convScore < 0 ? "#c62828" : undefined) : undefined,
                    }}>
                      {convScore !== null ? (isBestConv ? `Top ${convScore.toFixed(1)}` : convScore.toFixed(1)) : "—"}
                    </td>
                    <td style={{
                      ...candidateTdCenter,
                      fontWeight: isBestStageIdm ? 700 : undefined,
                      color: stageIdmScore !== null ? (stageIdmScore >= 0.875 ? "#0f5f8f" : stageIdmScore >= 0.5 ? "#2e7d32" : "#888") : undefined,
                      background: isBestStageIdm ? "rgba(14,165,233,0.12)" : undefined,
                    }}
                    title={stageIdmScore !== null ? `Stage IDM ${(stageIdmScore * 100).toFixed(1)}% — next-stage bucket alignment only` : "Stage IDM unavailable"}
                    >
                      {stageIdmScore !== null ? (isBestStageIdm ? `Top ${(stageIdmScore * 100).toFixed(1)}%` : `${(stageIdmScore * 100).toFixed(1)}%`) : "—"}
                    </td>
                     <td style={actionTd}>
                      <div style={actionButtonGroup}>
                        <SimulateButton
                          pressed={isActiveSim}
                          subject={`generated candidate ${i + 1}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSimulateCandidate?.(i);
                          }}
                        />
                        {onKeepCandidate && (
                          <button
                            type="button"
                            aria-label={`Keep generated candidate ${i + 1} in Portfolio Compression and Paste-Weighted rows`}
                            title="Append this generated row to Portfolio Compression and Paste-Weighted Candidate Generator. Existing rows are preserved until Clear is pressed."
                            onClick={(e) => {
                              e.stopPropagation();
                              handleKeepCandidate(i);
                            }}
                            style={{
                              ...simBtn,
                              border: lastKeptCandidateIdx === i ? "1px solid #166534" : "1px solid #bbf7d0",
                              background: lastKeptCandidateIdx === i ? "#dcfce7" : "#f0fdf4",
                              color: "#166534",
                              fontWeight: 800,
                            }}
                          >
                            {lastKeptCandidateIdx === i ? "Kept" : "Keep"}
                          </button>
                        )}
                      </div>
                    </td>
                 </tr>
                 </React.Fragment>
               );
             })}
              {shouldVirtualise && bottomPad > 0 && (
                <tr style={{ height: bottomPad }} aria-hidden="true"><td colSpan={GENERATED_CANDIDATE_VISIBLE_COLUMN_COUNT} /></tr>
              )}
           </tbody>
          </table>
          </div>
           </>
         )}

        {/* ── Historical Prize Backtest ── */}
        {historyForOGA && historyForOGA.length > 0 && (
          <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid #e8e8e8" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => setShowHistoricalBacktest((p) => !p)}
                style={{
                  padding: "4px 10px", borderRadius: 4, fontSize: 11, fontWeight: 600,
                  border: showHistoricalBacktest ? "1px solid #f9a825" : "1px solid #ccc",
                  background: showHistoricalBacktest ? "#fff8e1" : "#f5f5f5",
                  color: showHistoricalBacktest ? "#7b5800" : "#555",
                  cursor: "pointer",
                }}
                title="For each historical draw, check if the manual prize-check candidate would have qualified for a prize if played for that draw"
              >
                Historical Prize Backtest {showHistoricalBacktest ? "▲" : "▼"}
              </button>
              {manualSimSelected.length < 8 ? (
                <span style={{ fontSize: 11, color: "#999" }}>Select 8 numbers in Manual Prize Check to run backtest</span>
              ) : backtestOverallSummary.totalInstances > 0 ? (
                <span style={{ fontSize: 11, color: "#7b5800", fontWeight: 600 }}>
                  {backtestOverallSummary.drawsWithAnyPrize}/{historicalBacktest.length} draws — manual candidate won a prize
                </span>
              ) : (
                <span style={{ fontSize: 11, color: "#999" }}>manual candidate never won a prize in any historical draw</span>
              )}
            </div>

            {showHistoricalBacktest && (
              <div style={{
                marginTop: 8, padding: "10px 12px",
                background: "#fffde7", border: "1px solid #f9a825", borderRadius: 6,
              }}>
                {/* Window selector */}
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8, flexWrap: "wrap", fontSize: 11 }}>
                  <span style={{ fontWeight: 600 }}>Show last:</span>
                  {([10, 20, 50, 100, 200, "all"] as (number | "all")[]).map((v) => (
                    <button
                      key={String(v)}
                      type="button"
                      onClick={() => setBacktestWindow(v)}
                      style={{
                        padding: "2px 8px", borderRadius: 3, fontSize: 11,
                        border: backtestWindow === v ? "1px solid #f9a825" : "1px solid #ccc",
                        background: backtestWindow === v ? "#fff8e1" : "#fff",
                        fontWeight: backtestWindow === v ? 700 : 400,
                        cursor: "pointer",
                      }}
                    >
                      {v === "all" ? "All" : v}
                    </button>
                  ))}
                  <span style={{ color: "#888" }}>draws (newest first) — {historicalBacktest.length} total</span>
                </div>

                {/* Aggregate summary badges */}
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 10, fontSize: 12 }}>
                  <span style={{ fontWeight: 600 }}>Prize breakdown (all draws):</span>
                  {backtestOverallSummary.totalInstances === 0
                    ? <span style={{ color: "#999" }}>Manual candidate never qualified in any historical draw</span>
                    : (["Div1","Div2","Div3","Div4","Div5","Div6"] as const).map((div) => {
                        const cnt = backtestOverallSummary.overall[div] ?? 0;
                        if (!cnt) return null;
                        const [bg, border, color] = div === "Div1"
                          ? ["rgba(142,36,170,0.12)", "#7b1fa2", "#7b1fa2"]
                          : div === "Div2"
                          ? ["rgba(198,40,40,0.12)", "#c62828", "#c62828"]
                          : div === "Div3"
                          ? ["rgba(230,81,0,0.10)", "#e65100", "#e65100"]
                          : div === "Div4"
                          ? ["rgba(21,101,192,0.10)", "#1565c0", "#1565c0"]
                          : div === "Div5"
                          ? ["rgba(46,125,50,0.10)", "#2e7d32", "#2e7d32"]
                          : ["rgba(106,27,154,0.10)", "#6a1b9a", "#6a1b9a"];
                        return (
                          <span key={div} style={{
                            padding: "1px 8px", borderRadius: 10, fontWeight: 700, fontSize: 11,
                            background: bg, border: `1px solid ${border}`, color,
                          }}>
                            {div}: {cnt}
                          </span>
                        );
                      })
                  }
                </div>

                {/* Draw-by-draw table */}
                <div style={{ overflowY: "auto", maxHeight: 360, border: "1px solid #f0e0a0", borderRadius: 4 }}>
                  <table style={{ ...tbl, fontSize: 11 }}>
                    <thead>
                      <tr style={{ background: "#fff8e1" }}>
                        {[
                          { label: "Date",        style: { ...th, position: "sticky" as const, top: 0, background: "#fff8e1", whiteSpace: "nowrap" as const } },
                          { label: "Winning Main", style: { ...mainTh, position: "sticky" as const, top: 0, background: "#fff8e1" } },
                          { label: "Supp",         style: { ...th, position: "sticky" as const, top: 0, background: "#fff8e1" } },
                          { label: "Div1",         style: { ...th, position: "sticky" as const, top: 0, background: "#fff8e1", color: "#7b1fa2" } },
                          { label: "Div2",         style: { ...th, position: "sticky" as const, top: 0, background: "#fff8e1", color: "#c62828" } },
                          { label: "Div3",         style: { ...th, position: "sticky" as const, top: 0, background: "#fff8e1", color: "#e65100" } },
                          { label: "Div4",         style: { ...th, position: "sticky" as const, top: 0, background: "#fff8e1", color: "#1565c0" } },
                          { label: "Div5",         style: { ...th, position: "sticky" as const, top: 0, background: "#fff8e1", color: "#2e7d32" } },
                          { label: "Div6",         style: { ...th, position: "sticky" as const, top: 0, background: "#fff8e1", color: "#6a1b9a" } },
                           { label: "Total",        style: { ...th, position: "sticky" as const, top: 0, background: "#fff8e1" } },
                        ].map(({ label, style }) => <th key={label} style={style}>{label}</th>)}
                        {onSimulateNumbers && (
                          <th style={{ ...th, position: "sticky", top: 0, background: "#fff8e1" }}>Load Draw</th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {(backtestWindow === "all"
                        ? historicalBacktest
                        : historicalBacktest.slice(0, backtestWindow as number)
                      ).map(({ draw, tally, total, qualifying }, rowIdx) => {
                        const hasPrize = total > 0;
                        const isExpanded = expandedBacktestRow === rowIdx;
                        const colCount = 10 + (onSimulateNumbers ? 1 : 0);
                        const divColors: Record<string, string> = {
                          Div1: "#7b1fa2", Div2: "#c62828", Div3: "#e65100",
                          Div4: "#1565c0", Div5: "#2e7d32", Div6: "#6a1b9a",
                        };
                        return (
                          <React.Fragment key={`bt-${rowIdx}`}>
                            <tr style={{ background: hasPrize ? "rgba(255,193,7,0.09)" : undefined }}>
                              <td style={{ ...tdCenter, whiteSpace: "nowrap", fontSize: 10 }}>{draw.date}</td>
                              <td style={mainTd}>{draw.main.map((n) => renderNumber(n))}</td>
                              <td style={{ ...tdCenter, fontSize: 10 }}>{draw.supp.join(" · ")}</td>
                              {(["Div1","Div2","Div3","Div4","Div5","Div6"] as const).map((div) => {
                                const cnt = tally[div] ?? 0;
                                return (
                                  <td key={div} style={{
                                    ...tdCenter,
                                    fontWeight: cnt > 0 ? 700 : undefined,
                                    color: cnt > 0 ? "#1565c0" : "#ddd",
                                  }}>
                                    {cnt > 0 ? cnt : "·"}
                                  </td>
                                );
                              })}
                              {/* Won — shows best division or "—", clickable to expand match detail */}
                              <td
                                style={{
                                  ...tdCenter,
                                  fontWeight: hasPrize ? 700 : undefined,
                                  color: hasPrize ? (isExpanded ? "#b8860b" : "#1565c0") : "#ccc",
                                  cursor: hasPrize ? "pointer" : undefined,
                                  textDecoration: hasPrize ? "underline dotted" : undefined,
                                  userSelect: "none",
                                }}
                                title={hasPrize ? (isExpanded ? "Collapse match detail" : `Manual candidate won ${qualifying[0]?.div} — click to see match`) : undefined}
                                onClick={() => hasPrize && setExpandedBacktestRow(isExpanded ? null : rowIdx)}
                              >
                                {hasPrize ? `${isExpanded ? "▲" : "▼"} ${qualifying[0]?.div ?? "Win"}` : "—"}
                              </td>
                              {onSimulateNumbers && (
                                <td style={tdCenter}>
                                  <button
                                    type="button"
                                    onClick={() => onSimulateNumbers([...draw.main, ...draw.supp])}
                                    style={{ ...simBtn, fontSize: 10, padding: "2px 6px" }}
                                    title={`Load ${draw.date} winning numbers into Manual Prize Check`}
                                  >
                                    Load Draw
                                  </button>
                                </td>
                              )}
                            </tr>

                            {/* Expandable qualifying-candidates detail row */}
                            {isExpanded && hasPrize && (
                              <tr>
                                <td
                                  colSpan={colCount}
                                  style={{
                                    padding: "8px 12px",
                                    background: "#fffbea",
                                    borderBottom: "2px solid #f9a825",
                                  }}
                                >
                                  {(() => {
                                    const winDiv = qualifying[0]?.div ?? "—";
                                    const divColor = (divColors as Record<string, string>)[winDiv] ?? "#555";
                                    const manualNumbers = manualSimSelected.slice(0, 8);
                                    const drawMainSet = new Set(draw.main);
                                    const drawSuppSet = new Set(draw.supp);
                                    const mainHits = manualNumbers.filter((n) => drawMainSet.has(n));
                                    const suppHits = manualNumbers.filter((n) => drawSuppSet.has(n));
                                    const misses = manualNumbers.filter((n) => !drawMainSet.has(n) && !drawSuppSet.has(n));
                                    return (
                                      <div style={{ fontSize: 11 }}>
                                        <span style={{ fontWeight: 700, color: "#7b5800", marginRight: 10 }}>
                                          Manual candidate matched {draw.date}:
                                        </span>
                                        <span style={{
                                          padding: "1px 8px", borderRadius: 10,
                                          background: divColor, color: "#fff",
                                          fontWeight: 700, fontSize: 11, marginRight: 10,
                                        }}>{winDiv}</span>
                                        <span style={{ color: "#555" }}>
                                          Prize main hits:{" "}
                                          {mainHits.map((n, i) => (
                                            <span key={i} style={{ fontWeight: 700, color: "#1565c0", marginRight: 3 }}>{n}</span>
                                          ))}
                                          {!mainHits.length && <span style={{ color: "#bbb", marginRight: 3 }}>none</span>}
                                          {" | Prize supp hits: "}
                                          {suppHits.map((n, i) => (
                                            <span key={i} style={{ fontWeight: 700, color: "#6a1b9a", marginRight: 3 }}>{n}</span>
                                          ))}
                                          {!suppHits.length && <span style={{ color: "#bbb", marginRight: 3 }}>none</span>}
                                          {" | Misses: "}
                                          {misses.map((n, i) => (
                                            <span key={i} style={{ color: "#bbb", marginRight: 3 }}>{n}</span>
                                          ))}
                                          {!misses.length && <span style={{ color: "#bbb" }}>none</span>}
                                        </span>
                                      </div>
                                    );
                                  })()}
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

         <ManualSim
          manualSimSelected={manualSimSelected}
          toggleManualPick={toggleManualPick}
          onClearNumbers={clearManualPrizeCheck}
          followUserSelected={manualPrizeCheckFollowsUserSelected}
          onFollowUserSelectedChange={setManualPrizeCheckFollowsUserSelected}
          syncedUserSelectedNumbers={syncedManualPrizeCheckNumbers}
          manualNextDrawDate={manualNextDrawDate}
          manualSaveDisabledReason={manualSaveDisabledReason}
          isSavingManualAsNextDraw={isSavingManualAsNextDraw}
          onSaveManualAsNextDraw={onSaveManualAsNextDraw}
          numberToBucket={numberToBucket}
          currentDist={currentDist}
          targetDist={targetDist}
        />

       {/* Exhaustive from selected numbers */}
       <div style={exPanel}>
         <div style={{ fontWeight: 600, marginBottom: 6 }}>Exhaustive from selected numbers</div>
         <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", fontSize: 12 }}>
           <label>
             <input type="radio" value="user" checked={exSource === "user"} onChange={() => setExSource("user")} /> User Selected
           </label>
           <label>
             <input type="radio" value="manual" checked={exSource === "manual"} onChange={() => setExSource("manual")} /> Manual Check (8)
           </label>
           <label>
             <input type="radio" value="custom" checked={exSource === "custom"} onChange={() => setExSource("custom")} /> Custom
           </label>
           <label>
             Cap
             <input type="number" min={1} value={exCap} onChange={(e) => setExCap(Math.max(1, Number(e.target.value) || 1))} style={{ width: 80, marginLeft: 6 }} />
           </label>
           <label>
             Page size
             <input type="number" min={10} max={500} value={exPageSize} onChange={(e) => setExPageSize(Math.max(10, Math.min(500, Number(e.target.value) || 10)))} style={{ width: 70, marginLeft: 6 }} />
           </label>
           <HigButton variant="primary" onClick={handleExhaustiveGenerate} disabled={!poolHasEnough}>
             {poolHasEnough ? "Generate exhaustive" : `Need at least 8 numbers (have ${exhaustivePool.length})`}
           </HigButton>
         </div>
         {exSource === "custom" && (
           <div style={{ marginTop: 8 }}>
             <input
               type="text"
               value={exCustomInput}
               onChange={(e) => setExCustomInput(e.target.value)}
               placeholder="Comma or space separated numbers"
               style={{ width: "100%", padding: 6 }}
             />
           </div>
         )}
         <div style={{ marginTop: 8, fontSize: 12, color: "#555" }}>
           Pool: {exhaustivePool.length} numbers → combos: {totalCombosEstimate.toLocaleString()} {exCapped ? (exEndingPriority ? "(capped subset prioritises selected endings)" : "(showing capped subset)") : ""}
         </div>
         {exCombos.length > 0 && (
           <div style={{ marginTop: 8 }}>
             <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
               <span>
                 Showing {exPage * exPageSize + 1} – {Math.min((exPage + 1) * exPageSize, exCombos.length)} of {exCombos.length}
               </span>
               <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                 <button
                   type="button"
                   onClick={() => setExPage(0)}
                   disabled={exPage === 0}
                   style={simBtn}
                 >
                   First
                 </button>
                 <button
                   type="button"
                   onClick={() => setExPage(Math.max(0, exPage - 1))}
                   disabled={exPage === 0}
                   style={simBtn}
                 >
                   Prev
                 </button>
                <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12 }}>
                  Page
                  <select
                    value={exPage}
                    onChange={(e) => setExPage(Number(e.target.value))}
                    disabled={exTotalPages <= 1}
                    style={{ padding: "2px 4px", borderRadius: 4, border: "1px solid #ccc" }}
                  >
                    {Array.from({ length: exTotalPages }, (_, idx) => (
                      <option key={`ex-page-${idx}`} value={idx}>
                        {idx + 1}
                      </option>
                    ))}
                  </select>
                  / {Math.max(exTotalPages, 1)}
                </label>
                 <button
                   type="button"
                   onClick={() => setExPage(Math.min(Math.max(0, exTotalPages - 1), exPage + 1))}
                   disabled={exPage + 1 >= exTotalPages}
                   style={simBtn}
                 >
                   Next
                 </button>
                 <button
                   type="button"
                   onClick={() => setExPage(Math.max(0, exTotalPages - 1))}
                   disabled={exPage + 1 >= exTotalPages}
                   style={simBtn}
                 >
                   Last
                 </button>
               </div>
             </div>
             <table style={exTbl}>
               <thead>
                 <tr style={{ background: "#fafafa" }}>
                   <th style={th}>#</th>
                   <th style={mainTh}>Main (6)</th>
                   <th style={th}>Supp (2)</th>
                   <th style={th}>Odd/Even</th>
                   <th style={th}>OGA Raw</th>
                   <th style={th}>OGA%</th>
                  <th style={th}>Sim</th>
                 </tr>
               </thead>
               <tbody>
                 {exPageCombos.map((combo, idx) => {
                    const nums = [...combo.main, ...combo.supp];
                    const odd = nums.filter((n) => n % 2 === 1).length;
                    const even = nums.length - odd;
                    const ogaRaw = combo.ogaScore;
                    const ogaPct = combo.ogaPercentile;
                    const ogaTip = formatOGATooltip(ogaRaw, ogaPct);
                    const canSim = onSimulateNumbers && nums.length === 8;
                    const pressKey = `ex-${exPage}-${idx}`;
                    const isPressed = pressedButton === pressKey;
                     return (
                       <tr key={`ex-${exPage}-${idx}`}>
                         <td style={tdCenter}>{exPage * exPageSize + idx + 1}</td>
                         <td style={mainTd}>{combo.main.map((n) => renderNumber(n))}</td>
                         <td style={suppTd}>{combo.supp.map((n) => renderNumber(n))}</td>
                         <td style={tdCenter}>{`${odd}:${even}`}</td>
                         <td style={tdCenter} title={ogaTip}>{ogaRaw !== undefined ? ogaRaw.toFixed(2) : ""}</td>
                         <td style={tdCenter} title={ogaTip}>{ogaPct !== undefined ? ogaPct.toFixed(1) : ""}</td>
                        <td style={tdCenter}>
                          <button
                            type="button"
                            onClick={() => onSimulateNumbers?.(nums)}
                            disabled={!canSim}
                            style={{
                              ...simBtn,
                              opacity: canSim ? 1 : 0.5,
                              cursor: canSim ? "pointer" : "not-allowed",
                              background: isPressed ? "#1565c0" : simBtn.background,
                              color: isPressed ? "#fff" : simBtn.color,
                              boxShadow: isPressed ? "inset 0 2px 4px rgba(0,0,0,0.25)" : simBtn.boxShadow,
                              transform: isPressed ? "translateY(1px)" : undefined,
                            }}
                            title={canSim ? "Simulate this combo" : "Need simulate handler"}
                            {...makePressHandlers(pressKey)}
                          >
                            Simulate
                          </button>
                        </td>
                       </tr>
                     );
                   })}
               </tbody>
             </table>
           </div>
         )}
       </div>
 
       {/* Batch Frequency Debug Section */}
       <div style={batchPanel}>
         <div style={{ fontWeight: 600, marginBottom: 8 }}>Batch Frequency</div>
         <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
           <label style={{ fontSize: 12 }}>
             Batch size:
             <input
               type="number"
               min={1}
               value={batchSize}
               onChange={(e) => setBatchSize(Math.max(1, Number(e.target.value) || 1))}
               style={{ width: 80, marginLeft: 6 }}
             />
           </label>
           <HigButton
             variant="primary"
             onClick={onRunBatch}
             disabled={isBatching || isBatchSessionRunning}
             style={{ width: 120 }}
           >
             {isBatching ? "Running batch..." : "Run batch"}
           </HigButton>
           <label style={{ fontSize: 12 }}>
             Session runs:
             <input
               type="number"
               min={1}
               max={200}
               value={batchSessionRuns}
               onChange={(e) => setBatchSessionRuns(Math.max(1, Math.min(200, Number(e.target.value) || 1)))}
               style={{ width: 70, marginLeft: 6 }}
             />
           </label>
           <HigButton
             variant="primary"
             onClick={onRunBatchSession}
             disabled={isBatching || isBatchSessionRunning}
             style={{ width: 140 }}
           >
             {isBatchSessionRunning ? "Session running..." : "Run session"}
           </HigButton>
           {batchSessionProgress > 0 && (
             <span style={{ fontSize: 12, color: "#1976d2" }}>
               Session progress: {batchSessionProgress}/{batchSessionRuns}
             </span>
           )}
         </div>
         {batchSummary && (
           <div style={{ marginTop: 8, fontSize: 12, color: "#333" }}>
             {batchSummary}
           </div>
         )}
         <div style={{ marginTop: 12, fontSize: 12, color: "#555" }}>
           Batch frequency data {batchFreq.length ? `(entries: ${batchFreq.length})` : "(none yet)"}
         </div>
         <div style={{ marginTop: 6 }}>
           {batchFreq.length === 0 ? (
             <div style={{ fontSize: 12, color: "#999" }}>Run batch to see per-number counts.</div>
           ) : (
             <div
               style={{
                 display: "grid",
                 gridTemplateColumns: "repeat(auto-fit, minmax(90px, 1fr))",
                 gap: 6,
                 alignItems: "center",
                 fontSize: 12,
               }}
             >
               {batchFreq.map(({ n, count }, idx) => {
                 const isTop = idx < 8;
                 const { color, hasBaseline } = isTop ? pickBucketColor(n, count) : { color: "#f5f5f5", hasBaseline: false };
                 const countBg = isTop ? color.replace(/0\.([0-9]+)/, "0.15") || "rgba(0,0,0,0.08)" : "#fafafa";
                 return (
                   <div
                     key={n}
                     style={{
                       border: isTop ? `1px solid ${color}` : "1px solid #e0e0e0",
                       borderRadius: 6,
                       padding: "6px 8px",
                       display: "flex",
                       justifyContent: "space-between",
                       alignItems: "center",
                       background: isTop ? "#fff" : "#fff",
                       boxShadow: isTop ? `0 1px 4px ${color.replace("0.", "0.4")}` : undefined,
                       gap: 6,
                     }}
                   >
                     <span
                       style={{
                         padding: "2px 6px",
                         fontSize: 12,
                         background: color,
                         color: "#000",
                         borderRadius: 4,
                         fontWeight: 700,
                         lineHeight: 1.2,
                         minWidth: 28,
                         textAlign: "center",
                         whiteSpace: "nowrap",
                       }}
                       title={isTop ? (hasBaseline ? "Color from Monthly bucket" : "Top frequency (fallback)") : undefined}
                     >
                       {n}
                     </span>
                     <span
                       style={{
                         padding: "2px 6px",
                         borderRadius: 4,
                         background: countBg,
                         border: `1px solid ${isTop ? color : "#ddd"}`,
                         color: isTop ? "#c00" : "#c00",
                         fontVariantNumeric: "tabular-nums",
                         fontWeight: 700,
                         minWidth: 34,
                         textAlign: "center",
                         whiteSpace: "nowrap",
                       }}
                     >
                       {count}
                     </span>
                   </div>
                 );
                })}
              </div>
            )}
          </div>

          {/* Batch session aggregate */}
          <div style={{ marginTop: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
              <div style={{ fontWeight: 600 }}>Session aggregate (top 8)</div>
              <button
                type="button"
                onClick={() => simulateTopList(batchSessionAggregate)}
                disabled={!onSimulateNumbers || batchSessionAggregate.length < 8}
                style={{
                  ...simBtn,
                  padding: "4px 10px",
                  opacity: batchSessionAggregate.length < 8 ? 0.5 : 1,
                  background: pressedButton === "agg" ? "#1565c0" : simBtn.background,
                  color: pressedButton === "agg" ? "#fff" : simBtn.color,
                  boxShadow: pressedButton === "agg" ? "inset 0 2px 4px rgba(0,0,0,0.25)" : simBtn.boxShadow,
                  transform: pressedButton === "agg" ? "translateY(1px)" : undefined,
                }}
                title={batchSessionAggregate.length < 8 ? "Need 8 numbers to simulate" : "Simulate these 8 numbers"}
                {...makePressHandlers("agg")}
              >
                Simulate
              </button>
            </div>
            {batchSessionAggregate.length === 0 ? (
              <div style={{ fontSize: 12, color: "#999" }}>Run a session to see aggregate top numbers.</div>
            ) : (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(90px, 1fr))",
                  gap: 6,
                  fontSize: 12,
                }}
              >
                {batchSessionAggregate.map(({ n, count }) => (
                  <div
                    key={`agg-${n}`}
                    style={{
                      border: "1px solid #1976d2",
                      borderRadius: 6,
                      padding: "6px 8px",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      background: "linear-gradient(135deg, #e8f0fe, #fff)",
                      boxShadow: "0 1px 4px rgba(25,118,210,0.2)",
                    }}
                  >
                    <span style={{ fontWeight: 700, color: "#0d47a1" }}>{n}</span>
                    <span style={{ fontWeight: 700, color: "#0d47a1", fontVariantNumeric: "tabular-nums" }}>{count}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Batch session per-run tops */}
          <div style={{ marginTop: 12 }}>
            <div style={{ fontWeight: 600, marginBottom: 4 }}>Session runs (top 8 per run)</div>
            {batchSessionTopSeries.length === 0 ? (
              <div style={{ fontSize: 12, color: "#999" }}>No session data yet.</div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 260, overflowY: "auto" }}>
                {batchSessionTopSeries.map(({ run, tops }) => (
                  <div
                    key={`run-${run}`}
                    style={{
                      border: "1px solid #e0e0e0",
                      borderRadius: 6,
                      padding: 8,
                      background: "#fafafa",
                      fontSize: 12,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                      <div style={{ fontWeight: 700 }}>Run {run}</div>
                      <button
                        type="button"
                        onClick={() => simulateTopList(tops)}
                        disabled={!onSimulateNumbers || tops.length < 8}
                        style={{
                          ...simBtn,
                          padding: "3px 8px",
                          opacity: tops.length < 8 ? 0.5 : 1,
                          background: pressedButton === `run-${run}` ? "#1565c0" : simBtn.background,
                          color: pressedButton === `run-${run}` ? "#fff" : simBtn.color,
                          boxShadow: pressedButton === `run-${run}` ? "inset 0 2px 4px rgba(0,0,0,0.25)" : simBtn.boxShadow,
                          transform: pressedButton === `run-${run}` ? "translateY(1px)" : undefined,
                        }}
                        title={tops.length < 8 ? "Need 8 numbers to simulate" : "Simulate this run's top 8"}
                        {...makePressHandlers(`run-${run}`)}
                      >
                        Simulate
                      </button>
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                      {tops.map(({ n, count }) => (
                        <span key={`run-${run}-n-${n}`} style={{ display: "inline-flex", gap: 4, alignItems: "center", padding: "2px 6px", borderRadius: 4, background: "#fff", border: "1px solid #ddd" }}>
                          <span style={{ fontWeight: 700 }}>{n}</span>
                          <span style={{ fontWeight: 700, color: "#0d47a1", fontVariantNumeric: "tabular-nums" }}>{count}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
       </div>
     </section>
  );
};

const officialDrawConfirmOverlayStyle: React.CSSProperties = {
  position: "fixed",
  inset: 0,
  zIndex: 90,
  display: "grid",
  placeItems: "center",
  padding: 16,
  background: "rgba(15, 23, 42, 0.28)",
  backdropFilter: "blur(8px)",
};

const officialDrawConfirmSheetStyle: React.CSSProperties = {
  width: "min(520px, 100%)",
  maxHeight: "calc(100dvh - 32px)",
  overflowY: "auto",
  display: "grid",
  gap: 14,
  padding: 18,
  borderRadius: 14,
  border: "1px solid rgba(148, 163, 184, 0.45)",
  background: "rgba(255, 255, 255, 0.96)",
  boxShadow: "0 22px 60px rgba(15, 23, 42, 0.24)",
};

const officialDrawSummaryGridStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
  gap: 8,
};

const officialDrawSummaryItemStyle: React.CSSProperties = {
  display: "grid",
  gap: 3,
  padding: "8px 10px",
  borderRadius: 8,
  border: "1px solid #e2e8f0",
  background: "#f8fafc",
  color: "#0f172a",
  fontSize: 12,
};

const officialDrawSummaryLabelStyle: React.CSSProperties = {
  color: "#64748b",
  fontSize: 10,
  fontWeight: 850,
  textTransform: "uppercase",
  letterSpacing: 0,
};

const officialDrawConfirmCheckStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 8,
  minHeight: 40,
  padding: "8px 10px",
  borderRadius: 8,
  border: "1px solid #cbd5e1",
  background: "#fff",
  color: "#111827",
  fontSize: 12,
  fontWeight: 800,
};

const ManualSim: React.FC<{
  manualSimSelected: number[];
  toggleManualPick: (n: number) => void;
  onClearNumbers: () => void;
  followUserSelected: boolean;
  onFollowUserSelectedChange: (checked: boolean) => void;
  syncedUserSelectedNumbers: number[];
  manualNextDrawDate?: string;
  manualSaveDisabledReason?: string;
  isSavingManualAsNextDraw?: boolean;
  onSaveManualAsNextDraw?: (numbers: number[]) => void;
  numberToBucket: Map<number, number> | null;
  currentDist: number[] | null;
  targetDist: number[] | null;
}> = ({
  manualSimSelected,
  toggleManualPick,
  onClearNumbers,
  followUserSelected,
  onFollowUserSelectedChange,
  syncedUserSelectedNumbers,
  manualNextDrawDate,
  manualSaveDisabledReason,
  isSavingManualAsNextDraw = false,
  onSaveManualAsNextDraw,
  numberToBucket,
  currentDist,
  targetDist,
}) => {
  // Compute before/after distribution when 8 numbers are selected
  const bucketLabels = ["0x", "1x", "2x", "3x", "4x", "5x", "6x", "7x", "8x+"];
  const showBeforeAfter = manualSimSelected.length === 8 && numberToBucket && currentDist && targetDist;
  const canSaveAsNextDraw = Boolean(onSaveManualAsNextDraw)
    && manualSimSelected.length === 8
    && !manualSaveDisabledReason
    && !isSavingManualAsNextDraw;
  const saveAsNextDrawTitle = manualSimSelected.length < 8
    ? "Select 8 numbers in Manual Prize Check before saving an official draw result."
    : manualSaveDisabledReason
      ? manualSaveDisabledReason
      : manualNextDrawDate
        ? `Prepare to save these 8 numbers as the official draw result for ${manualNextDrawDate}.`
        : "Prepare to save these 8 numbers as an official draw result.";
  const [showOfficialDrawConfirm, setShowOfficialDrawConfirm] = React.useState(false);
  const [officialResultConfirmed, setOfficialResultConfirmed] = React.useState(false);
  const [clearNotice, setClearNotice] = React.useState("");
  const manualMainNumbers = manualSimSelected.slice(0, 6);
  const manualSuppNumbers = manualSimSelected.slice(6, 8);
  const officialCheck = useOfficialDrawCheck({ date: manualNextDrawDate ?? "", mains: manualMainNumbers, supps: manualSuppNumbers });

  React.useEffect(() => {
    if (manualSimSelected.length > 0) setClearNotice("");
  }, [manualSimSelected]);

  React.useEffect(() => {
    if (canSaveAsNextDraw) return;
    setShowOfficialDrawConfirm(false);
    setOfficialResultConfirmed(false);
  }, [canSaveAsNextDraw]);

  const openOfficialDrawConfirm = () => {
    if (!canSaveAsNextDraw) return;
    setOfficialResultConfirmed(false);
    setShowOfficialDrawConfirm(true);
  };

  const closeOfficialDrawConfirm = () => {
    if (isSavingManualAsNextDraw) return;
    setShowOfficialDrawConfirm(false);
    setOfficialResultConfirmed(false);
  };

  const confirmOfficialDrawSave = () => {
    if (!canSaveAsNextDraw || !officialResultConfirmed || !officialCheck.allowSave) return;
    setShowOfficialDrawConfirm(false);
    setOfficialResultConfirmed(false);
    onSaveManualAsNextDraw?.(manualSimSelected);
  };

  const postDist = React.useMemo((): number[] | null => {
    if (!showBeforeAfter) return null;
    const post = [...currentDist];
    manualSimSelected.forEach((n) => {
      const bucket = numberToBucket.get(n);
      if (bucket === undefined) return;
      post[bucket] -= 1;
      const newBucket = Math.min(bucket + 1, 8);
      post[newBucket] += 1;
    });
    return post;
  }, [showBeforeAfter, currentDist, numberToBucket, manualSimSelected]);

  return (
      <div style={manual}>
        <div style={{ marginBottom: 6, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
          <div style={{ fontWeight: 600, fontSize: 13 }}>
            Manual Prize Check (select up to 8; first 6 main, next 2 supp)
          </div>
          <label
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              minHeight: 28,
              padding: "3px 8px",
              borderRadius: 7,
              border: followUserSelected ? "1px solid #111827" : "1px solid #d8dee8",
              background: followUserSelected ? "#111827" : "#fff",
              color: followUserSelected ? "#fff" : "#334155",
              fontSize: 11,
              fontWeight: 800,
              cursor: "pointer",
              userSelect: "none",
            }}
            title="When on, Manual Prize Check mirrors User Selected numbers in their selection order. Turn off to edit Manual Prize Check directly."
          >
            <input
              type="checkbox"
              aria-label="Sync Manual Prize Check with User Selected numbers"
              checked={followUserSelected}
              onChange={(event) => onFollowUserSelectedChange(event.currentTarget.checked)}
            />
            Use User Selected
          </label>
          <HigButton
            size="compact"
            variant="quiet"
            onClick={() => {
              onClearNumbers();
              setClearNotice(followUserSelected
                ? "Prize check cleared. Use User Selected is now off; shared selections are unchanged."
                : "Prize check cleared. Shared selections are unchanged.");
            }}
            disabled={manualSimSelected.length === 0 || isSavingManualAsNextDraw}
            aria-label="Clear Manual Prize Check numbers"
          >
            Clear numbers
          </HigButton>
          {onSaveManualAsNextDraw && (
            <HigButton
              size="compact"
              variant="secondary"
              onClick={openOfficialDrawConfirm}
              disabled={!canSaveAsNextDraw}
              aria-label={manualNextDrawDate
                ? `Prepare to save official draw result for ${manualNextDrawDate}`
                : "Prepare to save official draw result"}
              title={saveAsNextDrawTitle}
            >
              {isSavingManualAsNextDraw ? "Saving..." : manualNextDrawDate ? `Save Official Draw Result ${manualNextDrawDate}` : "Save Official Draw Result..."}
            </HigButton>
          )}
      </div>
      {clearNotice && <p role="status" style={{ margin: "0 0 8px", fontSize: 12, color: "#475569" }}>{clearNotice}</p>}
      {showOfficialDrawConfirm && (
        <div
          role="presentation"
          style={officialDrawConfirmOverlayStyle}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="official-draw-confirm-title"
            style={officialDrawConfirmSheetStyle}
          >
            <div style={{ display: "grid", gap: 6 }}>
              <div id="official-draw-confirm-title" style={{ fontSize: 15, fontWeight: 850, color: "#0f172a" }}>
                Save official draw result?
              </div>
              <div style={{ fontSize: 12, lineHeight: 1.45, color: "#475569" }}>
                This writes the selected Manual Prize Check values into Windfall draw history. Use this only for official results, not candidate play.
              </div>
            </div>
            <div style={officialDrawSummaryGridStyle}>
              <div style={officialDrawSummaryItemStyle}>
                <span style={officialDrawSummaryLabelStyle}>Draw date</span>
                <strong>{manualNextDrawDate ?? "Next unresolved draw"}</strong>
              </div>
              <div style={officialDrawSummaryItemStyle}>
                <span style={officialDrawSummaryLabelStyle}>Mains</span>
                <strong>{manualMainNumbers.join(", ")}</strong>
              </div>
              <div style={officialDrawSummaryItemStyle}>
                <span style={officialDrawSummaryLabelStyle}>Supps</span>
                <strong>{manualSuppNumbers.join(", ")}</strong>
              </div>
              <div style={officialDrawSummaryItemStyle}>
                <span style={officialDrawSummaryLabelStyle}>CSV destination</span>
                <strong>Loaded history CSV or download fallback</strong>
              </div>
            </div>
            <OfficialDrawCheckCard check={officialCheck} />
            <label style={officialDrawConfirmCheckStyle}>
              <input
                type="checkbox"
                checked={officialResultConfirmed}
                onChange={(event) => setOfficialResultConfirmed(event.currentTarget.checked)}
                aria-label="Confirm these are official draw results"
              />
              I confirm these are the official draw results.
            </label>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
              <HigButton size="compact" variant="quiet" onClick={closeOfficialDrawConfirm}>
                Cancel
              </HigButton>
              <HigButton
                size="compact"
                variant="primary"
                onClick={confirmOfficialDrawSave}
                disabled={!officialResultConfirmed || !officialCheck.allowSave || isSavingManualAsNextDraw}
                aria-label="Confirm and save official draw result"
              >
                Save to history
              </HigButton>
            </div>
          </div>
        </div>
      )}
      {followUserSelected && (
        <div role="status" style={{ marginBottom: 8, color: "#475569", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: "6px 8px", fontSize: 11 }}>
          Using User Selected order: {syncedUserSelectedNumbers.length}/8 copied. The first six synced values are treated as mains and the last two synced values are treated as supps; turn this off to choose Manual Prize Check slots directly.
        </div>
      )}

      {showBeforeAfter && postDist && (
        <div style={{ marginBottom: 10, overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", fontSize: 11, width: "100%" }}>
            <thead>
              <tr style={{ background: "#f5f5f5" }}>
                <th style={{ padding: "3px 6px", textAlign: "left", borderBottom: "1px solid #ddd" }}></th>
                {bucketLabels.map((l) => (
                  <th key={l} style={{ padding: "3px 6px", textAlign: "center", borderBottom: "1px solid #ddd", minWidth: 32 }}>{l}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style={{ padding: "3px 6px", fontWeight: 600, color: "#555", borderBottom: "1px solid #eee", whiteSpace: "nowrap" }}>Target</td>
                {targetDist.map((v, idx) => (
                  <td key={idx} style={{ padding: "3px 6px", textAlign: "center", borderBottom: "1px solid #eee", color: "#1565c0", fontWeight: 600 }}>{v}</td>
                ))}
              </tr>
              <tr>
                <td style={{ padding: "3px 6px", fontWeight: 600, color: "#555", borderBottom: "1px solid #eee", whiteSpace: "nowrap" }}>Before</td>
                {currentDist.map((v, idx) => {
                  const diff = v - targetDist[idx];
                  const color = diff > 0 ? "#c62828" : diff < 0 ? "#2e7d32" : "#333";
                  return (
                    <td key={idx} style={{ padding: "3px 6px", textAlign: "center", borderBottom: "1px solid #eee", color }}>{v}</td>
                  );
                })}
              </tr>
              <tr>
                <td style={{ padding: "3px 6px", fontWeight: 600, color: "#555", borderBottom: "1px solid #eee", whiteSpace: "nowrap" }}>After</td>
                {postDist.map((v, idx) => {
                  const diff = v - targetDist[idx];
                  const color = diff === 0 ? "#2e7d32" : diff > 0 ? "#e65100" : "#1565c0";
                  const bold = diff === 0;
                  return (
                    <td key={idx} style={{ padding: "3px 6px", textAlign: "center", borderBottom: "1px solid #eee", color, fontWeight: bold ? 700 : undefined }}>{v}</td>
                  );
                })}
              </tr>
              <tr>
                <td style={{ padding: "3px 6px", fontWeight: 600, color: "#555", whiteSpace: "nowrap" }}>Δ needed</td>
                {postDist.map((v, idx) => {
                  const delta = targetDist[idx] - v;
                  const color = delta === 0 ? "#2e7d32" : delta > 0 ? "#1565c0" : "#c62828";
                  return (
                    <td key={idx} style={{ padding: "3px 6px", textAlign: "center", color, fontWeight: delta === 0 ? 700 : undefined }}>
                      {delta === 0 ? "✓" : delta > 0 ? `+${delta}` : `${delta}`}
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 14, fontSize: 10, color: "#555", marginTop: 4 }}>
            <span style={{ fontWeight: 600 }}>After:</span>
            <span><span style={{ color: "#2e7d32", fontWeight: 700 }}>■</span> Matches target</span>
            <span><span style={{ color: "#e65100", fontWeight: 700 }}>■</span> Still over target</span>
            <span><span style={{ color: "#1565c0", fontWeight: 700 }}>■</span> Still under target</span>
            <span style={{ marginLeft: 8, fontWeight: 600 }}>Δ needed:</span>
            <span><span style={{ color: "#2e7d32", fontWeight: 700 }}>✓</span> On target</span>
            <span><span style={{ color: "#1565c0", fontWeight: 700 }}>+N</span> Need more</span>
            <span><span style={{ color: "#c62828", fontWeight: 700 }}>−N</span> Over by N</span>
          </div>
        </div>
      )}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {Array.from({ length: 45 }, (_, i) => i + 1).map((n) => {
          const idx = manualSimSelected.indexOf(n);
          const picked = idx !== -1;
          const atCapacity = manualSimSelected.length >= 8 && !picked;
          const slotColor = picked ? (idx < 6 ? "#4a6fe3" : "#8e44ad") : "#fff";
          const disabled = followUserSelected || atCapacity;
          return (
            <label
              key={n}
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                width: 34,
                padding: 4,
                border: "1px solid #bbb",
                borderRadius: 6,
                background: slotColor,
                color: picked ? "#fff" : "#333",
                opacity: atCapacity && !picked ? 0.35 : 1,
                cursor: followUserSelected ? "default" : disabled ? "not-allowed" : "pointer",
                fontSize: 11,
              }}
              title={
                followUserSelected
                  ? "Synced from User Selected numbers. Turn off Use User Selected to edit manually."
                  : picked
                  ? `Slot ${idx + 1}`
                  : atCapacity
                  ? "Capacity full"
                  : "Add to Manual Prize Check"
              }
            >
              <input
                type="checkbox"
                checked={picked}
                disabled={disabled}
                onChange={() => toggleManualPick(n)}
                style={{ marginBottom: 2 }}
              />
              {n}
            </label>
          );
        })}
      </div>
      <div style={{ marginTop: 6, fontSize: 11, color: "#555" }}>
        Manual selections are independent of generation exclusions and are used only for candidate prize checks and the Historical Prize Backtest.
        Use “Simulate” in the table to run a candidate through the DGA simulation flow.
      </div>
    </div>
  );
};

/* Styles */
const panel: React.CSSProperties = {
  border: "1px solid #d49b2a",
  borderLeft: "5px solid #d49b2a",
  borderRadius: 4,
  padding: 16,
  background: "#fff8ea",
  marginTop: 18,
  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.7), 0 1px 0 rgba(92,59,0,0.06)",
};
const hdr: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 12,
  flexWrap: "wrap",
  marginBottom: 6,
};
const summaryStrip: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
  gap: 8,
  margin: "8px 0 10px",
};
const summaryItem: React.CSSProperties = {
  border: "1px solid rgba(212,155,42,0.46)",
  borderRadius: 6,
  padding: "6px 8px",
  background: "rgba(255,255,255,0.72)",
  minWidth: 0,
};
const summaryLabel: React.CSSProperties = {
  display: "block",
  fontSize: 10,
  color: "#6b7280",
  fontWeight: 700,
  textTransform: "uppercase",
  whiteSpace: "nowrap",
};
const summaryValue: React.CSSProperties = {
  display: "block",
  marginTop: 2,
  fontSize: 13,
  color: "#111827",
  fontWeight: 700,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
};
const numberCountDisclosure: React.CSSProperties = {
  marginBottom: 10,
  padding: "8px 10px",
  border: "1px solid rgba(212,155,42,0.46)",
  borderRadius: 6,
  background: "rgba(255,255,255,0.72)",
  fontSize: 12,
};
const userSelectionStrip: React.CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: 10,
  margin: "8px 0 10px",
  padding: "8px 10px",
  border: "1px solid #111827",
  borderRadius: 6,
  background: "#f9fafb",
};
const userSelectionMeta: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 2,
  minWidth: 0,
};
const userSelectionComposition: React.CSSProperties = {
  flex: "1 0 100%",
  minWidth: 0,
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  columnGap: 20,
  rowGap: 6,
  paddingTop: 6,
  borderTop: "1px solid #d1d5db",
  fontSize: 12,
  color: "#374151",
};
const userSelectionCompositionMetric: React.CSSProperties = {
  display: "inline-flex",
  flexWrap: "wrap",
  alignItems: "baseline",
  gap: 5,
  minWidth: 0,
  maxWidth: "100%",
};
const userSelectionTitle: React.CSSProperties = {
  fontSize: 11,
  color: "#111827",
  fontWeight: 800,
  textTransform: "uppercase",
  whiteSpace: "nowrap",
};
const userSelectionHint: React.CSSProperties = {
  fontSize: 11,
  color: "#4b5563",
  fontWeight: 600,
  whiteSpace: "nowrap",
};
const userSelectionNumberGrid: React.CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  gap: 4,
  flex: "1 1 320px",
  minWidth: 0,
};
const userSelectionNumberButton = (
  selected: boolean,
  forced: boolean,
  bucketDisplay: MonthlyBucketNumberDisplay | null,
  unavailable = false,
): React.CSSProperties => {
  const hasBucket = bucketDisplay !== null;
  const active = !unavailable && (selected || forced);
  return {
    width: 26,
    height: 24,
    padding: 0,
    borderRadius: 4,
    border: unavailable
      ? "1px solid #cbd5e1"
      : active && hasBucket
        ? `1px solid ${bucketDisplay.color}`
        : selected
          ? "1px solid #111827"
          : forced
            ? "1px solid #b45309"
            : hasBucket
              ? `1px solid ${bucketDisplay.color}`
              : "1px solid #d1d5db",
    background: unavailable
      ? bucketDisplay?.softColor ?? "#f8fafc"
      : active && hasBucket
        ? bucketDisplay.color
        : selected
          ? "#111827"
          : forced
            ? "#fffbeb"
            : bucketDisplay?.softColor ?? "#fff",
    color: unavailable
      ? "#64748b"
      : active && hasBucket
        ? bucketDisplay.textColor
        : selected
          ? "#fff"
          : forced
            ? "#92400e"
            : hasBucket
              ? "#0f172a"
              : "#111827",
    boxShadow: unavailable
      ? "inset 0 0 0 1px rgba(148,163,184,0.18)"
      : selected
      ? `inset 0 0 0 1px ${bucketDisplay?.textColor === "#111827" ? "rgba(17,24,39,0.35)" : "rgba(255,255,255,0.58)"}`
      : forced
        ? "inset 0 0 0 1px rgba(180,83,9,0.28)"
        : "none",
    fontSize: 11,
    fontWeight: active || unavailable ? 800 : 600,
    fontVariantNumeric: "tabular-nums",
    cursor: unavailable ? "not-allowed" : "pointer",
    lineHeight: 1,
    opacity: unavailable ? 0.54 : 1,
  };
};
const userSelectionClearButton = (disabled: boolean): React.CSSProperties => ({
  padding: "5px 8px",
  borderRadius: 4,
  border: "1px solid #d1d5db",
  background: disabled ? "#f3f4f6" : "#fff",
  color: disabled ? "#9ca3af" : "#111827",
  cursor: disabled ? "default" : "pointer",
  fontSize: 11,
  fontWeight: 700,
  whiteSpace: "nowrap",
});
const tbl: React.CSSProperties = {
  borderCollapse: "collapse",
  width: "100%",
  fontSize: 12,
};
const td: React.CSSProperties = {
  padding: "4px 6px",
  borderBottom: "1px solid #eee",
  verticalAlign: "top",
  textAlign: "left",
};
const tdCenter: React.CSSProperties = { ...td, textAlign: "center" };
const th: React.CSSProperties = {
  position: "sticky",
  top: 0,
  zIndex: 2,
  textAlign: "center",
  padding: "4px 6px",
  borderBottom: "1px solid #ddd",
  background: "#fafafa",
  boxShadow: "0 1px 0 rgba(15,23,42,0.08)",
  fontWeight: 600,
  whiteSpace: "nowrap",
};
const mainTh: React.CSSProperties = { ...th, width: 170, whiteSpace: "nowrap" };
const mainTd: React.CSSProperties = { ...td, width: 170, minWidth: 170, whiteSpace: "nowrap" };
const suppTd: React.CSSProperties = { ...td, whiteSpace: "nowrap" };
const candidateTh: React.CSSProperties = { ...th, padding: "4px 3px", fontSize: 11 };
const candidateTdCenter: React.CSSProperties = { ...tdCenter, padding: "4px 3px", whiteSpace: "nowrap" };
const candidateMainTd: React.CSSProperties = { ...mainTd, padding: "4px 2px", width: 142, minWidth: 142 };
const candidateSuppTd: React.CSSProperties = { ...suppTd, padding: "4px 2px" };
const candidateTerminalTd: React.CSSProperties = { ...candidateTdCenter, fontSize: 11, fontVariantNumeric: "tabular-nums" };
const manualTd: React.CSSProperties = { ...candidateTdCenter, fontWeight: 600 };
const actionTd: React.CSSProperties = { ...candidateTdCenter, minWidth: 110 };
const actionButtonGroup: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 3,
  flexWrap: "nowrap",
};
const simBtn: React.CSSProperties = {
   padding: "4px 8px",
   borderRadius: 4,
   border: "1px solid #ccc",
   background: "#fff",
   cursor: "pointer",
   fontSize: 11,
 };
const manual: React.CSSProperties = {
  marginTop: 16,
  borderTop: "1px solid #ddd",
  paddingTop: 10,
  background: "#f7f3ff",
  borderRadius: 6,
};
const batchPanel: React.CSSProperties = {
  marginTop: 16,
  padding: 12,
  borderRadius: 6,
  background: "#f3f4f6",
  border: "1px solid #ddd",
};
const exPanel: React.CSSProperties = {
  marginTop: 16,
  padding: 12,
  borderRadius: 6,
  background: "#e8f0fe",
  border: "1px solid #ddd",
};
const exTbl: React.CSSProperties = { ...tbl, marginTop: 6 };
const colorForTimes = (times: number): string => {
    const palette: Record<number, string> = {
      0: "rgba(117,117,117,0.70)",
      1: "rgba(66,165,245,0.70)",
      2: "rgba(102,187,106,0.70)",
      3: "rgba(38,198,218,0.70)",
      4: "rgba(251,192,45,0.70)",
      5: "rgba(251,140,0,0.72)",
      6: "rgba(244,81,30,0.72)",
      7: "rgba(229,57,53,0.74)",
      8: "rgba(142,36,170,0.74)",
    };
    return palette[times] ?? "rgba(142,36,170,0.74)";
  };
