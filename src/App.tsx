// NOTE: Step-3 consolidated updates and fixes:
// - Pass only user exclusions to generator (fix trace "User excluded").
// - WFMQYH: add user exclusion checkboxes (1–45) in a single horizontal line.
// - Unified status badges (adds OGA + core threshold switches).
// - Lambda enable/disable toggle (disables slider when off, reflected in badges/trace).
// - Trace: append a concise block for factors affecting generation.
//
// Keep existing imports; removed unused ones previously.
import React, { useState, useRef, useEffect, useMemo, useCallback, useTransition } from "react";
import { pressRepeatsLoadedSimulation, selectionAfterClearingSimulation, type DgaSimulationOrigin, type LoadedDgaSimulation } from "./lib/dgaSimulationToggle";
import { GuardrailNote } from "./components/shared/GuardrailNote";
import { candidateStepLabel, nextCandidateIndex, previousCandidateIndex } from "./lib/candidateStepper";
import {
  buildDecadeBiasSuggestion, countNumbersByDecade, countTerminalFamilyNumbersByDecade,
  DECADE_BIAS_SOURCES, DECADE_KEYS,
  type DecadeBiasDirection, type DecadeBiasSourceId, type DecadeBiasSuggestion,
} from "./lib/decadeBiasSuggestion";
import {
  GROUP_MODES, GROUP_MODE_LABELS, GROUP_SIZE_BY_MODE, fairSharePercent,
  groupKeys, groupLabel, groupMembers, defaultBiases, anyBiasSet, biasSummary,
  groupWindowHits, groupWindowSharePercent, fairGroupSharePercent,
  typicalSharePercentSwing, buildGroupBiasOverlap, type GroupMode,
} from "./lib/numberGroupBias";
import { NumberConstraintSourcesSummary } from "./components/shared/NumberConstraintSourcesSummary";
import { type NumberConstraintSource, type NumberConstraintKind, type ClearedNumberConstraintSource } from "./lib/numberConstraintSources";
import { useSettingsPersistence } from "./hooks/useSettingsPersistence";
import { useTerminalSimpleSetup } from "./hooks/useTerminalSimpleSetup";
import { EffectiveSettings } from "./components/shared/EffectiveSettings";
import { attachAutomaticSetupContext, attachGenerationExecution, setupHistoryScope } from "./lib/automaticSetupReceipt";
import { loadLatestOutputCapture, saveLatestOutputCapture, mergeSetupCaptureSessions, findCapturedOutputRun } from "./lib/latestSetupCapture";
import { PanelHistoryScope } from "./components/shared/PanelHistoryScope";
import { SETTINGS_MODEL_VERSION, lastDrawBiasMultiplier, effectiveSettingsTrace, withRestoredSettingSources, type EffectiveSettingsLedger } from "./lib/settingsTransparency";
import "./App.css";
import DecadeMonthTotal from "./components/DecadeMonthTotal";
import { countCurrentMonthDecades } from "./lib/decadeMonthTotals";
import EvidencePortfolioPanel, { type EvidencePortfolioSimulationSource } from "./components/EvidencePortfolioPanel";
import { WindfallPredictorPanel } from "./components/WindfallPredictorPanel";
import { predictorConstraintKey, type PredictorGame, type WindfallPredictorSnapshot } from "./lib/windfallPredictor";
import { createWindfallPredictorEntry } from "./lib/windfallPredictorJournal";
import { freezePredictorComposition, type PredictorCompositionInput } from "./lib/predictorComposition";
import { portfolioHistoryFingerprint, preparePortfolioHistory, type EvidencePortfolioSnapshot, type PortfolioCandidate } from "./lib/evidencePortfolio";

import { LotteryPlatformShell } from "./components/lottery/LotteryPlatformShell";
import { ForcedNumbersProvider } from "./context/ForcedNumbersContext";
import { ZPASettingsProvider, useZPASettings } from "./context/ZPASettingsContext";
import { ErrorBoundary } from "./components/ErrorBoundary";

import { MonteCarloPanel } from "./components/candidates/MonteCarloPanel";
import { NumberTrendsTable, NumberTrend, NUMBER_TREND_MONTH_DRAW_WINDOW } from "./components/NumberTrendsTable";
import { entropy, minHamming, maxJaccard } from "./analytics";
import { buildDemoDrawHistory, fetchDraws } from "./lib/fetchDraws";
import { getUniqueRandomNumbers } from "./lib/random";
import { parseCSVorJSON } from "./parseCSVorJSON";
import { getSDE1FilteredPool } from "./sde1";
import { buildDrawGrid, findDiamondsAllRadii, getPredictedNumbers } from "./dga";
import { normalizeDgaSelectedNumbers } from "./lib/dgaSelectedNumbers";
import { describeDgaStripPull, planDgaStripPull } from "./lib/dgaStripPull";
import type { PredictionNumberSourceInput } from "./lib/predictionNumberSources";
import {
  buildDgaSuppSuggestion,
} from "./lib/dgaSuppSuggestion";
import { DGAVisualizer } from "./components/DGAVisualizer";
import { dgaActiveDrawIndices } from "./lib/dgaRowFrequency";
import { DGAConstellationDiagnosticPanel } from "./components/DGAConstellationDiagnosticPanel";
import { NumberSetCoOccurrencePanel } from "./components/NumberSetCoOccurrencePanel";
import { BatchPrizeNullPanel } from "./components/BatchPrizeNullPanel";
import { DgaBlankSpacePanel } from "./components/DgaBlankSpacePanel";
import DgaAutoSuppLearningAuditPanel from "./components/DgaAutoSuppLearningAuditPanel";
import {
  DGASimulateStrip,
  UserExclusionsStrip,
  type DGAScoringNumberDiagnostic,
} from "./components/DGANumberStrips";
import { computeOGA, getOGAPercentile } from "./utils/oga";
import { ogaPercentileToSimilarity } from "./lib/ogaQuality";
import { Draw, Knobs, CandidateSet, type KeptGeneratedCandidateRow } from "./types";
import { GeneratedCandidatesPanel, ExportSettings } from "./components/candidates/GeneratedCandidatesPanel";
import { UndrawnNumbersReminder } from "./components/candidates/UndrawnNumbersReminder";
import { buildSelectedTerminalRule, selectedTerminalRuleSummary } from "./lib/selectedTerminalRule";
import { PasteWeightedCandidatesPanel } from "./components/candidates/PasteWeightedCandidatesPanel";
import {
  dedupeCandidatesByMains,
  formatBucketMixBatchSummary,
  meetsMonthlyBucketCounts,
  type BucketMixBatchMix,
  type BucketMixBatchOutcome,
  type BucketMixBatchRequest,
} from "./lib/bucketMixBatchGeneration";
import { PortfolioCompressionPanel, type PortfolioHotColdEvidenceRow } from "./components/candidates/PortfolioCompressionPanel";
import { buildTrendWeights } from "./lib/trendBias";
import { computeTrendMap } from "./lib/trend";
import { buildMonthlyRepeatBiasWeights, MRB_BUCKET_KEYS, MRB_BUCKET_LABELS, MRB_BUDGET } from "./lib/numberBiases";
import { OGAHistogram } from "./components/OGAHistogram";
import { DGA_CELL_SIZE } from "./constants/ui";
import { TemperatureHeatmap, type TemperatureOverlayMode } from "./components/TemperatureHeatmap";
import { TracePanel } from "./components/TracePanel";
import { SurvivalAnalyzer } from "./components/SurvivalAnalyzer";
import { MultiStateChurnPanel } from "./components/MultiStateChurnPanel";
import { SurvivalFrailtyPanel } from "./components/SurvivalFrailtyPanel";
import { DroughtHazardPanel } from "./components/DroughtHazardPanel";
import {
  STRICT_DROUGHT_DEFAULT_THRESHOLD,
  computeDroughtHazard,
  computeStrictDroughtShortlist,
} from "./lib/droughtHazard";
import {
  buildEmpiricalDroughtQuotaAdvice,
  buildEmpiricalDroughtQuotaShortlist,
  buildStrictDroughtQuotaAdvice,
  buildStrictDroughtQuotaShortlist,
  type DroughtQuotaCountSummary,
  type StrictDroughtQuotaControlMode,
} from "./lib/strictDroughtQuotaAdvice";
import { BatesPanel } from "./components/BatesPanel";
import { normalizeTerminalDigitSelectionBoost, terminalDigitBoostTrace, type TerminalDigitSelectionBoost } from "./lib/terminalDigitSelectionBoost";
import { computeTemperatureSignal } from "./lib/temperatureSignal";
import { buildConditionalProb } from "./lib/conditionalProbability";
import { computeHistoricalTrendRatios } from "./lib/computeHistoricalTrendRatios";
import { buildTrendValueSeries } from "./lib/trendValueSeries";
import { TrendRatioHistoryPanel } from "./components/TrendRatioHistoryPanel";
import { UserSelectedNumbersPanel } from "./components/UserSelectedNumbersPanel";
import { ParameterSearchPanel } from "./components/ParameterSearchPanel";
import { BatesParameterSet } from "./lib/batesWeightsCore";
import { WeightedTargetListPanel } from "./components/WeightedTargetListPanel";
import { RankingWeightsPanel, type RankingWeights } from "./components/RankingWeightsPanel";
import { TemperatureTransitionPanel } from "./components/TemperatureTransitionPanel";
import { GroupPatternPanel } from "./components/GroupPatternPanel";
import { ToastContainer } from "./components/ToastContainer";
import { PatternStatsPanel } from "./components/candidates/PatternStatsPanel";
import { NumberFrequencyPanel } from "./components/candidates/NumberFrequencyPanel";
import { TargetSetQuickStatsPanel } from "./components/candidates/TargetSetQuickStatsPanel";
import type { ZoneGroups } from "./lib/groupPatterns";
import { applyZoneWeightBiasToScores } from "./lib/zoneWeightBias";
import { getSavedGroups, setSavedGroups, getSavedSelectedZones, setSavedSelectedZones, getSavedNormalizeMode, setSavedNormalizeMode } from "./lib/zpaStorage";
import { useSavedZoneWeights } from "./hooks/useSavedZoneWeights";
import { WindowStatsPanel } from "./components/WindowStatsPanel";
import { showToast } from "./lib/toastBus";
import { GlobalZoneWeighting } from "./components/GlobalZoneWeighting";
import DrawHistoryManager from "./components/DrawHistoryManager";
import DrawHistoryTable from "./components/DrawHistoryTable";
import DrawHistoryIntegrityPanel from "./components/DrawHistoryIntegrityPanel";
import {
  HeatmapLegendBar,
  normalizeHeatmapLegendHiddenIndexes,
  toggleHeatmapLegendHiddenIndex,
} from "./components/HeatmapLegendBar";
import {
  buildMonthlyBucketDrawSeries,
  MONTHLY_BUCKET_HEATMAP_COLORS,
  MONTHLY_BUCKET_HEATMAP_LABELS,
  MONTHLY_BUCKET_HEATMAP_LETTERS,
} from "./lib/monthlyBucketDrawSeries";
import { buildSimulatedNextDraw } from "./lib/simulatedNextDraw";
import {
  AppPresetSnapshot,
  listPresets,
  saveNewPreset,
  updatePreset,
  deletePreset as deletePresetLS,
  exportPresetJSON,
  importPresetJSON,
  getPreset,
  type AppPreset,
} from "./lib/presets";
import type { WindowPattern } from "./components/WindowStatsPanel";
import {
  applyOddEvenRatioQuotas,
  buildOddEvenRatioActiveShares,
  buildOddEvenRatioQuotas,
  generateCandidates,
  summarizeOddEvenRatios,
  type GenerateCandidatesResult,
} from "./generateCandidates";
import { computeOddEvenRatioOptions } from "./lib/oddEvenRatios";
import { buildOddEvenRatioFeasibility, describeOddEvenRatioFeasibility } from "./lib/oddEvenRatioFeasibility";
import { buildMonthlyBucketQuotaRule, drawMeetsMonthlyQuotas } from "./lib/monthlyBucketQuotas";
import { useGenerateWorker, serializeMonthlyBuckets, serializeTrendMap } from "./hooks/useGenerateWorker";
import { usePlanningDrawContext } from "./hooks/usePlanningDrawContext";
import TerminalShapeQuotaControls from "./components/TerminalShapeQuotaControls";
import { buildTerminalShapeOptions, buildTerminalShapeQuotas, applyCompositionQuotas, resolveTerminalShapeSelection, normalizeTerminalShapeSelectionMode, terminalShapeSelectionModeLabel, type TerminalShapeSelectionMode, type TerminalShapeQuotaOptions } from "./lib/terminalShapeQuotas";
import { terminalRunEvidence, linkedTerminalShapeEvidence, observedTerminalRunKeys, buildTerminalRunQuotas, TERMINAL_RUN_RULE_VERSION, type TerminalRunRuleOptions } from "./lib/terminalDigitRuns";
import { applyTerminalRunCompositionQuotas } from "./lib/terminalRunQuotas";
import TerminalRunQuotaControls from "./components/TerminalRunQuotaControls";
import TerminalCompositionPlanner from "./components/TerminalCompositionPlanner";
import { terminalCompositionPreview } from "./lib/terminalCompositionPlanner";
import TerminalCompositionMirror from "./components/TerminalCompositionMirror";
import { analyzeGenerationPreflight, generationPreflightTrace, removedForcedInclusions, type ForcedRemoval } from "./lib/generationPreflight";
import { captureRwR45Composition, generatedCompositionTrace, type GeneratedCompositionSnapshot } from "./lib/generatedComposition";
import RwR45OutputSummary from "./components/RwR45OutputSummary";
import type { GenerateWorkerArgs } from "./workers/generateWorker";
import { ModulationDiagnosticsPanel } from "./components/ModulationDiagnosticsPanel";
import {
  SelectionInsightsNeighbourAtlasCard,
  SelectionInsightsPanel,
  SelectionInsightsPredictionPanel,
} from "./components/SelectionInsightsPanel";
import { SelectionInsightsSuppPairs } from "./components/SelectionInsightsSuppPairs";
import { SupplementaryPolicyReplayCard } from "./components/SupplementaryPolicyReplayCard";
import {
  buildSelectionInsightPredictedCompanions,
  buildSelectionInsightsAnalytics,
  buildSelectionInsightsSnapshot,
  mergeSelectionInsightAnchorNumbers,
} from "./lib/selectionInsights";
import { OddEvenRatioCadencePanel } from "./components/OddEvenRatioCadencePanel";
import SupplementaryAppearancePanel from "./components/SupplementaryAppearancePanel";
import { ScoringSystemDiagnosticsPanel } from "./components/ScoringSystemDiagnosticsPanel";
import { analyzeScoringSystemDiagnostics } from "./lib/scoringSystemDiagnostics";
import {
  buildScoringGenerationProfile,
  scoreCandidateWithScoringProfile,
  type ScoringGenerationInfluence,
} from "./lib/scoringGenerationInfluence";
import { countCandidateWindowPatternMatches } from "./lib/windowPatternMatching";
import {
  applySurvivorRankingBoosts,
  buildSurvivorRankingBoostState,
  survivorRankingBoostDescriptions,
} from "./lib/survivorRankingBoosts";
import {
  buildDroughtEvidenceGovernorProfile,
  normalizeDroughtEvidenceGovernorMode,
  normalizeDroughtEvidenceGovernorSettings,
  type DroughtEvidenceGovernorMode,
} from "./lib/droughtEvidenceGovernor";
import { DroughtEvidenceGovernorControls } from "./components/DroughtEvidenceGovernorControls";
import { MonthlyBucketTransitionGovernorControls } from "./components/MonthlyBucketTransitionGovernorControls";
import {
  buildMonthlyBucketTransitionGovernorProfile,
  monthlyBucketTransitionGovernorDisplaySummary,
  normalizeMonthlyBucketTransitionGovernorMode,
  type MonthlyBucketTransitionGovernorMode,
} from "./lib/monthlyBucketTransitionGovernor";
import { analyzeDrawBucketPatterns, buildDrawBucketPatternLeaderboard, DEFAULT_RECENT_DRAW_BUCKET_WINDOW } from "./lib/drawBucketPatterns";
import { normalizeReadinessWeights, type ReadinessWeights } from "./lib/candidateGenerationInfluences";
import { PredictionJournalPanel, type PredictionJournalDraftRequest } from "./components/PredictionJournalPanel";
import { IntuitionTrialPanel } from "./components/candidates/IntuitionTrialPanel";
import { ResearchDiaryPanel } from "./components/ResearchDiaryPanel";
import {
  buildDrawBucketPatternDigitBoosts,
  formatDrawBucketPatternInfluenceTrace,
  type DrawBucketPatternGenerationInfluenceRow,
} from "./lib/drawBucketPatternInfluence";
import { PreviousNeighbourBacktestPanel } from "./components/PreviousNeighbourBacktestPanel";
import ConsecutiveRunMonthlyWatchPanel from "./components/ConsecutiveRunMonthlyWatchPanel";
import {
  buildPreviousNeighbourAtlasEvidence,
  matchNumbersToPreviousNeighbourAtlas,
  type PreviousNeighbourAtlasEvidenceSnapshot,
  type PreviousNeighbourAtlasHistorySource,
} from "./lib/previousNeighbourAtlasEvidence";
import { analyzePreviousNeighbourCountShapeAtlas } from "./lib/previousNeighbourCountShapeAtlas";
import { analyzeConsecutiveRunMonthlyWatch } from "./lib/consecutiveRunMonthlyWatch";
import type { PreviousNeighbourScope } from "./lib/previousNeighbourBacktest";
import { GuidedWorkflowPanel, type GuidedWorkflowStep } from "./components/GuidedWorkflowPanel";
import { CollapsibleSection } from "./components/shared/CollapsibleSection";
import { InlineCollapsibleCard } from "./components/shared/InlineCollapsibleCard";
import { HigButton, HigField, HigSlider, InfoHelp } from "./components/shared/HigControls";
import { AppWorkflowNav, WorkflowAnchor } from "./components/layout/AppWorkflowNav";
import { PanelFavoritesStrip } from "./components/layout/PanelFavoritesStrip";
import { PanelSearchBox } from "./components/layout/PanelSearchBox";
import { PanelFavoritesProvider } from "./context/PanelFavoritesContext";
import { HistoricalOgaDistribution } from "./components/HistoricalOgaDistribution";
import NumberGroupFrequencyAuditPanel from "./components/NumberGroupFrequencyAuditPanel";
import { forecastOGA } from "./lib/ogaForecast";
import { OgaForecastBiasControls } from "./components/OgaForecastBiasControls";
import { ogaForecastBiasSummary, type OgaForecastBiasOptions } from "./lib/ogaDecileAcceptance";
import { MostLikelyNotDrawnPanel } from "./components/MostLikelyNotDrawnPanel";
import { BacktestPanel } from "./components/BacktestPanel";
import { DroughtBacktestPanel } from "./components/DroughtBacktestPanel";
import { SettingsSensitivityReplayPanel } from "./components/SettingsSensitivityReplayPanel";
import { NextDrawEvidenceEnsemblePanel } from "./components/NextDrawEvidenceEnsemblePanel";
import type { NextDrawEvidenceResult } from "./lib/nextDrawEvidenceEnsemble";
import { SignalConfluencePanel } from "./components/SignalConfluencePanel";
import { NextHotBlocksPanel } from "./components/NextHotBlocksPanel";
import { TattslottoTicketGridReplayPanel } from "./components/TattslottoTicketGridReplayPanel";
import UndrawnPatternsPanel from "./components/UndrawnPatternsPanel";
import MonthlyOverlapPanel from "./components/MonthlyOverlapPanel";
import {
  MONTHLY_FREQUENCY_KEYS,
  zeroMonthlyFrequencyConstraints,
  maxMonthlyFrequencyConstraints,
  formatMonthlyConstraintCountsForTrace,
  resolveMonthlyCountsGate,
  describeMonthlyCountsGate,
} from "./lib/monthlyCountsGate";
import MonthlyDrawsSummaryPanel, { MONTHLY_DRAWS_STAGE_IDM_TARGET_ID, STAGE_EXPECTED_DRAW_COUNT_DEFAULT, normalizeStageExpectedDrawCount, type StageExpectedDrawCount, type AppliedBucketMixTarget, type MonthlyConstraintPayload, type MonthlyFrequencyConstraints, type MonthlyBucketSets, type MonthlyIdealDrawState, type StageIdealDrawState } from "./components/MonthlyDrawsSummaryPanel";
import { computeIdealMonthlyDraw, type MonthlyBucketKey } from "./lib/monthlyDrawSummary";
import MonthlyBucketTransitionLabPanel from "./components/MonthlyBucketTransitionLabPanel";
import { analyzeMonthlyBucketOriginProfile, formatOriginMix, matchesMonthlyOriginMix, monthlyOriginGenerationError, monthlyOriginSnapshot, normalizeMonthlyOriginTargetMode, originCountsToConstraints, resolveMonthlyOriginPlanning, type MonthlyOriginScope, type MonthlyOriginTargetMode } from "./lib/monthlyBucketOriginProfile";
import MonthlyOriginTargetControls from "./components/MonthlyOriginTargetControls";
import DecadeMonthlyBucketWatchPanel from "./components/DecadeMonthlyBucketWatchPanel";
import MonthlyFirstLastPanel from "./components/MonthlyFirstLastPanel";
import MonthlyDigitOccurrencePanel from "./components/MonthlyDigitOccurrencePanel";
import MonthEndCarryOverBucketsPanel from "./components/MonthEndCarryOverBucketsPanel";
import HotColdRankingPanel from "./components/HotColdRankingPanel";
import { AdjacentCombosPanel } from "./components/AdjacentCombosPanel";
import { applyOctagonalPostProcess } from "./octagonal";
import { PickSixPanel, type PickSixSource } from "./components/PickSixPanel";
import { buildWfmqyhNumberCounts } from "./lib/wfmqyhNumberCounts";
import { buildDecadeRollingAverages, DEFAULT_ROLLING_SPAN } from "./lib/decadeRollingAverage";
import { DrawBucketPatternPanel } from "./components/DrawBucketPatternPanel";
import { EndingDigitSequencePanel } from "./components/EndingDigitSequencePanel";
import {
  analyzeD1TerminalMomentum,
  buildEndingDigitMonthOptions,
  type D1TerminalMomentumStrength,
} from "./lib/endingDigitSequences";
import { buildD1TerminalMomentumGenerationProfile } from "./lib/d1TerminalMomentumInfluence";
import {
  analyzeBucketCoveragePlanner,
  BUCKET_COVERAGE_FULL_LIMIT,
  BUCKET_COVERAGE_SAMPLED_LIMIT,
  formatBucketCoveragePlannerTrace,
} from "./lib/monthlyBucketCoveragePlanner";
import DGAMonthlyBucketStateGrid from "./components/DGAMonthlyBucketStateGrid";
import { buildMonthlyBucketTimeline } from "./lib/monthlyBucketTimeline";
import { deriveMainConstraintExclusions } from "./lib/mainConstraintExclusions";
import {
  broadcastDrawHistoryUpdated,
  downloadCsvFallback,
  isFilePickerCancelError,
  parseCsv,
  pickCsvFile,
  toCsv,
  writeCsvToHandle,
} from "./lib/drawHistory";
import { validateDrawEntry, type DrawHistoryDateFormat } from "./lib/drawHistoryValidation";
import {
  analyzeDrawHistoryRows,
  applyAutomaticHistoryCorrections,
  buildHistoryExactKey,
  drawsFromRows,
  normalizeHistoryDate,
  rowsFromDraws,
  sortHistoryRows,
} from "./lib/drawHistoryReview";
import { clearCachedDrawHistory, saveCachedDrawHistory } from "./lib/historyPersistence";
import { useCsvHistoryTarget } from "./hooks/useCsvHistoryTarget";
import { readCsvHistoryTarget } from "./lib/csvHistoryTarget";
import {
  computeWeekdayWindfallPrizeDivision,
  rankWeekdayWindfallPrizeDivision,
  splitWeekdayWindfallRow,
} from "./lib/prizeDivisions";
import type { InitialDrawHistoryChoice } from "./lib/initialDrawHistory";
import {
  DIGIT_WIDTH_PERCENT_OPTIONS,
  deriveDigitWidthTargets,
  formatDigitWidthScopeLabel,
  type DigitWidthConstraintScope,
} from "./lib/digitWidthConstraint";
import {
  formatRepeatedTerminalDigitFamilyRule,
  normalizeRepeatedTerminalDigitFamilyMode,
  normalizeRepeatedTerminalDigitFamilyRule,
  normalizeRepeatedTerminalDigitFamilyScope,
  repeatedTerminalDigitFamilyMaxForScope,
  type RepeatedTerminalDigitFamilyMode,
  type RepeatedTerminalDigitFamilyScope,
} from "./lib/repeatedTerminalDigitFamilies";
import {
  normalizeHotColdGenerationNumbers,
  toggleHotColdExcludeSelection,
  toggleHotColdIncludeSelection,
} from "./lib/hotColdGenerationSelection";
import {
  formatUserExclusionReminder,
  normalizeUserExclusionLocks,
  removeUserExcludedNumbers,
} from "./lib/userExclusionLocks";
import { toggleUserSelectedNumber } from "./lib/userSelectedNumbers";
import { normalizeManualPrizeCheckNumbers } from "./lib/manualPrizeCheck";
import { buildNumberConflictLedger } from "./lib/numberConflictLedger";
import {
  DEFAULT_GENERATED_CANDIDATE_COUNT,
  getGeneratedCandidateCountWindowDefault,
  normalizeGeneratedCandidateCount,
} from "./lib/generatedCandidateCount";
import {
  generateRwR45Candidates,
  RWR45_CANDIDATE_COUNT,
} from "./lib/rwr45Candidates";
import {
  buildGenerationSessionMainKeySet,
  filterCandidatesForGenerationSession,
} from "./lib/generationSession";
import { analyzeSde1Hc3ContextBacktest } from "./lib/sde1Hc3ContextAdvice";
import {
  buildEffectiveMonthEndCarryOverWeights,
  buildMonthEndCarryOverWeighting,
  SELECTED_MONTH_END_CARRY_OVER_BOOST_FACTOR,
  scoreMonthEndCarryOverCandidate,
} from "./lib/monthEndCarryOver";
import { getHC3OverlapNumbers, getMostRecentDraw } from "./lib/recentDraws";
import {
  annotateCandidatesWithPreviousNeighbourShape,
} from "./lib/previousNeighbourShapeGuard";
import {
  buildPreviousNeighbourConstraintRows,
  countRequirementFromTargets,
  normalizePreviousNeighbourConstraintNumbers,
  togglePreviousNeighbourConstraintNumber as togglePreviousNeighbourConstraintTarget,
} from "./lib/previousNeighbourTargets";
import { buildLatestNeighbourStageMatchCompatibilityTrace } from "./lib/latestNeighbourStageMatchCompatibility";
import { analyzeLatestNeighbourSupport, type LatestNeighbourSupportMode } from "./lib/latestNeighbourSupport";
import {
  buildNeighbourProfileCloud,
  buildNeighbourProfileQuotaPlan,
  latestRealDrawNumbers,
  type NeighbourProfileCountScope,
} from "./lib/latestNeighbourProfileQuotas";
import NeighbourProfileDistributionPanel from "./components/candidates/NeighbourProfileDistributionPanel";
import { buildLatestNeighbourExactCountPlan, formatLatestNeighbourExactCounts, normalizeLatestNeighbourCountSettings } from "./lib/latestNeighbourExactCounts";
import { analyzeHotColdRankingProfile, normalizeHotColdRankingSettings, formatHotColdWindowChoiceLabel, parseHotColdWindowChoice } from "./lib/hotColdRanking";
import { buildPortfolioWindowShapeEvidence } from "./lib/portfolioWindowShape";
import { summarizeDrawHistoryProvenance } from "./lib/drawHistoryProvenance";
import { filterRealDrawHistory } from "./lib/realDrawHistory";
import { strictValidateDraws } from "./lib/strictDrawValidation";
import { formatWfmqyhDateRange } from "./lib/wfmqyhWindowDateRange";
import { drawResultTemperatureStyle } from "./lib/drawResultTemperature";
import { getLatestObservedMonthDrawCount } from "./lib/repeatWindowDefault";
import {
  filterRowsForHistoryBaselines,
  getExcludedMonthLabelsForHistoryBaselines,
} from "./lib/monthlyAverageScope";
import {
  loadFavoritePanelIds,
  normalizeFavoritePanelIds,
  saveFavoritePanelIds,
} from "./lib/panelFavorites";
import { dateFromMonthLabel } from "./lib/planningDrawContext";
import { findNextHistoryDrawDate } from "./lib/drawHistoryNextDraw";
import { PREDICTION_JOURNAL_SELECTION_REASON_LABELS, drawFingerprint, buildPredictionJournalEntry, loadPredictionJournalEntries, savePredictionJournalEntries } from "./lib/predictionJournal";
import {
  appendPredictionCaptureRun,
  createPredictionCaptureSession,
  normalizePredictionCaptureGame,
  setPredictionCaptureSessionStatus,
  type PredictionCaptureAction,
  type PredictionCaptureBatch,
  type PredictionCaptureSession,
} from "./lib/predictionCapture";
import {
  clearPredictionCaptureSession,
  loadPredictionCaptureSession,
  savePredictionCaptureSession,
} from "./lib/predictionCaptureStorage";

type DgaHeatmapViewMode = "temperature" | "monthlyBucketState";
type TemperatureMetricMode = "ema" | "recency" | "hybrid";

const DGA_HEATMAP_GUTTER = 15;

const normalizeTemperatureMetricMode = (
  value: unknown,
  fallback: TemperatureMetricMode = "hybrid",
): TemperatureMetricMode => (
  value === "ema" || value === "recency" || value === "hybrid" ? value : fallback
);

const normalizeTemperatureOverlayMode = (value: unknown): TemperatureOverlayMode => (
  value === "compact" || value === "detailed" ? value : "off"
);

const formatTemperatureMetricLabel = (metric: TemperatureMetricMode): string => {
  if (metric === "ema") return "EMA";
  if (metric === "recency") return "Recency";
  return "Hybrid";
};

type MonthEndCarryOverStrength = "light" | "normal" | "strong";
type SelectedCarryOverBoostMode = "normal" | "strong" | "nearForced";
const latestNeighbourSupportModeLabel = (mode: LatestNeighbourSupportMode): string => (
  mode === "pm1pm2" ? "±1/±2" : "±1"
);
const latestNeighbourSupportTraceLabel = (mode: LatestNeighbourSupportMode): string => (
  mode === "pm1pm2" ? "LD±1/±2" : "LD±1"
);
const normalizeLatestNeighbourSupportMode = (value: unknown): LatestNeighbourSupportMode => (
  value === "pm1pm2" ? "pm1pm2" : "pm1"
);

const MONTH_END_CARRY_OVER_STRENGTHS: Record<MonthEndCarryOverStrength, {
  label: string;
  factorScale: number;
  rankingWeight: number;
}> = {
  light: { label: "Light", factorScale: 0.5, rankingWeight: 0.05 },
  normal: { label: "Normal", factorScale: 1, rankingWeight: 0.15 },
  strong: { label: "Strong", factorScale: 1.5, rankingWeight: 0.3 },
};

const SELECTED_CARRY_OVER_BOOSTS: Record<SelectedCarryOverBoostMode, {
  label: string;
  factor: number;
}> = {
  normal: { label: "Normal", factor: 10 },
  strong: { label: "Strong", factor: 100 },
  nearForced: { label: "Near-forced", factor: SELECTED_MONTH_END_CARRY_OVER_BOOST_FACTOR },
};

const normalizeMonthEndCarryOverStrength = (value: unknown): MonthEndCarryOverStrength => (
  value === "light" || value === "strong" ? value : "normal"
);

const normalizeSelectedCarryOverBoostMode = (value: unknown): SelectedCarryOverBoostMode => (
  value === "normal" || value === "nearForced" ? value : "strong"
);

const formatScoringInfluenceLabel = (value: ScoringGenerationInfluence): string => (
  value === "off" ? "Off" : `${value.slice(0, 1).toUpperCase()}${value.slice(1)}`
);

const formatD1TerminalMomentumStrength = (value: D1TerminalMomentumStrength): string => (
  value === "off" ? "Off" : `${value.slice(0, 1).toUpperCase()}${value.slice(1)}`
);

const RDY_WEIGHT_KEYS = ["idm", "conv", "oga"] as const;
type RdyWeightKey = typeof RDY_WEIGHT_KEYS[number];
type RdyWeightOffState = Record<RdyWeightKey, boolean>;

const DEFAULT_RDY_WEIGHTS: ReadinessWeights = {
  idm: 0,
  conv: 0,
  oga: 0,
};

const DEFAULT_RDY_WEIGHT_OFF_STATE: RdyWeightOffState = {
  idm: true,
  conv: true,
  oga: true,
};

const RDY_WEIGHT_COPY: Record<RdyWeightKey, {
  shortLabel: string;
  label: string;
  help: string;
}> = {
  idm: {
    shortLabel: "IDM",
    label: "Ideal Draw Match",
    help: "Bucket composition similarity to the active IDM target shown here. A Bucket Mix Apply row overrides the robust ideal draw target. Descriptive alignment only, not a win forecast.",
  },
  conv: {
    shortLabel: "Conv",
    label: "Convergence",
    help: "SSD reduction between the current and target bucket distributions. Direction is ignored; magnitude is the signal.",
  },
  oga: {
    shortLabel: "OGA",
    label: "Number-group score",
    help: "Historical percentile of the OGA number-group frequency score. Not geometric distance, symmetry or a calibrated forecast.",
  },
};

const cloneDefaultRdyWeights = (): ReadinessWeights => ({ ...DEFAULT_RDY_WEIGHTS });
const cloneDefaultRdyWeightOffState = (): RdyWeightOffState => ({ ...DEFAULT_RDY_WEIGHT_OFF_STATE });

const normalizeRdyWeights = (input: unknown): ReadinessWeights => {
  const source = input && typeof input === "object" ? input as Partial<Record<RdyWeightKey, unknown>> : {};
  return RDY_WEIGHT_KEYS.reduce<ReadinessWeights>((next, key) => {
    const numeric = Number(source[key] ?? DEFAULT_RDY_WEIGHTS[key]);
    next[key] = Number.isFinite(numeric) ? Math.max(0, Math.min(1, numeric)) : DEFAULT_RDY_WEIGHTS[key];
    return next;
  }, cloneDefaultRdyWeights());
};

const normalizeRdyWeightOffState = (input: unknown): RdyWeightOffState => {
  const source = input && typeof input === "object" ? input as Partial<Record<RdyWeightKey, unknown>> : {};
  return RDY_WEIGHT_KEYS.reduce<RdyWeightOffState>((next, key) => {
    next[key] = typeof source[key] === "boolean" ? !!source[key] : DEFAULT_RDY_WEIGHT_OFF_STATE[key];
    return next;
  }, cloneDefaultRdyWeightOffState());
};

const READINESS_HARD_FILTER_KEYS = ["idm", "conv", "oga"] as const;
type ReadinessHardFilterKey = typeof READINESS_HARD_FILTER_KEYS[number];

interface ReadinessHardFilterRule {
  enabled: boolean;
  thresholdPercent: number;
}

type ReadinessHardFilterState = Record<ReadinessHardFilterKey, ReadinessHardFilterRule>;
type ReadinessHardFilterRejects = Record<ReadinessHardFilterKey, number>;

const DEFAULT_READINESS_HARD_FILTERS: ReadinessHardFilterState = {
  idm: { enabled: false, thresholdPercent: 0 },
  conv: { enabled: false, thresholdPercent: 0 },
  oga: { enabled: false, thresholdPercent: 0 },
};

const READINESS_HARD_FILTER_LABELS: Record<ReadinessHardFilterKey, string> = {
  idm: "IDM",
  conv: "Conv",
  oga: "OGA",
};

const READINESS_HARD_FILTER_COPY: Record<ReadinessHardFilterKey, {
  label: string;
  help: string;
}> = {
  idm: {
    label: "IDM minimum",
    help: "Rejects candidates below this Ideal Draw Match percentage. IDM is descriptive bucket alignment, not a win probability.",
  },
  conv: {
    label: "Conv impact minimum",
    help: "Rejects candidates below this pool-normalised absolute Conv impact. Direction is ignored because Conv direction is not predictive.",
  },
  oga: {
    label: "OGA component minimum",
    help: "Rejects candidates below this Rdy-normalised OGA component. This is OGA similarity, not raw OGA percentile.",
  },
};

const cloneDefaultReadinessHardFilters = (): ReadinessHardFilterState => ({
  idm: { ...DEFAULT_READINESS_HARD_FILTERS.idm },
  conv: { ...DEFAULT_READINESS_HARD_FILTERS.conv },
  oga: { ...DEFAULT_READINESS_HARD_FILTERS.oga },
});

const clampPercent = (value: unknown, fallback = 0): number => {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.max(0, Math.min(100, Math.round(numeric)));
};

const clampDgaMonthlyBucketStateOpacity = (value: unknown): number => {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return 1;
  return Math.max(0.25, Math.min(1, Math.round(numeric * 20) / 20));
};

const normalizeReadinessHardFilters = (input: unknown): ReadinessHardFilterState => {
  const defaults = cloneDefaultReadinessHardFilters();
  if (!input || typeof input !== "object") return defaults;
  const source = input as Partial<Record<ReadinessHardFilterKey, Partial<ReadinessHardFilterRule>>>;
  READINESS_HARD_FILTER_KEYS.forEach((key) => {
    const rule = source[key];
    if (!rule || typeof rule !== "object") return;
    const enabled = !!rule.enabled;
    defaults[key] = {
      enabled,
      thresholdPercent: enabled ? clampPercent(rule.thresholdPercent, 0) : 0,
    };
  });
  return defaults;
};

const formatReadinessHardFilterSummary = (filters: ReadinessHardFilterState): string => {
  const active = READINESS_HARD_FILTER_KEYS
    .filter((key) => filters[key].enabled)
    .map((key) => `${READINESS_HARD_FILTER_LABELS[key]}>=${filters[key].thresholdPercent}%`);
  return active.length ? active.join(" · ") : "off";
};

const emptyReadinessHardFilterRejects = (): ReadinessHardFilterRejects => ({
  idm: 0,
  conv: 0,
  oga: 0,
});

const totalReadinessHardFilterRejects = (rejects: ReadinessHardFilterRejects): number => (
  READINESS_HARD_FILTER_KEYS.reduce((sum, key) => sum + rejects[key], 0)
);

const toNineBucketDistribution = (values: readonly number[] | null | undefined): number[] | null => {
  if (!Array.isArray(values) || values.length === 0) return null;
  const next = Array(9).fill(0);
  values.slice(0, 9).forEach((value, index) => {
    next[index] = Number.isFinite(value) ? Math.max(0, value) : 0;
  });
  return next;
};

const buildNumberToMonthlyBucketMap = (bucketSets: MonthlyBucketSets | null | undefined): Map<number, number> | null => {
  if (!bucketSets) return null;
  const numberToBucket = new Map<number, number>();
  const sets = [
    bucketSets.undrawn,
    bucketSets.times1,
    bucketSets.times2,
    bucketSets.times3,
    bucketSets.times4,
    bucketSets.times5,
    bucketSets.times6,
    bucketSets.times7,
    bucketSets.times8,
  ];
  sets.forEach((set, bucketIndex) => {
    set.forEach((number) => numberToBucket.set(number, bucketIndex));
  });
  return numberToBucket;
};

const distributionFromBucketMap = (numberToBucket: Map<number, number> | null): number[] | null => {
  if (!numberToBucket) return null;
  const distribution = Array(9).fill(0);
  numberToBucket.forEach((bucket) => {
    if (bucket >= 0 && bucket <= 8) distribution[bucket] += 1;
  });
  return distribution;
};

const targetDistributionFromMonthlyAverages = (monthlyAvgBuckets: { times: number; avg: number }[]): number[] | null => {
  if (!monthlyAvgBuckets.length) return null;
  const rawDistribution = Array(9).fill(0);
  monthlyAvgBuckets.forEach((bucket) => {
    const bucketIndex = Math.min(Math.max(0, Math.floor(bucket.times)), 8);
    if (bucketIndex > 0 && Number.isFinite(bucket.avg)) rawDistribution[bucketIndex] += bucket.avg;
  });
  const distribution = rawDistribution.map((value, index) => (index > 0 ? Math.round(value) : 0));
  const drawnTotal = distribution.slice(1).reduce((sum, value) => sum + value, 0);
  distribution[0] = Math.max(0, 45 - drawnTotal);
  return distribution;
};

const sumSquaredDistance = (left: number[], right: number[]): number => {
  let sum = 0;
  for (let index = 0; index < left.length; index += 1) {
    const delta = (left[index] ?? 0) - (right[index] ?? 0);
    sum += delta * delta;
  }
  return sum;
};

const scoreCandidateIdealDrawMatch = (
  numbers: number[],
  numberToBucket: Map<number, number>,
  idealDrawComposition: number[],
): number | null => {
  const candidateComposition = Array(9).fill(0);
  numbers.forEach((number) => {
    const bucket = numberToBucket.get(number);
    if (bucket !== undefined) candidateComposition[bucket] += 1;
  });
  let totalDiff = 0;
  for (let index = 0; index < 9; index += 1) {
    totalDiff += Math.abs(candidateComposition[index] - (idealDrawComposition[index] ?? 0));
  }
  return Math.max(0, 1 - totalDiff / 16);
};

const scoreCandidateConvergence = (
  numbers: number[],
  numberToBucket: Map<number, number>,
  currentDistribution: number[],
  targetDistribution: number[],
  preDrawDistance: number,
): number | null => {
  const postDistribution = [...currentDistribution];
  numbers.forEach((number) => {
    const bucket = numberToBucket.get(number);
    if (bucket === undefined) return;
    postDistribution[bucket] -= 1;
    postDistribution[Math.min(bucket + 1, 8)] += 1;
  });
  return preDrawDistance - sumSquaredDistance(postDistribution, targetDistribution);
};

interface ApplyReadinessHardFiltersContext {
  monthlyBuckets: MonthlyBucketSets | null | undefined;
  monthlyIdealDrawState: MonthlyIdealDrawState | null;
  idmTargetComposition?: number[] | null;
  monthlyAvgBuckets: { times: number; avg: number }[];
  historyForOga: Draw[];
  ogaRefScores: number[];
  ogaSpokeCount: number;
  trustCandidateOgaScores?: boolean;
}

interface ApplyReadinessHardFiltersResult {
  candidates: CandidateSet[];
  rejects: ReadinessHardFilterRejects;
  skipped: string[];
}

const applyReadinessHardFiltersToCandidates = (
  candidates: CandidateSet[],
  filters: ReadinessHardFilterState,
  context: ApplyReadinessHardFiltersContext,
): ApplyReadinessHardFiltersResult => {
  const activeKeys = READINESS_HARD_FILTER_KEYS.filter((key) => filters[key].enabled);
  if (!activeKeys.length || !candidates.length) {
    return { candidates, rejects: emptyReadinessHardFilterRejects(), skipped: [] };
  }

  const rejects = emptyReadinessHardFilterRejects();
  const skipped: string[] = [];
  const bucketSets = context.monthlyIdealDrawState?.bucketSets ?? context.monthlyBuckets ?? null;
  const numberToBucket = buildNumberToMonthlyBucketMap(bucketSets);
  const currentDistribution = distributionFromBucketMap(numberToBucket);
  const targetDistribution = toNineBucketDistribution(context.monthlyIdealDrawState?.targetDistribution)
    ?? targetDistributionFromMonthlyAverages(context.monthlyAvgBuckets);
  const idealDrawComposition = toNineBucketDistribution(context.idmTargetComposition)
    ?? toNineBucketDistribution(context.monthlyIdealDrawState?.idealDrawBucketCounts)
    ?? (currentDistribution && targetDistribution
      ? computeIdealMonthlyDraw({
        currentDistribution,
        targetDistribution,
        drawSize: 8,
      }).bucketCounts.map(({ count }) => count)
      : null);

  const idmScoresAvailable = !filters.idm.enabled || !!(numberToBucket && idealDrawComposition);
  const convScoresAvailable = !filters.conv.enabled || !!(numberToBucket && currentDistribution && targetDistribution);
  if (!idmScoresAvailable) {
    if (filters.idm.enabled) skipped.push("IDM skipped: monthly bucket ideal state unavailable");
  }
  if (!convScoresAvailable) {
    if (filters.conv.enabled) skipped.push("Conv skipped: monthly bucket target state unavailable");
  }

  const idmScores = new Map<number, number>();
  const convRawScores = new Map<number, number>();
  let maxAbsConv = 0;
  const preDrawDistance = currentDistribution && targetDistribution
    ? sumSquaredDistance(currentDistribution, targetDistribution)
    : 0;
  if (numberToBucket && (idmScoresAvailable || convScoresAvailable)) {
    candidates.forEach((candidate, index) => {
      const numbers = [...candidate.main, ...candidate.supp];
      if (filters.idm.enabled && idmScoresAvailable && idealDrawComposition) {
        const idmScore = scoreCandidateIdealDrawMatch(numbers, numberToBucket, idealDrawComposition);
        if (idmScore !== null) idmScores.set(index, idmScore);
      }
      if (filters.conv.enabled && convScoresAvailable && currentDistribution && targetDistribution) {
        const convScore = scoreCandidateConvergence(numbers, numberToBucket, currentDistribution, targetDistribution, preDrawDistance);
        if (convScore !== null) {
          convRawScores.set(index, convScore);
          maxAbsConv = Math.max(maxAbsConv, Math.abs(convScore));
        }
      }
    });
  }

  const ogaReferenceScores = context.ogaRefScores.filter((score) => Number.isFinite(score));
  const ogaScoresAvailable = !filters.oga.enabled || (context.historyForOga.length > 0 && ogaReferenceScores.length > 0);
  if (!ogaScoresAvailable) {
    skipped.push("OGA skipped: OGA reference history unavailable");
  }

  const ogaSimilarityScores = new Map<number, number>();
  if (filters.oga.enabled && ogaScoresAvailable) {
    candidates.forEach((candidate, index) => {
      const numbers = [...candidate.main, ...candidate.supp];
      const candidateOga = context.trustCandidateOgaScores && Number.isFinite(candidate.ogaScore)
        ? candidate.ogaScore as number
        : computeOGA(numbers, context.historyForOga, context.ogaSpokeCount);
      const candidatePercentile = context.trustCandidateOgaScores && Number.isFinite(candidate.ogaPercentile)
        ? candidate.ogaPercentile as number
        : getOGAPercentile(candidateOga, ogaReferenceScores);
      ogaSimilarityScores.set(index, ogaPercentileToSimilarity(candidatePercentile));
    });
  }

  const filtered = candidates.filter((_candidate, index) => {
    if (filters.idm.enabled && idmScoresAvailable) {
      const idmScore = idmScores.get(index);
      if (idmScore === undefined || idmScore * 100 < filters.idm.thresholdPercent) {
        rejects.idm += 1;
        return false;
      }
    }
    if (filters.conv.enabled && convScoresAvailable) {
      const rawConv = convRawScores.get(index);
      const convPercent = maxAbsConv > 0 && rawConv !== undefined ? (Math.abs(rawConv) / maxAbsConv) * 100 : 0;
      if (rawConv === undefined || convPercent < filters.conv.thresholdPercent) {
        rejects.conv += 1;
        return false;
      }
    }
    if (filters.oga.enabled && ogaScoresAvailable) {
      const ogaSimilarity = ogaSimilarityScores.get(index);
      if (ogaSimilarity === undefined || ogaSimilarity * 100 < filters.oga.thresholdPercent) {
        rejects.oga += 1;
        return false;
      }
    }
    return true;
  });

  return { candidates: filtered, rejects, skipped };
};

type GenerationRejectionStats = GenerateCandidatesResult["rejectionStats"];

const FULL_GENERATED_CANDIDATE_NUMBER_COUNT = 8;
const USER_SELECTION_GENERATION_BLOCK_MESSAGE =
  "Can't create an 8-number candidate from the user selection. Select at least 8 numbers, or turn off Exclude unselected.";
const ACTIVE_SETUP_PROVENANCE_TARGET_IDS = {
  historySource: "panel-windowed-draw-filtering",
  filtersDistance: "windfall-generation-hard-filters",
  recencyLatestDraw: "windfall-generation-recency-latest-draw",
  geometryPattern: "windfall-generation-engine-ranking",
  endingBuckets: "windfall-generation-ending-digits-buckets",
  monthlyCarryOver: "windfall-generation-monthly-timing-bias",
} as const;
type ActiveSetupProvenanceTarget = keyof typeof ACTIVE_SETUP_PROVENANCE_TARGET_IDS;
const ACTIVE_SETUP_SHAPE_BUCKET_CARD_ID = "windfall-generation-shape-bucket-quotas";
const MONTHLY_TRANSITION_GOVERNOR_TARGET_ID = "windfall-monthly-transition-governor";
const GENERATION_SETUP_SUMMARY_TARGET_IDS = {
  forcedExcluded: "windfall-generation-forced-excluded-report",
  ratios: "windfall-generation-odd-even-ratios",
  compositionQuotas: "panel-odd-even-ratio-filters",
  terminalShapes: "windfall-terminal-shape-quotas",
  terminalRuns: "windfall-terminal-run-quotas",
  selectedTerminal: "generated-selected-terminal-rules",
  endingDigits: ACTIVE_SETUP_PROVENANCE_TARGET_IDS.endingBuckets,
  overlap: ACTIVE_SETUP_PROVENANCE_TARGET_IDS.recencyLatestDraw,
  numbersDiagnostic: "windfall-generation-numbers-diagnostic",
  ogaForecast: "windfall-generation-oga-forecast",
  droughtGovernor: "windfall-generation-drought-governor",
  monthlyTransition: MONTHLY_TRANSITION_GOVERNOR_TARGET_ID,
  d1Sgi: "windfall-generation-d1-sgi",
  latestNeighbour: "windfall-generation-latest-neighbour-support",
  readinessFilters: "windfall-generation-readiness-hard-filters",
  carryOver: "windfall-generation-month-end-carry-over",
  stageIdm: MONTHLY_DRAWS_STAGE_IDM_TARGET_ID,
  monthlyOrigin: "monthly-bucket-origin-profile",
  bucketPlan: "windfall-generation-bucket-coverage-planner",
} as const;
type GenerationSetupSummaryTarget = keyof typeof GENERATION_SETUP_SUMMARY_TARGET_IDS;

const formatTracePairs = (pairs: Array<[string, number | string]>): string => (
  pairs.map(([label, value]) => `${label}:${value}`).join(" · ")
);

const formatTraceNumberPreview = (numbers: readonly number[], limit = 18): string => {
  if (!numbers.length) return "none";
  const sorted = Array.from(new Set(numbers)).sort((a, b) => a - b);
  const preview = sorted.slice(0, limit).join(", ");
  return sorted.length > limit ? `${preview}, +${sorted.length - limit} more` : preview;
};

const formatGenerationTraceLines = (options: {
  label: string;
  requested: number;
  kept: number;
  elapsedMs: number;
  stats: GenerationRejectionStats;
  monthlyRejects: number;
  prizeRejects: number;
  capRejects: number;
  readinessRejects?: number;
  poolSize?: number;
  overgenFactor?: number;
  filteredCount?: number;
  budget?: number;
}): string[] => {
  const {
    label,
    requested,
    kept,
    elapsedMs,
    stats,
    monthlyRejects,
    prizeRejects,
    capRejects,
    readinessRejects,
    poolSize,
    overgenFactor,
    filteredCount,
    budget,
  } = options;
  const poolSummary = poolSize !== undefined
    ? `, pool ${poolSize}${overgenFactor !== undefined ? ` (overgen ${overgenFactor}x)` : ""}${filteredCount !== undefined ? ` -> filtered ${filteredCount}` : ""}`
    : "";
  const budgetSummary = budget !== undefined ? `, budget ${budget}` : "";

  return [
    `[TRACE] ${label}: requested ${requested}${poolSummary} -> kept ${kept} (accepted ${stats.accepted}/${stats.totalAttempts} attempts${budgetSummary}) in ${elapsedMs}ms`,
    `[TRACE] ${label} Rejects · hard filters: ${formatTracePairs([
      ["exclusions", stats.exclusions],
      ["sum", stats.sumRange],
      ["div5", stats.div5],
      ["entropy", stats.entropy],
      ["hamming", stats.hamming],
      ["jaccard", stats.jaccard],
    ])}`,
    `[TRACE] ${label} Rejects · digit buckets: ${formatTracePairs([
      ["end0", stats.mainZeroSet],
      ["end1", stats.mainOneSet],
      ["end2", stats.mainTwoSet],
      ["end3", stats.mainThreeSet],
      ["end4", stats.mainFourSet],
      ["end5", stats.mainFiveSet],
      ["end6", stats.mainSixSet],
      ["end7", stats.mainSevenSet],
      ["end8", stats.mainEightSet],
      ["end9", stats.mainNineSet],
      ["digitWidth", stats.digitWidth],
      ["repFamilies", stats.repeatedTerminalFamilies],
      ["terminalShapes", stats.terminalShapes ?? 0],
      ["terminalRuns", stats.terminalRuns ?? 0],
    ])}`,
    `[TRACE] ${label} Rejects · shape/recency: ${formatTracePairs([
      ["oddEven", stats.oddEven],
      ["tricky", stats.tricky],
      ["repeat", stats.repeatUnion],
      ["ld±1", stats.latestNeighbourSupport],
      ["strictDrought", stats.strictDroughtQuota],
      ["empDrought", stats.empiricalDroughtQuota],
      ["recMin", stats.minRecent],
      ["recMax", stats.maxLastDraw],
      ["recBias", stats.recentBias],
      ["trend", stats.trendRatio],
      ["pattern", stats.patternConstraint],
      ["ogaBias", stats.ogaBias],
    ])}`,
    `[TRACE] ${label} Rejects · post filters: ${formatTracePairs([
      ["monthly", monthlyRejects],
      ["readiness", readinessRejects ?? 0],
      ["prize", prizeRejects],
      ["ogaCap", capRejects],
    ])}`,
  ];
};


const custom: ZoneGroups = [
  [1, 2, 3, 4, 5],
  [6, 7, 8, 9, 10],
  [11, 12, 13, 14, 15],
  [16, 17, 18, 19, 20],
  [21, 22, 23, 24, 25],
  [26, 27, 28, 29, 30],
  [31, 32, 33, 34, 35],
  [36, 37, 38, 39, 40],
  [41, 42, 43, 44, 45],
];

const WINDOW_OPTIONS = [
  { key: "W", label: "Weekly (3 draws)", size: 3 },
  { key: "F", label: "Fortnight (6 draws)", size: 6 },
  { key: "M", label: "Month (13 draws)", size: 13 },
  { key: "Q", label: "Quarter (36 draws)", size: 36 },
  { key: "Y", label: "Year (156 draws)", size: 156 },
  { key: "H", label: "History (all draws)", size: null },
  { key: "Custom", label: "Custom", size: null },
];

const NUM_MAINS = 6;
const NUM_SUPPS = 2;
const MAIN_MIN = 1;
const MAIN_MAX = 45;
const MIN_VALID_DRAWS = 45;
const API_URL =
  "https://api.thelott.com/sales/vmax/web/data/lotto/results?companyId=Tatts&productId=WeekdayWindfall&maxDrawCount=50";
const DEFAULT_ATTEMPT_MULTIPLIER = 400;
const MAX_DROUGHT_BREAK_FORCED_NUMBERS = 3;
const STRICT_DROUGHT_QUOTA_TOP_K = 8;

const dateFormatForDrawHistory = (draws: readonly Draw[]): DrawHistoryDateFormat => (
  draws.some((draw) => typeof draw.date === "string" && draw.date.includes("/")) ? "mdyy" : "iso"
);

const formatDroughtQuotaPct = (value: number): string => `${(value * 100).toFixed(1)}%`;
const formatDroughtQuotaPp = (value: number): string => {
  const rounded = Math.abs(value) < 0.0005 ? 0 : value;
  return `${rounded >= 0 ? "+" : ""}${(rounded * 100).toFixed(1)}pp`;
};

const droughtQuotaReplayRowStyle = (lift: number): React.CSSProperties => {
  const isPositiveOrNeutral = lift >= -0.0005;
  return {
  display: "grid",
  gap: 2,
  padding: "5px 7px",
  borderRadius: 7,
  border: `1px solid ${isPositiveOrNeutral ? "#bbf7d0" : "#fecaca"}`,
  background: isPositiveOrNeutral ? "#f0fdf4" : "#fef2f2",
  color: isPositiveOrNeutral ? "#166534" : "#991b1b",
  minWidth: 92,
  };
};

const DroughtQuotaCountReplayRows: React.FC<{ rows: DroughtQuotaCountSummary[] }> = ({ rows }) => {
  const displayRows = rows.filter((row) => row.minCount > 0);
  if (!displayRows.length) {
    return <div style={{ color: "#64748b", fontSize: 11 }}>No count replay rows available yet.</div>;
  }
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
      {displayRows.map((row) => (
        <div key={row.minCount} style={droughtQuotaReplayRowStyle(row.lift)} title={`Observed ${row.observedCount} replay rows at or above this count.`}>
          <span style={{ fontWeight: 900 }}>≥{row.minCount}</span>
          <span>obs {formatDroughtQuotaPct(row.observedRate)}</span>
          <span>rand {formatDroughtQuotaPct(row.expectedRandomRate)}</span>
          <span>{formatDroughtQuotaPp(row.lift)}</span>
        </div>
      ))}
    </div>
  );
};

const MONTHLY_FREQUENCY_SHORT_LABELS: Record<keyof MonthlyFrequencyConstraints, string> = {
  undrawn: "0x",
  times1: "1x",
  times2: "2x",
  times3: "3x",
  times4: "4x",
  times5: "5x",
  times6: "6x",
  times7: "7x",
  times8: "8x+",
};

const monthlyFrequencyConstraintsSignature = (constraints: MonthlyFrequencyConstraints | null | undefined): string => (
  constraints ? MONTHLY_FREQUENCY_KEYS.map((key) => `${key}:${constraints[key]}`).join("|") : "null"
);

interface ReadinessIdmTarget {
  composition: number[];
  sourceLabel: string;
  detail: string;
  traceLabel: string;
}

const monthlyFrequencyConstraintsToDistribution = (
  counts: MonthlyFrequencyConstraints | null | undefined,
): number[] | null => {
  if (!counts) return null;
  const distribution = MONTHLY_FREQUENCY_KEYS.map((key) => {
    const value = Number(counts[key] ?? 0);
    return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
  });
  return distribution.some((value) => value > 0) ? distribution : null;
};

const formatBucketComposition = (composition: readonly number[] | null | undefined): string => {
  if (!composition?.length) return "unavailable";
  const parts = MONTHLY_FREQUENCY_KEYS
    .map((key, index) => ({ label: MONTHLY_FREQUENCY_SHORT_LABELS[key], count: composition[index] ?? 0 }))
    .filter(({ count }) => count > 0)
    .map(({ label, count }) => `${label} ${count}`);
  return parts.length ? parts.join(" · ") : "all zero";
};

const appliedBucketMixTargetAppSignature = (target: AppliedBucketMixTarget | null | undefined): string => (
  target
    ? [
      target.source,
      target.workingMonthLabel,
      target.expectedDrawCount,
      target.targetStageDrawCount,
      monthlyFrequencyConstraintsSignature(target.counts),
    ].join("::")
    : "null"
);

const monthlyBucketSetsSignature = (sets: MonthlyBucketSets | null | undefined): string => (
  sets
    ? MONTHLY_FREQUENCY_KEYS
      .map((key) => `${key}:${Array.from(sets[key]).sort((a, b) => a - b).join(",")}`)
      .join("|")
    : "null"
);

const sameNumberList = (
  left: readonly number[] | null | undefined,
  right: readonly number[] | null | undefined,
): boolean => {
  const leftValues = left ?? [];
  const rightValues = right ?? [];
  return leftValues.length === rightValues.length && leftValues.every((value, index) => value === rightValues[index]);
};

const keepExistingNumberListWhenEqual = (current: number[], next: number[]): number[] => (
  sameNumberList(current, next) ? current : next
);

const hasActiveTerminalCoordinationRuleForTrace = (
  options?: { maxCount?: number; countMode?: MainDigitCountMode; targetCount?: number; boost?: number; singleDigitBoost?: number; twoDigitBoost?: number },
): boolean => (
  typeof options?.maxCount === "number" ||
  (options?.countMode === "atLeast" || options?.countMode === "exactly" || options?.countMode === "atMost") ||
  [options?.boost, options?.singleDigitBoost, options?.twoDigitBoost].some((value) => {
    const numeric = Number(value);
    return Number.isFinite(numeric) && numeric > 0;
  })
);

const monthlyBucketLabelsSignature = (labels: Record<number, string>): string => (
  Object.entries(labels)
    .sort(([left], [right]) => Number(left) - Number(right))
    .map(([number, label]) => `${number}:${label}`)
    .join("|")
);

const monthlyNumberListSignature = (numbers: readonly number[] | null | undefined): string => (
  numbers ? numbers.join(",") : "null"
);

const monthlySelectionSignature = (
  selections: MonthlyConstraintPayload["selectedNumbersByBucket"] | null | undefined,
): string => (
  selections
    ? MONTHLY_FREQUENCY_KEYS.map((key) => `${key}:${selections[key].join(",")}`).join("|")
    : "null"
);

const monthlyConstraintPayloadAppSignature = (payload: MonthlyConstraintPayload | null | undefined): string => (
  payload
    ? [
      monthlyFrequencyConstraintsSignature(payload.constraints),
      monthlyBucketSetsSignature(payload.buckets),
      monthlySelectionSignature(payload.selectedNumbersByBucket),
      payload.selectedNumberBiasEnabled ? "bias-on" : "bias-off",
    ].join("::")
    : "null"
);

const monthlyAvgBucketsSignature = (rows: { times: number; avg: number }[] | null | undefined): string => (
  rows ? rows.map((row) => `${row.times}:${row.avg}`).join("|") : "null"
);

const monthlyIdealDrawStateAppSignature = (state: MonthlyIdealDrawState | null | undefined): string => (
  state
    ? [
      state.effectiveMonthLabel,
      state.effectiveMonthIsSynthetic ? "synthetic" : "observed",
      monthlyNumberListSignature(state.targetDistribution),
      monthlyNumberListSignature(state.idealDrawBucketCounts),
      monthlyBucketSetsSignature(state.bucketSets),
    ].join("::")
    : "null"
);

const stageIdealDrawStateAppSignature = (state: StageIdealDrawState | null | undefined): string => (
  state
    ? [
      state.workingMonthLabel,
      state.expectedDrawCount,
      state.targetStageDrawCount,
      state.completedDrawCount,
      state.comparableMonthCount,
      state.expectedDrawCountSource,
      monthlyNumberListSignature(state.currentDistribution),
      monthlyNumberListSignature(state.targetDistribution),
      monthlyNumberListSignature(state.idealDrawBucketCounts),
      state.warnings.join("|"),
      monthlyBucketSetsSignature(state.bucketSets),
    ].join("::")
    : "null"
);

const generationConstraintNumberBuckets = {
  main0: [10, 20, 30, 40],
  main1: [1, 11, 21, 31, 41],
  main2: [2, 12, 22, 32, 42],
  main3: [3, 13, 23, 33, 43],
  main4: [4, 14, 24, 34, 44],
  main5: [5, 15, 25, 35, 45],
  main6: [6, 16, 26, 36],
  main7: [7, 17, 27, 37],
  main8: [8, 18, 28, 38],
  main9: [9, 19, 29, 39],
} as const;

const generationConstraintDecadeBuckets = {
  decade0x: [1, 2, 3, 4, 5, 6, 7, 8, 9],
  decade1x: [10, 11, 12, 13, 14, 15, 16, 17, 18, 19],
  decade2x: [20, 21, 22, 23, 24, 25, 26, 27, 28, 29],
  decade3x: [30, 31, 32, 33, 34, 35, 36, 37, 38, 39],
  decade4x: [40, 41, 42, 43, 44, 45],
} as const;

type GenerationConstraintBucketKey = keyof typeof generationConstraintNumberBuckets;
type GenerationConstraintDecadeKey = keyof typeof generationConstraintDecadeBuckets;

type MainBucketBoostKind = "singleDigit" | "twoDigit";
type MainBucketBoostState = Record<GenerationConstraintBucketKey, {
  singleDigit: number;
  twoDigit: number;
}>;
type MainDigitCountMode = "off" | "atLeast" | "exactly" | "atMost";
type LastDrawOverlapRuleMode = "off" | "atLeast" | "exactly" | "atMost" | "customRange";

const mainDigitCountModeOptions: Array<{ value: MainDigitCountMode; label: string }> = [
  { value: "off", label: "Off" },
  { value: "atLeast", label: "At least" },
  { value: "exactly", label: "Exactly" },
  { value: "atMost", label: "At most" },
];

const repeatedTerminalFamilyModeOptions: Array<{ value: "off" | RepeatedTerminalDigitFamilyMode; label: string }> = [
  { value: "off", label: "Off" },
  { value: "atLeast", label: "At least" },
  { value: "exactly", label: "Exactly" },
  { value: "atMost", label: "At most" },
];

const repeatedTerminalFamilyScopeLabels: Record<RepeatedTerminalDigitFamilyScope, string> = {
  main: "Mains only",
  mainAndSupp: "Mains + supps",
};

const lastDrawOverlapModeOptions: Array<{ value: Exclude<LastDrawOverlapRuleMode, "customRange">; label: string }> = [
  { value: "off", label: "Off" },
  { value: "atLeast", label: "At least" },
  { value: "exactly", label: "Exactly" },
  { value: "atMost", label: "At most" },
];

const normalizeMainDigitCountMode = (value: unknown): MainDigitCountMode => (
  value === "atLeast" || value === "exactly" || value === "atMost" || value === "off"
    ? value
    : "atMost"
);

const formatMainDigitCountModeLabel = (mode: MainDigitCountMode): string => {
  if (mode === "atLeast") return "at least";
  if (mode === "exactly") return "exactly";
  if (mode === "atMost") return "at most";
  return "off";
};

const formatLastDrawOverlapModeLabel = (mode: LastDrawOverlapRuleMode): string => {
  if (mode === "atLeast") return "at least";
  if (mode === "exactly") return "exactly";
  if (mode === "atMost") return "at most";
  if (mode === "customRange") return "between";
  return "off";
};

const clampLastDrawOverlapCount = (value: unknown, mode: LastDrawOverlapRuleMode): number => {
  const numeric = Number(value);
  const whole = Number.isFinite(numeric) ? Math.trunc(numeric) : 0;
  const lower = mode === "atLeast" ? 1 : 0;
  return Math.max(lower, Math.min(8, whole));
};

const deriveLastDrawOverlapMode = (
  minMatches: number,
  maxEnabled: boolean,
  maxMatches: number,
): LastDrawOverlapRuleMode => {
  const min = clampLastDrawOverlapCount(minMatches, "off");
  const max = clampLastDrawOverlapCount(maxMatches, "off");
  if (min === 0 && !maxEnabled) return "off";
  if (maxEnabled && min > 0 && max === min) return "exactly";
  if (maxEnabled && min === 0) return "atMost";
  if (!maxEnabled && min > 0) return "atLeast";
  return "customRange";
};

const getLastDrawOverlapDisplayCount = (
  mode: LastDrawOverlapRuleMode,
  minMatches: number,
  maxMatches: number,
): number => {
  if (mode === "atLeast" || mode === "exactly" || mode === "customRange") {
    return clampLastDrawOverlapCount(minMatches, mode);
  }
  if (mode === "atMost") return clampLastDrawOverlapCount(maxMatches, mode);
  return clampLastDrawOverlapCount(maxMatches, "exactly");
};

const formatLastDrawOverlapRuleSummary = (
  mode: LastDrawOverlapRuleMode,
  minMatches: number,
  maxMatches: number,
): string => {
  if (mode === "off") return "off";
  const min = clampLastDrawOverlapCount(minMatches, mode);
  const max = clampLastDrawOverlapCount(maxMatches, "off");
  if (mode === "customRange") return `between ${min}-${max}`;
  return `${formatLastDrawOverlapModeLabel(mode)} ${getLastDrawOverlapDisplayCount(mode, min, max)}`;
};

const buildMainDigitGenerationOption = (
  enabled: boolean,
  mode: MainDigitCountMode,
  count: number,
  boosts: { singleDigit: number; twoDigit: number },
) => {
  const activeMode = enabled && mode !== "off" ? mode : undefined;
  return {
    countMode: activeMode,
    targetCount: activeMode ? count : undefined,
    maxCount: activeMode === "atMost" ? count : undefined,
    singleDigitBoost: boosts.singleDigit,
    twoDigitBoost: boosts.twoDigit,
  };
};

const defaultMainBucketBoosts: MainBucketBoostState = {
  main0: { singleDigit: 0, twoDigit: 0 },
  main1: { singleDigit: 0, twoDigit: 0 },
  main2: { singleDigit: 0, twoDigit: 0 },
  main3: { singleDigit: 0, twoDigit: 0 },
  main4: { singleDigit: 0, twoDigit: 0 },
  main5: { singleDigit: 0, twoDigit: 0 },
  main6: { singleDigit: 0, twoDigit: 0 },
  main7: { singleDigit: 0, twoDigit: 0 },
  main8: { singleDigit: 0, twoDigit: 0 },
  main9: { singleDigit: 0, twoDigit: 0 },
};

const defaultMainDecadeBiases: Record<GenerationConstraintDecadeKey, number> = {
  decade0x: 0,
  decade1x: 0,
  decade2x: 0,
  decade3x: 0,
  decade4x: 0,
};

const defaultKnobs: Knobs = {
  enableSDE1: false,
  enableHC3: false,
  enableOGA: false,
  enableGPWF: false,
  enableEntropy: false,
  enableHamming: false,
  enableJaccard: false,
  F: 0.03,
  M: 0.8,
  Q: 0.4,
  Y: 0.1,
  Historical_Weight: 0.05,
  gpwf_window_size: 27,
  gpwf_bias_factor: 0.05,
  gpwf_floor: 0.5,
  gpwf_scale_multiplier: 0.7,
  lambda: 0.85,
  octagonal_top: 9,
  exact_set_override: false,
  hamming_relax: false,
  gpwf_targeted_mode: false,
};

function computeNumberTrends(history: Draw[]): NumberTrend[] {
  const spans = {
    d3: 3, d9: 9, d15: 15, fortnight: 6, month: NUMBER_TREND_MONTH_DRAW_WINDOW, quarter: 36, year: 156, all: history.length,
  };
  const result: NumberTrend[] = [];
  for (let n = 1; n <= 45; n++) {
    const trend: NumberTrend = { number: n, d3: 0, d9: 0, d15: 0, fortnight: 0, month: 0, quarter: 0, year: 0, all: 0 };
    for (const [spanName, spanLen] of Object.entries(spans)) {
      const draws = history.slice(-spanLen);
      let count = 0;
      for (const draw of draws) {
        if (draw.main.includes(n) || draw.supp.includes(n)) count++;
      }
      (trend as any)[spanName] = count;
    }
    result.push(trend);
  }
  return result;
}
/**
 * Odd/even ratio distribution of the active window over all eight drawn numbers. This is the
 * measure the candidate quotas currently use. The six-main measure, which is the unit a
 * standard entry actually has, is shown alongside it for comparison.
 */
function computeOddEvenRatios(history: Draw[]): { ratio: string; count: number; percent: number }[] {
  return computeOddEvenRatioOptions(history, "all8").map((option) => ({
    ...option,
    percent: Math.round(option.percent),
  }));
}
function parseCsvDateToEpoch(s: string): number {
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split("-").map(Number);
    return new Date(y, m - 1, d).getTime();
  }
  const parts = s.split("/");
  if (parts.length >= 3) {
    const m = Number(parts[0]);
    const d = Number(parts[1]);
    let y = Number(parts[2]);
    if (y < 100) y = 2000 + y;
    return new Date(y, m - 1, d).getTime();
  }
  const t = Date.parse(s);
  return Number.isNaN(t) ? 0 : t;
}

function monthLabelForHistoryScope(draw: Draw): string | null {
  const epoch = parseCsvDateToEpoch(draw.date);
  if (!Number.isFinite(epoch) || epoch <= 0) return null;
  const date = new Date(epoch);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function AppInner(): JSX.Element {
  const { runGenerate, cancelGenerate, getGenerationSeed } = useGenerateWorker();
  const [history, setHistory] = useState<Draw[]>([]);
  const historyRevisionRef = useRef(0);
  const [isHistoryRefreshPending, startHistoryRefreshTransition] = useTransition();
  const [startupHistoryChoice, setStartupHistoryChoice] = useState<InitialDrawHistoryChoice | null>(null);
  const realHistoryResult = useMemo(
    () => filterRealDrawHistory(history, "app-wide evidence panels and generation weights"),
    [history],
  );
  const realHistory = realHistoryResult.history;
  const planningDrawContext = usePlanningDrawContext(realHistory);
  const currentMonthDecadeTotals = useMemo(
    () => countCurrentMonthDecades(history, planningDrawContext.todayIso),
    [history, planningDrawContext.todayIso],
  );
  const sde1Hc3ContextBacktest = useMemo(
    () => analyzeSde1Hc3ContextBacktest(realHistory, {
      targetDrawOrdinal: planningDrawContext.targetDrawOrdinal,
    }),
    [realHistory, planningDrawContext.targetDrawOrdinal],
  );
  const baselineHistoryScope = useMemo(() => {
    const rows = realHistory
      .map((draw) => ({ draw, monthLabel: monthLabelForHistoryScope(draw) }))
      .filter((row): row is { draw: Draw; monthLabel: string } => Boolean(row.monthLabel));
    const excludedMonthLabels = getExcludedMonthLabelsForHistoryBaselines(rows, (row) => row.monthLabel, row => row.draw.date);
    const historyForBaselines = filterRowsForHistoryBaselines(rows, (row) => row.monthLabel, row => row.draw.date).map((row) => row.draw);
    return {
      history: historyForBaselines,
      excludedMonthLabels,
    };
  }, [realHistory]);
  const baselineHistory = baselineHistoryScope.history;
  const baselineHistoryScopeLabel = baselineHistoryScope.excludedMonthLabels.length
    ? `Windfall baseline history (${baselineHistory.length} real draws; excludes ${baselineHistoryScope.excludedMonthLabels.join(", ")})`
    : `Windfall baseline history (${baselineHistory.length} real draws)`;
  const consecutiveRunMonthlyWatch = useMemo(
    () => analyzeConsecutiveRunMonthlyWatch(realHistory, { now: planningDrawContext.todayIso }),
    [realHistory, planningDrawContext.todayIso],
  );
  const [windowMode, setWindowMode] = useState<"W" | "F" | "M" | "Q" | "Y" | "H" | "Custom">("H");
  const [customDrawCount, setCustomDrawCount] = useState<number>(1);
  const [windowEnabled, setWindowEnabled] = useState<boolean>(true);

  const [drawWindowMode, setDrawWindowMode] = useState<"lastN" | "range">("lastN");
  const [rangeFrom, setRangeFrom] = useState<number>(1);
  const [rangeTo, setRangeTo] = useState<number>(history.length);

  useEffect(() => {
    if (!history.length) return;
    setRangeFrom((v) => Math.max(1, Math.min(v, history.length)));
    setRangeTo((v) => Math.max(rangeFrom, Math.min(v, history.length)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history.length]);

  const [knobs, setKnobs] = useState<Knobs>(defaultKnobs);
  const [gpwf_window_size, setGPWFWindowSize] = useState<number>(defaultKnobs.gpwf_window_size);
  const [gpwf_bias_factor, setGPWFBiasFactor] = useState<number>(defaultKnobs.gpwf_bias_factor);
  const [gpwf_floor, setGPWFFloor] = useState<number>(defaultKnobs.gpwf_floor);
  const [gpwf_scale_multiplier, setGPWFScaleMultiplier] = useState<number>(defaultKnobs.gpwf_scale_multiplier);

  const [rankingWeights, setRankingWeights] = useState<RankingWeights>({
      oga: 0.7,
      selHitsEnabled: false,
      sel: 0.2,
      recentHitsEnabled: false,
      recent: 0.1,
      selBonusThreshold: 3,
      selBonusWeight: 0,
    });
  const [selectedBoostEnabled, setSelectedBoostEnabled] = useState<boolean>(false);
  const [selectedBoostFactor, setSelectedBoostFactor] = useState<number>(2);
  const [weightedTargets, setWeightedTargets] = useState<Record<number, number>>({});
  const [batesParams, setBatesParams] = useState<Partial<BatesParameterSet>>({});
  const [probOverlay, setProbOverlay] = useState<{ pAtLeastRaw: number; pAtLeastWeighted: number; targetRaw: number; targetWeighted: number } | null>(null);

  const [entropyEnabled, setEntropyEnabled] = useState<boolean>(defaultKnobs.enableEntropy);
  const [hammingEnabled, setHammingEnabled] = useState<boolean>(defaultKnobs.enableHamming);
  const [jaccardEnabled, setJaccardEnabled] = useState<boolean>(defaultKnobs.enableJaccard);
  const [gpwfEnabled, setGPWFEnabled] = useState<boolean>(defaultKnobs.enableGPWF);
  const [entropyThreshold, setEntropyThreshold] = useState<number>(1.0);
  const [hammingThreshold, setHammingThreshold] = useState<number>(3);
  const [jaccardThreshold, setJaccardThreshold] = useState<number>(0.5);
  const [mainZeroSetEnabled, setMainZeroSetEnabled] = useState<boolean>(false);
  const [maxMainZeroSetCount, setMaxMainZeroSetCount] = useState<number>(0);
  const [mainZeroSetMode, setMainZeroSetMode] = useState<MainDigitCountMode>("atMost");
  const [mainFiveSetEnabled, setMainFiveSetEnabled] = useState<boolean>(false);
  const [maxMainFiveSetCount, setMaxMainFiveSetCount] = useState<number>(0);
  const [mainFiveSetMode, setMainFiveSetMode] = useState<MainDigitCountMode>("atMost");
  const [mainOneSetEnabled, setMainOneSetEnabled] = useState<boolean>(false);
  const [maxMainOneSetCount, setMaxMainOneSetCount] = useState<number>(0);
  const [mainOneSetMode, setMainOneSetMode] = useState<MainDigitCountMode>("atMost");
  const [mainTwoSetEnabled, setMainTwoSetEnabled] = useState<boolean>(false);
  const [maxMainTwoSetCount, setMaxMainTwoSetCount] = useState<number>(0);
  const [mainTwoSetMode, setMainTwoSetMode] = useState<MainDigitCountMode>("atMost");
  const [mainThreeSetEnabled, setMainThreeSetEnabled] = useState<boolean>(false);
  const [maxMainThreeSetCount, setMaxMainThreeSetCount] = useState<number>(0);
  const [mainThreeSetMode, setMainThreeSetMode] = useState<MainDigitCountMode>("atMost");
  const [mainFourSetEnabled, setMainFourSetEnabled] = useState<boolean>(false);
  const [maxMainFourSetCount, setMaxMainFourSetCount] = useState<number>(0);
  const [mainFourSetMode, setMainFourSetMode] = useState<MainDigitCountMode>("atMost");
  const [mainSixSetEnabled, setMainSixSetEnabled] = useState<boolean>(false);
  const [maxMainSixSetCount, setMaxMainSixSetCount] = useState<number>(0);
  const [mainSixSetMode, setMainSixSetMode] = useState<MainDigitCountMode>("atMost");
  const [mainSevenSetEnabled, setMainSevenSetEnabled] = useState<boolean>(false);
  const [maxMainSevenSetCount, setMaxMainSevenSetCount] = useState<number>(0);
  const [mainSevenSetMode, setMainSevenSetMode] = useState<MainDigitCountMode>("atMost");
  const [mainEightSetEnabled, setMainEightSetEnabled] = useState<boolean>(false);
  const [maxMainEightSetCount, setMaxMainEightSetCount] = useState<number>(0);
  const [mainEightSetMode, setMainEightSetMode] = useState<MainDigitCountMode>("atMost");
  const [mainNineSetEnabled, setMainNineSetEnabled] = useState<boolean>(false);
  const [maxMainNineSetCount, setMaxMainNineSetCount] = useState<number>(0);
  const [mainNineSetMode, setMainNineSetMode] = useState<MainDigitCountMode>("atMost");
  const [mainBucketBoosts, setMainBucketBoosts] = useState<MainBucketBoostState>(defaultMainBucketBoosts);
  const [drawBucketPatternInfluenceEnabled, setDrawBucketPatternInfluenceEnabled] = useState<boolean>(false);
  const [drawBucketPatternInfluenceRows, setDrawBucketPatternInfluenceRows] = useState<DrawBucketPatternGenerationInfluenceRow[]>([]);
  const [mainDecadeBiases, setMainDecadeBiases] = useState<Record<GenerationConstraintDecadeKey, number>>(defaultMainDecadeBiases);
  const [terminalDigitBoost, setTerminalDigitBoost] = useState(() => normalizeTerminalDigitSelectionBoost());
  // Barred from supplementary slots only; still fully available to the played six. Manual choice.
  const [suppExcludedNumbers, setSuppExcludedNumbers] = useState<number[]>([]);
  const toggleSuppExcludedNumber = (value: number) => setSuppExcludedNumbers(current => (
    current.includes(value) ? current.filter(n => n !== value) : [...current, value].sort((a, b) => a - b)
  ));
  const [digitWidthConstraintEnabled, setDigitWidthConstraintEnabled] = useState<boolean>(false);
  const [digitWidthSingleDigitPercent, setDigitWidthSingleDigitPercent] = useState<number>(0);
  const [digitWidthConstraintScope, setDigitWidthConstraintScope] = useState<DigitWidthConstraintScope>("main");
  const [repeatedTerminalFamiliesEnabled, setRepeatedTerminalFamiliesEnabled] = useState<boolean>(false);
  const [repeatedTerminalFamiliesMode, setRepeatedTerminalFamiliesMode] = useState<RepeatedTerminalDigitFamilyMode>("atLeast");
  const [repeatedTerminalFamiliesCount, setRepeatedTerminalFamiliesCount] = useState<number>(1);
  const [repeatedTerminalFamiliesScope, setRepeatedTerminalFamiliesScope] = useState<RepeatedTerminalDigitFamilyScope>("mainAndSupp");
  const [acceptanceNeedsEnabled, setAcceptanceNeedsEnabled] = useState<boolean>(false);
  const [acceptanceNeedsCounts, setAcceptanceNeedsCounts] = useState<MonthlyFrequencyConstraints>(() => zeroMonthlyFrequencyConstraints());
  const [acceptanceNeedsHardExclude, setAcceptanceNeedsHardExclude] = useState<boolean>(false);
  const [bucketCoveragePlannerEnabled, setBucketCoveragePlannerEnabled] = useState<boolean>(false);
  const [bucketCoveragePlannerIgnoreUndrawn, setBucketCoveragePlannerIgnoreUndrawn] = useState<boolean>(true);
  const [attemptMultiplier, setAttemptMultiplier] = useState<number>(DEFAULT_ATTEMPT_MULTIPLIER);
  const [overgenFactor, setOvergenFactor] = useState<number>(50);
  const [scoringGenerationInfluence, setScoringGenerationInfluence] = useState<ScoringGenerationInfluence>("off");
  const [droughtEvidenceGovernorMode, setDroughtEvidenceGovernorMode] = useState<DroughtEvidenceGovernorMode>("off");
  const [droughtEvidenceGovernorSettings, setDroughtEvidenceGovernorSettings] = useState(() => normalizeDroughtEvidenceGovernorSettings());
  const [monthlyBucketTransitionGovernorMode, setMonthlyBucketTransitionGovernorMode] = useState<MonthlyBucketTransitionGovernorMode>("off");
  const [d1TerminalMomentumSgiEnabled, setD1TerminalMomentumSgiEnabled] = useState<boolean>(false);

  // Sum range filter state used in Candidate Generation Influences
  const [sumFilter, setSumFilter] = useState<{ enabled: boolean; min: number; max: number; includeSupp: boolean }>({
    enabled: false,
    min: 0,
    max: 332,
    includeSupp: true,
  });

  const [lambdaEnabled, setLambdaEnabled] = useState<boolean>(false);
  const [lambda, setLambda] = useState<number>(0.85);

  const updateMainBucketBoost = useCallback((bucketKey: GenerationConstraintBucketKey, boostKind: MainBucketBoostKind, nextBoost: number) => {
    const safeBoost = Math.max(0, Math.min(5, Number.isFinite(nextBoost) ? nextBoost : 0));
    setMainBucketBoosts((prev) => ({
      ...prev,
      [bucketKey]: {
        ...prev[bucketKey],
        [boostKind]: safeBoost,
      },
    }));
  }, []);

  const updateMainDecadeBias = useCallback((bucketKey: GenerationConstraintDecadeKey, nextBias: number) => {
    const safeBias = Math.max(-5, Math.min(5, Number.isFinite(nextBias) ? nextBias : 0));
    setMainDecadeBiases((prev) => ({
      ...prev,
      [bucketKey]: safeBias,
    }));
  }, []);

  const anyMainDecadeBiasSet = DECADE_KEYS.some((key) => (mainDecadeBiases[key] ?? 0) !== 0);
  const resetMainDecadeBiases = useCallback(() => {
    setMainDecadeBiases({ ...defaultMainDecadeBiases });
    setDecadeBiasSuggestion(null);
    setTraceMaybe((t) => [...t, "[TRACE] Decade bias reset: all five decades returned to 0 (neutral)."]);
  }, []);

  // Equal group bias: the same signed scale as decade bias, over five groups of nine.
  // Separate from decade bias rather than replacing it, so saved presets keep their meaning.
  const [groupBiasMode, setGroupBiasMode] = useState<GroupMode>("nines");
  const [mainGroupBiases, setMainGroupBiases] = useState<Record<string, number>>(() => defaultBiases("nines"));
  const updateMainGroupBias = useCallback((groupKey: string, nextBias: number) => {
    const safeBias = Math.max(-5, Math.min(5, Number.isFinite(nextBias) ? nextBias : 0));
    setMainGroupBiases((prev) => ({ ...prev, [groupKey]: safeBias }));
  }, []);
  const anyMainGroupBiasSet = anyBiasSet(groupBiasMode, mainGroupBiases);
  const resetMainGroupBiases = useCallback(() => {
    setMainGroupBiases(defaultBiases(groupBiasMode));
    setTraceMaybe((t) => [...t, `[TRACE] Group bias reset: all ${groupKeys(groupBiasMode).length}`
      + ` groups of ${GROUP_SIZE_BY_MODE[groupBiasMode]} returned to 0 (neutral).`]);
  }, [groupBiasMode]);
  /**
   * Switching granularity clears the values of the mode being left. The two modes are
   * alternatives, so a dormant set could otherwise sit configured out of sight and come
   * back on a later switch. The cleared values go to the trace so they are recoverable.
   */
  const changeGroupBiasMode = useCallback((nextMode: GroupMode) => {
    setGroupBiasMode((prevMode) => {
      if (prevMode === nextMode) return prevMode;
      const cleared = biasSummary(prevMode, mainGroupBiases);
      setMainGroupBiases(defaultBiases(nextMode));
      setTraceMaybe((t) => [...t, `[TRACE] Group bias mode: ${GROUP_MODE_LABELS[prevMode]}`
        + ` -> ${GROUP_MODE_LABELS[nextMode]}.`
        + (cleared ? ` Cleared on leaving: ${cleared}.` : " Nothing was set, so nothing was cleared.")
        + " The two modes are alternatives; only one is ever applied."]);
      return nextMode;
    });
  }, [mainGroupBiases]);

  // Decade Bias suggestions: a preview the user applies, never an automatic link.
  const [decadeBiasSourceId, setDecadeBiasSourceId] = useState<DecadeBiasSourceId>("neighbour-cloud");
  const [decadeBiasDirection, setDecadeBiasDirection] = useState<DecadeBiasDirection>("lean-into");
  const [decadeBiasStrength, setDecadeBiasStrength] = useState<number>(3);
  const [decadeBiasSuggestion, setDecadeBiasSuggestion] = useState<DecadeBiasSuggestion | null>(null);


  const exactConstraintRows = useMemo(() => [
    {
      key: "main0",
      label: "0-ending numbers",
      helper: "count rule applies to candidate numbers ending in 0 (main + supp)",
      badge: "(10, 20, 30, 40)",
      max: 4,
      enabled: mainZeroSetEnabled,
      setEnabled: setMainZeroSetEnabled,
      mode: mainZeroSetEnabled ? mainZeroSetMode : ("off" as MainDigitCountMode),
      setMode: setMainZeroSetMode,
      count: maxMainZeroSetCount,
      setCount: setMaxMainZeroSetCount,
      singleDigitBoost: mainBucketBoosts.main0.singleDigit,
      twoDigitBoost: mainBucketBoosts.main0.twoDigit,
      setSingleDigitBoost: (nextBoost: number) => updateMainBucketBoost("main0", "singleDigit", nextBoost),
      setTwoDigitBoost: (nextBoost: number) => updateMainBucketBoost("main0", "twoDigit", nextBoost),
      title: "Control how many candidate numbers from the set 10, 20, 30, 40 may appear across main and supplementary picks.",
      bucketKey: "main0" as const,
    },
    {
      key: "main1",
      label: "1-ending numbers",
      helper: "count rule applies to candidate numbers ending in 1 (main + supp)",
      badge: "(1, 11, 21, 31, 41)",
      max: 5,
      enabled: mainOneSetEnabled,
      setEnabled: setMainOneSetEnabled,
      mode: mainOneSetEnabled ? mainOneSetMode : ("off" as MainDigitCountMode),
      setMode: setMainOneSetMode,
      count: maxMainOneSetCount,
      setCount: setMaxMainOneSetCount,
      singleDigitBoost: mainBucketBoosts.main1.singleDigit,
      twoDigitBoost: mainBucketBoosts.main1.twoDigit,
      setSingleDigitBoost: (nextBoost: number) => updateMainBucketBoost("main1", "singleDigit", nextBoost),
      setTwoDigitBoost: (nextBoost: number) => updateMainBucketBoost("main1", "twoDigit", nextBoost),
      title: "Control how many candidate numbers from the set 1, 11, 21, 31, 41 may appear across main and supplementary picks.",
      bucketKey: "main1" as const,
    },
    {
      key: "main2",
      label: "2-ending numbers",
      helper: "count rule applies to candidate numbers ending in 2 (main + supp)",
      badge: "(2, 12, 22, 32, 42)",
      max: 5,
      enabled: mainTwoSetEnabled,
      setEnabled: setMainTwoSetEnabled,
      mode: mainTwoSetEnabled ? mainTwoSetMode : ("off" as MainDigitCountMode),
      setMode: setMainTwoSetMode,
      count: maxMainTwoSetCount,
      setCount: setMaxMainTwoSetCount,
      singleDigitBoost: mainBucketBoosts.main2.singleDigit,
      twoDigitBoost: mainBucketBoosts.main2.twoDigit,
      setSingleDigitBoost: (nextBoost: number) => updateMainBucketBoost("main2", "singleDigit", nextBoost),
      setTwoDigitBoost: (nextBoost: number) => updateMainBucketBoost("main2", "twoDigit", nextBoost),
      title: "Control how many candidate numbers from the set 2, 12, 22, 32, 42 may appear across main and supplementary picks.",
      bucketKey: "main2" as const,
    },
    {
      key: "main3",
      label: "3-ending numbers",
      helper: "count rule applies to candidate numbers ending in 3 (main + supp)",
      badge: "(3, 13, 23, 33, 43)",
      max: 5,
      enabled: mainThreeSetEnabled,
      setEnabled: setMainThreeSetEnabled,
      mode: mainThreeSetEnabled ? mainThreeSetMode : ("off" as MainDigitCountMode),
      setMode: setMainThreeSetMode,
      count: maxMainThreeSetCount,
      setCount: setMaxMainThreeSetCount,
      singleDigitBoost: mainBucketBoosts.main3.singleDigit,
      twoDigitBoost: mainBucketBoosts.main3.twoDigit,
      setSingleDigitBoost: (nextBoost: number) => updateMainBucketBoost("main3", "singleDigit", nextBoost),
      setTwoDigitBoost: (nextBoost: number) => updateMainBucketBoost("main3", "twoDigit", nextBoost),
      title: "Control how many candidate numbers from the set 3, 13, 23, 33, 43 may appear across main and supplementary picks.",
      bucketKey: "main3" as const,
    },
    {
      key: "main4",
      label: "4-ending numbers",
      helper: "count rule applies to candidate numbers ending in 4 (main + supp)",
      badge: "(4, 14, 24, 34, 44)",
      max: 5,
      enabled: mainFourSetEnabled,
      setEnabled: setMainFourSetEnabled,
      mode: mainFourSetEnabled ? mainFourSetMode : ("off" as MainDigitCountMode),
      setMode: setMainFourSetMode,
      count: maxMainFourSetCount,
      setCount: setMaxMainFourSetCount,
      singleDigitBoost: mainBucketBoosts.main4.singleDigit,
      twoDigitBoost: mainBucketBoosts.main4.twoDigit,
      setSingleDigitBoost: (nextBoost: number) => updateMainBucketBoost("main4", "singleDigit", nextBoost),
      setTwoDigitBoost: (nextBoost: number) => updateMainBucketBoost("main4", "twoDigit", nextBoost),
      title: "Control how many candidate numbers from the set 4, 14, 24, 34, 44 may appear across main and supplementary picks.",
      bucketKey: "main4" as const,
    },
    {
      key: "main5",
      label: "5-ending numbers",
      helper: "count rule applies to candidate numbers ending in 5 (main + supp)",
      badge: "(5, 15, 25, 35, 45)",
      max: 5,
      enabled: mainFiveSetEnabled,
      setEnabled: setMainFiveSetEnabled,
      mode: mainFiveSetEnabled ? mainFiveSetMode : ("off" as MainDigitCountMode),
      setMode: setMainFiveSetMode,
      count: maxMainFiveSetCount,
      setCount: setMaxMainFiveSetCount,
      singleDigitBoost: mainBucketBoosts.main5.singleDigit,
      twoDigitBoost: mainBucketBoosts.main5.twoDigit,
      setSingleDigitBoost: (nextBoost: number) => updateMainBucketBoost("main5", "singleDigit", nextBoost),
      setTwoDigitBoost: (nextBoost: number) => updateMainBucketBoost("main5", "twoDigit", nextBoost),
      title: "Control how many candidate numbers from the set 5, 15, 25, 35, 45 may appear across main and supplementary picks.",
      bucketKey: "main5" as const,
    },
    {
      key: "main6",
      label: "6-ending numbers",
      helper: "count rule applies to candidate numbers ending in 6 (main + supp)",
      badge: "(6, 16, 26, 36)",
      max: 4,
      enabled: mainSixSetEnabled,
      setEnabled: setMainSixSetEnabled,
      mode: mainSixSetEnabled ? mainSixSetMode : ("off" as MainDigitCountMode),
      setMode: setMainSixSetMode,
      count: maxMainSixSetCount,
      setCount: setMaxMainSixSetCount,
      singleDigitBoost: mainBucketBoosts.main6.singleDigit,
      twoDigitBoost: mainBucketBoosts.main6.twoDigit,
      setSingleDigitBoost: (nextBoost: number) => updateMainBucketBoost("main6", "singleDigit", nextBoost),
      setTwoDigitBoost: (nextBoost: number) => updateMainBucketBoost("main6", "twoDigit", nextBoost),
      title: "Control how many candidate numbers from the set 6, 16, 26, 36 may appear across main and supplementary picks.",
      bucketKey: "main6" as const,
    },
    {
      key: "main7",
      label: "7-ending numbers",
      helper: "count rule applies to candidate numbers ending in 7 (main + supp)",
      badge: "(7, 17, 27, 37)",
      max: 4,
      enabled: mainSevenSetEnabled,
      setEnabled: setMainSevenSetEnabled,
      mode: mainSevenSetEnabled ? mainSevenSetMode : ("off" as MainDigitCountMode),
      setMode: setMainSevenSetMode,
      count: maxMainSevenSetCount,
      setCount: setMaxMainSevenSetCount,
      singleDigitBoost: mainBucketBoosts.main7.singleDigit,
      twoDigitBoost: mainBucketBoosts.main7.twoDigit,
      setSingleDigitBoost: (nextBoost: number) => updateMainBucketBoost("main7", "singleDigit", nextBoost),
      setTwoDigitBoost: (nextBoost: number) => updateMainBucketBoost("main7", "twoDigit", nextBoost),
      title: "Control how many candidate numbers from the set 7, 17, 27, 37 may appear across main and supplementary picks.",
      bucketKey: "main7" as const,
    },
    {
      key: "main8",
      label: "8-ending numbers",
      helper: "count rule applies to candidate numbers ending in 8 (main + supp)",
      badge: "(8, 18, 28, 38)",
      max: 4,
      enabled: mainEightSetEnabled,
      setEnabled: setMainEightSetEnabled,
      mode: mainEightSetEnabled ? mainEightSetMode : ("off" as MainDigitCountMode),
      setMode: setMainEightSetMode,
      count: maxMainEightSetCount,
      setCount: setMaxMainEightSetCount,
      singleDigitBoost: mainBucketBoosts.main8.singleDigit,
      twoDigitBoost: mainBucketBoosts.main8.twoDigit,
      setSingleDigitBoost: (nextBoost: number) => updateMainBucketBoost("main8", "singleDigit", nextBoost),
      setTwoDigitBoost: (nextBoost: number) => updateMainBucketBoost("main8", "twoDigit", nextBoost),
      title: "Control how many candidate numbers from the set 8, 18, 28, 38 may appear across main and supplementary picks.",
      bucketKey: "main8" as const,
    },
    {
      key: "main9",
      label: "9-ending numbers",
      helper: "count rule applies to candidate numbers ending in 9 (main + supp)",
      badge: "(9, 19, 29, 39)",
      max: 4,
      enabled: mainNineSetEnabled,
      setEnabled: setMainNineSetEnabled,
      mode: mainNineSetEnabled ? mainNineSetMode : ("off" as MainDigitCountMode),
      setMode: setMainNineSetMode,
      count: maxMainNineSetCount,
      setCount: setMaxMainNineSetCount,
      singleDigitBoost: mainBucketBoosts.main9.singleDigit,
      twoDigitBoost: mainBucketBoosts.main9.twoDigit,
      setSingleDigitBoost: (nextBoost: number) => updateMainBucketBoost("main9", "singleDigit", nextBoost),
      setTwoDigitBoost: (nextBoost: number) => updateMainBucketBoost("main9", "twoDigit", nextBoost),
      title: "Control how many candidate numbers from the set 9, 19, 29, 39 may appear across main and supplementary picks.",
      bucketKey: "main9" as const,
    },
  ] as const, [
    mainBucketBoosts,
    mainEightSetEnabled,
    mainEightSetMode,
    mainFiveSetEnabled,
    mainFiveSetMode,
    mainFourSetEnabled,
    mainFourSetMode,
    mainNineSetEnabled,
    mainNineSetMode,
    mainOneSetEnabled,
    mainOneSetMode,
    mainSevenSetEnabled,
    mainSevenSetMode,
    mainSixSetEnabled,
    mainSixSetMode,
    mainThreeSetEnabled,
    mainThreeSetMode,
    mainTwoSetEnabled,
    mainTwoSetMode,
    mainZeroSetEnabled,
    mainZeroSetMode,
    maxMainEightSetCount,
    maxMainFiveSetCount,
    maxMainFourSetCount,
    maxMainNineSetCount,
    maxMainOneSetCount,
    maxMainSevenSetCount,
    maxMainSixSetCount,
    maxMainThreeSetCount,
    maxMainTwoSetCount,
    maxMainZeroSetCount,
    updateMainBucketBoost,
  ]);

  const mainDecadeConstraintRows = useMemo(() => [
    {
      key: "decade0x",
      label: "0x decade (1–9)",
      helper: "boost or punish candidate numbers from 1 to 9",
      badge: "(1, 2, 3, 4, 5, 6, 7, 8, 9)",
      bias: mainDecadeBiases.decade0x,
      setBias: (nextBias: number) => updateMainDecadeBias("decade0x", nextBias),
      title: "Adjust generation weighting for candidate numbers 1 through 9 across main and supplementary picks.",
      bucketKey: "decade0x" as const,
    },
    {
      key: "decade1x",
      label: "1x decade (10–19)",
      helper: "boost or punish candidate numbers from 10 to 19",
      badge: "(10, 11, 12, 13, 14, 15, 16, 17, 18, 19)",
      bias: mainDecadeBiases.decade1x,
      setBias: (nextBias: number) => updateMainDecadeBias("decade1x", nextBias),
      title: "Adjust generation weighting for candidate numbers 10 through 19 across main and supplementary picks.",
      bucketKey: "decade1x" as const,
    },
    {
      key: "decade2x",
      label: "2x decade (20–29)",
      helper: "boost or punish candidate numbers from 20 to 29",
      badge: "(20, 21, 22, 23, 24, 25, 26, 27, 28, 29)",
      bias: mainDecadeBiases.decade2x,
      setBias: (nextBias: number) => updateMainDecadeBias("decade2x", nextBias),
      title: "Adjust generation weighting for candidate numbers 20 through 29 across main and supplementary picks.",
      bucketKey: "decade2x" as const,
    },
    {
      key: "decade3x",
      label: "3x decade (30–39)",
      helper: "boost or punish candidate numbers from 30 to 39",
      badge: "(30, 31, 32, 33, 34, 35, 36, 37, 38, 39)",
      bias: mainDecadeBiases.decade3x,
      setBias: (nextBias: number) => updateMainDecadeBias("decade3x", nextBias),
      title: "Adjust generation weighting for candidate numbers 30 through 39 across main and supplementary picks.",
      bucketKey: "decade3x" as const,
    },
    {
      key: "decade4x",
      label: "4x decade (40–45)",
      helper: "boost or punish candidate numbers from 40 to 45",
      badge: "(40, 41, 42, 43, 44, 45)",
      bias: mainDecadeBiases.decade4x,
      setBias: (nextBias: number) => updateMainDecadeBias("decade4x", nextBias),
      title: "Adjust generation weighting for candidate numbers 40 through 45 across main and supplementary picks.",
      bucketKey: "decade4x" as const,
    },
  ] as const, [mainDecadeBiases, updateMainDecadeBias]);

  const [selectedNumbers, setSelectedNumbers] = useState<number[]>([]);
  const [candidates, setCandidates] = useState<CandidateSet[]>([]);
  // Only the six mains are played, so only they are handed to the prize check.
  // Passing the eight would rely on the reader's ordering to keep the two
  // supplementary slots out of the match, and they must never enter it.
  const batchPrizeGeneratedRows = useMemo(
    () => candidates.map((candidate) => candidate.main),
    [candidates],
  );
  const [rwR45Composition, setRwR45Composition] = useState<GeneratedCompositionSnapshot | null>(null);
  const [forcedRemovalNotice, setForcedRemovalNotice] = useState<ForcedRemoval[]>([]);
  const [pasteWeightedPortfolioCandidates, setPasteWeightedPortfolioCandidates] = useState<CandidateSet[]>([]);
  const [keptGeneratedCandidateRows, setKeptGeneratedCandidateRows] = useState<KeptGeneratedCandidateRow[]>([]);
  const [generationSessionActive, setGenerationSessionActive] = useState<boolean>(false);
  const [generationSessionRows, setGenerationSessionRows] = useState<KeptGeneratedCandidateRow[]>([]);
  const [predictionCaptureSession, setPredictionCaptureSession] = useState<PredictionCaptureSession | null>(null);
  const [latestOutputCapture, setLatestOutputCapture] = useState<PredictionCaptureSession | null>(() => loadLatestOutputCapture());
  const journalCaptureSession = useMemo(() => mergeSetupCaptureSessions(predictionCaptureSession, latestOutputCapture), [predictionCaptureSession, latestOutputCapture]);
  const [predictionCaptureStorageState, setPredictionCaptureStorageState] = useState<"loading" | "ready" | "error">("loading");
  const [predictionCaptureStorageMessage, setPredictionCaptureStorageMessage] = useState<string>("");
  const predictionCaptureStorageReadyRef = useRef(false);
  const keptGeneratedCandidateSequenceRef = useRef(0);
  const generationSessionSequenceRef = useRef(0);
  const [ratioSummary, setRatioSummary] = useState<any>(null);
  const [quotaWarning, setQuotaWarning] = useState<string | undefined>(undefined);
  const [trace, setTrace] = useState<string[]>([]);
  // Trace verbosity toggle (default ON)
  const [traceVerbose, setTraceVerbose] = useState<boolean>(true);
  // Conditional trace dispatcher passed to helpers
  const setTraceMaybe = useCallback<React.Dispatch<React.SetStateAction<string[]>>>((updater) => {
    if (!traceVerbose) return;
    // Forward either function or direct array value
    // @ts-ignore
    setTrace(updater);
  }, [traceVerbose]);
  const appendGenerationTrace = useCallback((line: string) => setTraceMaybe(lines => [...lines, line]), [setTraceMaybe]);
  const changeTerminalDigitBoost = (value: TerminalDigitSelectionBoost) => {
    const normalized = normalizeTerminalDigitSelectionBoost(value);
    setTerminalDigitBoost(normalized);
    appendGenerationTrace(terminalDigitBoostTrace("Terminal Digit Progress", normalized, "eligible number preference for future live runs"));
  };
  useEffect(() => {
    let cancelled = false;
    void loadPredictionCaptureSession()
      .then((stored) => {
        if (cancelled) return;
        const recovered = stored?.status === "active"
          ? setPredictionCaptureSessionStatus(stored, "ended", new Date().toISOString())
          : stored;
        setPredictionCaptureSession(recovered);
        predictionCaptureStorageReadyRef.current = true;
        setPredictionCaptureStorageState("ready");
        setPredictionCaptureStorageMessage(
          stored?.status === "active"
            ? "Recovered the previous capture and paused it. Resume explicitly before recording new output."
            : "Prediction Capture is stored locally for this browser address.",
        );
      })
      .catch((error) => {
        if (cancelled) return;
        predictionCaptureStorageReadyRef.current = true;
        setPredictionCaptureStorageState("error");
        setPredictionCaptureStorageMessage(error instanceof Error ? error.message : "Prediction Capture persistence is unavailable.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!predictionCaptureStorageReadyRef.current || predictionCaptureStorageState === "loading") return;
    const persist = predictionCaptureSession
      ? savePredictionCaptureSession(predictionCaptureSession)
      : clearPredictionCaptureSession();
    void persist
      .then(() => {
        if (predictionCaptureStorageState === "error") return;
        setPredictionCaptureStorageState("ready");
        setPredictionCaptureStorageMessage("Prediction Capture is stored locally for this browser address.");
      })
      .catch((error) => {
        setPredictionCaptureStorageState("error");
        setPredictionCaptureStorageMessage(error instanceof Error ? error.message : "Prediction Capture could not be persisted.");
      });
  }, [predictionCaptureSession, predictionCaptureStorageState]);
  useEffect(() => {
    if (!scoringGenerationInfluenceTraceReadyRef.current) {
      scoringGenerationInfluenceTraceReadyRef.current = true;
      return;
    }
    if (!traceVerbose) return;
    const label = formatScoringInfluenceLabel(scoringGenerationInfluence);
    const detail = scoringGenerationInfluence === "off"
      ? "diagnostic evidence weighting off; generation is no longer weighted by Numbers diagnostic ranks."
      : `${label} diagnostic evidence weighting affects generation weighting; legal filters and selected quotas still apply.`;
    setTrace((t) => [...t, `[TRACE] Numbers diagnostic influence changed: ${detail}`]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scoringGenerationInfluence]);
  const [numCandidates, setNumCandidatesState] = useState<number>(DEFAULT_GENERATED_CANDIDATE_COUNT);
  const [rwr45Enabled, setRwr45Enabled] = useState<boolean>(false);
  const [useSelectedTerminalShape, setUseSelectedTerminalShape] = useState(false);
  const [useSelectedTerminalRuns, setUseSelectedTerminalRuns] = useState(false);
  const lastWindowDefaultNumCandidatesRef = useRef<number>(DEFAULT_GENERATED_CANDIDATE_COUNT);
  const setNumCandidates = useCallback((nextCount: number) => {
    setNumCandidatesState(
      normalizeGeneratedCandidateCount(nextCount, lastWindowDefaultNumCandidatesRef.current),
    );
  }, []);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const generationStopRequestedRef = useRef(false);
  const [octagonalTop, setOctagonalTop] = useState<number>(defaultKnobs.octagonal_top);
  const [ogaSpokeCount, setOgaSpokeCount] = useState<number>(9);
  // Batch frequency debug
  const [batchSize, setBatchSize] = useState<number>(200);
  const [batchFreq, setBatchFreq] = useState<{ n: number; count: number }[]>([]);
  const [isBatching, setIsBatching] = useState<boolean>(false);
  const [batchSummary, setBatchSummary] = useState<string>("");
  const [batchSessionRuns, setBatchSessionRuns] = useState<number>(10);
  const [isBatchSessionRunning, setIsBatchSessionRunning] = useState<boolean>(false);
  const [isBucketMixBatchRunning, setIsBucketMixBatchRunning] = useState<boolean>(false);
  const [bucketMixBatchMessage, setBucketMixBatchMessage] = useState<string>("");
  const [bucketMixBatchProgress, setBucketMixBatchProgress] = useState<{ completed: number; total: number } | null>(null);
  const bucketMixBatchSequenceRef = useRef(0);
  const [batchSessionProgress, setBatchSessionProgress] = useState<number>(0);
  const [batchSessionTopSeries, setBatchSessionTopSeries] = useState<{ run: number; tops: { n: number; count: number }[] }[]>([]);
  const [batchSessionAggregate, setBatchSessionAggregate] = useState<{ n: number; count: number }[]>([]);
  // Panel-driven avg buckets — updated whenever MonthlyDrawsSummaryPanel's avgFrequencyCounts changes
  // (respects the panel's "Draws per month" setting).
  const [monthlyAvgBuckets, setMonthlyAvgBuckets] = useState<{ times: number; avg: number }[]>([]);
  const [monthlyBucketLabels, setMonthlyBucketLabels] = useState<Record<number, string>>({});
  const [monthlyConstraintPayload, setMonthlyConstraintPayload] = useState<MonthlyConstraintPayload | null>(null);
  const [monthlyConstructiveEnabled, setMonthlyConstructiveEnabled] = useState<boolean>(false);
  const [monthlyOriginEnabled, setMonthlyOriginEnabled] = useState(false);
  const [monthlyOriginScope, setMonthlyOriginScope] = useState<MonthlyOriginScope>("target");
  const [monthlyOriginTargetMode, setMonthlyOriginTargetMode] = useState<MonthlyOriginTargetMode>("calendar");
  const monthlyOriginPlanning = useMemo(() => resolveMonthlyOriginPlanning(realHistory, {
    targetDrawDate: planningDrawContext.targetDrawDate,
    targetMonthLabel: planningDrawContext.targetMonthLabel,
    targetDrawOrdinal: planningDrawContext.targetDrawOrdinal,
    targetMonthExpectedDrawCount: planningDrawContext.targetMonthExpectedDrawCount,
  }, monthlyOriginTargetMode), [realHistory, monthlyOriginTargetMode, planningDrawContext.targetDrawDate, planningDrawContext.targetMonthLabel,
    planningDrawContext.targetDrawOrdinal, planningDrawContext.targetMonthExpectedDrawCount]);
  const monthlyOriginProfile = useMemo(() => analyzeMonthlyBucketOriginProfile(realHistory, monthlyOriginPlanning.target, monthlyOriginScope),
    [realHistory, monthlyOriginPlanning, monthlyOriginScope]);
  const monthlyOriginCounts = useMemo(() => monthlyOriginEnabled && monthlyOriginProfile.targetRow
    ? originCountsToConstraints(monthlyOriginProfile.targetRow.recipe.counts) : null, [monthlyOriginEnabled, monthlyOriginProfile]);
  const monthlyOriginError = monthlyOriginEnabled ? monthlyOriginGenerationError(monthlyOriginProfile, monthlyOriginPlanning) : undefined;
  const monthlyOriginRecord = monthlyOriginSnapshot(monthlyOriginProfile, monthlyOriginEnabled, monthlyOriginPlanning);
  const monthlyOriginEvidenceLabel = monthlyOriginProfile.selectedLength === "all" ? "all month lengths" : `${monthlyOriginProfile.selectedLength}D`;
  const [monthlyBucketSetsAlways, setMonthlyBucketSetsAlways] = useState<MonthlyBucketSets | null>(null);
  const [monthlyIdealDrawState, setMonthlyIdealDrawState] = useState<MonthlyIdealDrawState | null>(null);
  const [stageIdealDrawState, setStageIdealDrawState] = useState<StageIdealDrawState | null>(null);
  // Owned here rather than in the panel so Reset setup can clear it. "none" is the shipped
  // default: Stage IDM contributes nothing until a month length is chosen.
  const [stageExpectedDrawCount, setStageExpectedDrawCount] = useState<StageExpectedDrawCount>(STAGE_EXPECTED_DRAW_COUNT_DEFAULT);
  const [appliedBucketMixTarget, setAppliedBucketMixTarget] = useState<AppliedBucketMixTarget | null>(null);

  const handleMonthlyConstraintsChange = useCallback((payload: MonthlyConstraintPayload | null) => {
    setMonthlyConstraintPayload((previous) => (
      monthlyConstraintPayloadAppSignature(previous) === monthlyConstraintPayloadAppSignature(payload)
        ? previous
        : payload
    ));
  }, []);

  const handleMonthlyBucketInfoChange = useCallback((info: { labels: Record<number, string> }) => {
    setMonthlyBucketLabels((previous) => (
      monthlyBucketLabelsSignature(previous) === monthlyBucketLabelsSignature(info.labels)
        ? previous
        : info.labels
    ));
  }, []);

  const handleMonthlyBucketSetsChange = useCallback((sets: MonthlyBucketSets | null) => {
    setMonthlyBucketSetsAlways((previous) => (
      monthlyBucketSetsSignature(previous) === monthlyBucketSetsSignature(sets)
        ? previous
        : sets
    ));
  }, []);

  const handleMonthlyAvgBucketsChange = useCallback((rows: { times: number; avg: number }[]) => {
    setMonthlyAvgBuckets((previous) => (
      monthlyAvgBucketsSignature(previous) === monthlyAvgBucketsSignature(rows)
        ? previous
        : rows
    ));
  }, []);

  const handleMonthlyIdealDrawStateChange = useCallback((state: MonthlyIdealDrawState | null) => {
    setMonthlyIdealDrawState((previous) => (
      monthlyIdealDrawStateAppSignature(previous) === monthlyIdealDrawStateAppSignature(state)
        ? previous
        : state
    ));
  }, []);

  const handleStageIdealDrawStateChange = useCallback((state: StageIdealDrawState | null) => {
    setStageIdealDrawState((previous) => (
      stageIdealDrawStateAppSignature(previous) === stageIdealDrawStateAppSignature(state)
        ? previous
        : state
    ));
  }, []);

  const handleAppliedBucketMixTargetChange = useCallback((target: AppliedBucketMixTarget | null) => {
    setAppliedBucketMixTarget((previous) => (
      appliedBucketMixTargetAppSignature(previous) === appliedBucketMixTargetAppSignature(target)
        ? previous
        : target
    ));
  }, []);

  const activeReadinessIdmTarget = useMemo<ReadinessIdmTarget | null>(() => {
    const appliedComposition = monthlyFrequencyConstraintsToDistribution(appliedBucketMixTarget?.counts);
    if (appliedComposition) {
      const detail = [
        appliedBucketMixTarget?.workingMonthLabel ? `${appliedBucketMixTarget.workingMonthLabel}` : "",
        appliedBucketMixTarget?.targetStageDrawCount
          ? `D${appliedBucketMixTarget.targetStageDrawCount} of ${appliedBucketMixTarget.expectedDrawCount}D`
          : "",
        formatBucketComposition(appliedComposition),
      ].filter(Boolean).join(" · ");
      return {
        composition: appliedComposition,
        sourceLabel: "Bucket Mix Combinatorics Apply",
        detail,
        traceLabel: `Bucket Mix Apply (${detail})`,
      };
    }

    const robustComposition = toNineBucketDistribution(monthlyIdealDrawState?.idealDrawBucketCounts);
    if (robustComposition) {
      const monthLabel = monthlyIdealDrawState?.effectiveMonthLabel ? `${monthlyIdealDrawState.effectiveMonthLabel} · ` : "";
      const detail = `${monthLabel}${formatBucketComposition(robustComposition)}`;
      return {
        composition: robustComposition,
        sourceLabel: "Robust Baseline / Ideal Draw",
        detail,
        traceLabel: `Robust Baseline / Ideal Draw (${detail})`,
      };
    }

    return null;
  }, [appliedBucketMixTarget, monthlyIdealDrawState]);

  // Readiness (Rdy) score weights — user-configurable in Candidate Generation Influences.
  // Defaults are deliberately neutral; users must opt in before Rdy weighting can influence diagnostics.
  const [rdyWeights, setRdyWeights] = useState<ReadinessWeights>(cloneDefaultRdyWeights);
  const [rdyWeightOffState, setRdyWeightOffState] = useState<RdyWeightOffState>(cloneDefaultRdyWeightOffState);
  const effectiveRdyWeights = useMemo<ReadinessWeights>(() => ({
    idm: rdyWeightOffState.idm ? 0 : rdyWeights.idm,
    conv: rdyWeightOffState.conv ? 0 : rdyWeights.conv,
    oga: rdyWeightOffState.oga ? 0 : rdyWeights.oga,
  }), [rdyWeightOffState, rdyWeights]);
  const effectiveRdyPercentages = useMemo(
    () => normalizeReadinessWeights(effectiveRdyWeights),
    [effectiveRdyWeights],
  );
  const [readinessHardFilters, setReadinessHardFilters] = useState<ReadinessHardFilterState>(cloneDefaultReadinessHardFilters);

  // Monthly Repeat Bias — boost numbers drawn exactly once in the current month
  const [mrbEnabled, setMrbEnabled] = useState<boolean>(false);
  const [mrbIncludeSupp, setMrbIncludeSupp] = useState<boolean>(true);
  const [mrbBucketBoosts, setMrbBucketBoosts] = useState<import("./lib/numberBiases").MRBBucketBoosts>({
    undrawn: 1, times1: 1, times2: 1, times3: 1, times4: 1, times5: 1, times6: 1, times7: 1, times8: 1,
  });
  const [monthEndCarryOverManualEnabled, setMonthEndCarryOverBiasEnabled] = useState<boolean>(false);
  const [monthEndCarryOverAutoEnabled, setMonthEndCarryOverAutoEnabled] = useState(false);
  const [monthEndCarryOverStrength, setMonthEndCarryOverStrength] = useState<MonthEndCarryOverStrength>("normal");
  const [monthEndCarryOverIncludeMonthEndUndrawn, setMonthEndCarryOverIncludeMonthEndUndrawn] = useState<boolean>(true);
  const [monthEndCarryOverIncludeBoundaryRepeats, setMonthEndCarryOverIncludeBoundaryRepeats] = useState<boolean>(true);
  const [selectedCarryOverBoostNumbers, setSelectedCarryOverBoostNumbers] = useState<number[]>([]);
  const [selectedCarryOverBoostMode, setSelectedCarryOverBoostMode] = useState<SelectedCarryOverBoostMode>("strong");
  const scoringGenerationInfluenceTraceReadyRef = useRef(false);

  // Keep MiAN tied to the user's selected Acceptance needs only. When MiAN is
  // off, its hidden counts stay zero so stale bucket demands cannot reject all candidates later.
  useEffect(() => {
    if (!acceptanceNeedsEnabled) {
      setAcceptanceNeedsCounts((previous) => (
        monthlyFrequencyConstraintsSignature(previous) === monthlyFrequencyConstraintsSignature(zeroMonthlyFrequencyConstraints())
          ? previous
          : zeroMonthlyFrequencyConstraints()
      ));
      return;
    }
    if (monthlyConstructiveEnabled && monthlyConstraintPayload) {
      setAcceptanceNeedsCounts((previous) => (
        monthlyFrequencyConstraintsSignature(previous) === monthlyFrequencyConstraintsSignature(monthlyConstraintPayload.constraints)
          ? previous
          : monthlyConstraintPayload.constraints
      ));
    }
  }, [acceptanceNeedsEnabled, monthlyConstructiveEnabled, monthlyConstraintPayload]);

  /** Effective MiAN counts — disabled MiAN is always zero. When Monthly Draws Summary
   *  constructive counts are active, MiAN mirrors the selected Acceptance needs, not
   *  the full bucket sizes. */
  const effectiveMianCounts: MonthlyFrequencyConstraints = useMemo(() => (
    !acceptanceNeedsEnabled
      ? zeroMonthlyFrequencyConstraints()
      : (monthlyConstructiveEnabled && monthlyConstraintPayload)
        ? monthlyConstraintPayload.constraints
        : acceptanceNeedsCounts
  ), [acceptanceNeedsCounts, acceptanceNeedsEnabled, monthlyConstructiveEnabled, monthlyConstraintPayload]);

  /** Acceptance Needs and MiAN counts as caps on the six played numbers. */
  const monthlyEntryCapRule = useMemo(
    () => buildMonthlyBucketQuotaRule(monthlyConstraintPayload?.constraints),
    [monthlyConstraintPayload],
  );
  const mianEntryCapRule = useMemo(
    () => buildMonthlyBucketQuotaRule(effectiveMianCounts),
    [effectiveMianCounts],
  );

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [dgaGrid, setDgaGrid] = useState<number[][]>([]);
  const [dgaDiamonds, setDgaDiamonds] = useState<any[]>([]);
  const [dgaPredictions, setDgaPredictions] = useState<number[]>([]);
  const [dgaDrawLabels, setDgaDrawLabels] = useState<string[]>([]);

  // Compute current-month bucket sets directly from history so colour coding on the
  // Simulate Next strip is always available — even when Monthly Draws Summary panel
  // has never been opened (it mounts lazily inside a collapsed section).
  const dgaLiveMonthlyBuckets = useMemo((): MonthlyBucketSets => {
    const empty: MonthlyBucketSets = {
      undrawn: new Set<number>(), times1: new Set<number>(), times2: new Set<number>(),
      times3: new Set<number>(), times4: new Set<number>(), times5: new Set<number>(),
      times6: new Set<number>(), times7: new Set<number>(), times8: new Set<number>(),
    };
    if (!realHistory.length) return empty;
    const currentMonthKey = planningDrawContext.targetMonthLabel;
    const counts = new Array<number>(45).fill(0);
    realHistory.forEach((draw) => {
      const t = Date.parse(draw.date || "");
      if (Number.isNaN(t)) return;
      const dt = new Date(t);
      const k = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
      if (k !== currentMonthKey) return;
      [...draw.main, ...draw.supp].forEach((n) => { if (n >= 1 && n <= 45) counts[n - 1] += 1; });
    });
    const sets = { ...empty } as MonthlyBucketSets;
    // Numbers not drawn this month → undrawn bucket
    for (let i = 0; i < 45; i++) {
      const n = i + 1;
      const c = counts[i];
      if (c === 0) sets.undrawn.add(n);
      else if (c === 1) sets.times1.add(n);
      else if (c === 2) sets.times2.add(n);
      else if (c === 3) sets.times3.add(n);
      else if (c === 4) sets.times4.add(n);
      else if (c === 5) sets.times5.add(n);
      else if (c === 6) sets.times6.add(n);
      else if (c === 7) sets.times7.add(n);
      else sets.times8.add(n);
    }
    return sets;
  }, [planningDrawContext.targetMonthLabel, realHistory]);

  const dgaPlanningMonthLabel = planningDrawContext.targetMonthLabel;

  const dgaEffectiveMonthlyBuckets = useMemo(
    () => monthlyBucketSetsAlways ?? monthlyConstraintPayload?.buckets ?? dgaLiveMonthlyBuckets,
    [dgaLiveMonthlyBuckets, monthlyBucketSetsAlways, monthlyConstraintPayload],
  );

  const [focusedDgaCol, setFocusedDgaCol] = useState<number | null>(null);
  const [dgaHoveredNumber, setDgaHoveredNumber] = useState<number | null>(null);
  const [engineRankingExpanded, setEngineRankingExpanded] = useState<boolean>(false);
  const [shapeBucketQuotasExpanded, setShapeBucketQuotasExpanded] = useState<boolean>(false);
  const [recencyLatestDrawExpanded, setRecencyLatestDrawExpanded] = useState<boolean>(false);
  const [hardFiltersExpanded, setHardFiltersExpanded] = useState<boolean>(false);
  const [activeSetupSummaryExpanded, setActiveSetupSummaryExpanded] = useState<boolean>(false);
  const [minRecentMatches, setMinRecentMatches] = useState<number>(0);
  const [maxLastDrawMatchesEnabled, setMaxLastDrawMatchesEnabled] = useState<boolean>(false);
  const [maxLastDrawMatchesValue, setMaxLastDrawMatchesValue] = useState<number>(3);
  const [previousNeighbourConstraintNumbers, setPreviousNeighbourConstraintNumbers] = useState<number[]>([]);
  // When on, the builder's ticked targets stop being forced inclusions and become a
  // count instead: how many ±1 and how many ±2 neighbours a candidate must hold, with
  // the generator free to choose which. That sidesteps the eight-slot ceiling on
  // forced numbers, because a count is not a list.
  const [previousNeighbourCountRequirementEnabled, setPreviousNeighbourCountRequirementEnabled] = useState<boolean>(false);
  // One switch for every ±1/±2 rule that reaches generation. The three below follow it and are
  // not separately settable, so there is a single place to turn the behaviour on or off.
  const [neighbourRulesEnabled, setNeighbourRulesEnabled] = useState<boolean>(true);
  const [latestNeighbourSupportEnabled, setLatestNeighbourSupportEnabled] = useState<boolean>(true);
  const [latestNeighbourBoostEnabled, setLatestNeighbourBoostEnabled] = useState(true);
  const [droughtQuotaBoostEnabled, setDroughtQuotaBoostEnabled] = useState(false);
  const [latestNeighbourSupportMode, setLatestNeighbourSupportMode] = useState<LatestNeighbourSupportMode>("pm1");
  const [latestNeighbourCountSettings, setLatestNeighbourCountSettings] = useState(() => normalizeLatestNeighbourCountSettings());
  const [latestNeighbourProfileQuotasEnabled, setLatestNeighbourProfileQuotasEnabled] = useState(false);
  const handleNeighbourRulesEnabled = (enabled: boolean) => {
    setNeighbourRulesEnabled(enabled);
    setLatestNeighbourSupportEnabled(enabled);
    setLatestNeighbourBoostEnabled(enabled);
    setLatestNeighbourProfileQuotasEnabled(enabled);
    setTraceMaybe(current => [...current, `[TRACE] ±1/±2 neighbour rules turned ${enabled ? "on" : "off"} from Previous ±1/±2 Neighbour Diagnostics: the eligibility screen, the 3x sampling boost and observed-profile matching all follow this one switch. Cloud source is the immediately preceding draw.`]);
  };
  const [latestNeighbourCountScope, setLatestNeighbourCountScope] = useState<NeighbourProfileCountScope | "none">("none");
  /** The scope to count over, or null while none has been chosen. */
  const latestNeighbourProfileScope: NeighbourProfileCountScope | null = (
    latestNeighbourCountScope === "none" ? null : latestNeighbourCountScope
  );
  /**
   * Profile matching needs something to count over, so the switch alone is not enough: with
   * the scope left at None it stays inert rather than quietly counting the six played numbers.
   */
  const latestNeighbourProfileQuotasActive = latestNeighbourProfileQuotasEnabled
    && latestNeighbourProfileScope !== null;
  const [strictDroughtQuotaMode, setStrictDroughtQuotaMode] = useState<StrictDroughtQuotaControlMode>("off");
  const [strictDroughtQuotaManualMin, setStrictDroughtQuotaManualMin] = useState<number>(1);
  const [empiricalDroughtQuotaMode, setEmpiricalDroughtQuotaMode] = useState<StrictDroughtQuotaControlMode>("off");
  const [empiricalDroughtQuotaManualMin, setEmpiricalDroughtQuotaManualMin] = useState<number>(1);
  const [recentMatchBias, setRecentMatchBias] = useState<number>(0);
  const lastDrawOverlapRuleMode = deriveLastDrawOverlapMode(
    minRecentMatches,
    maxLastDrawMatchesEnabled,
    maxLastDrawMatchesValue,
  );
  const lastDrawOverlapRuleCount = getLastDrawOverlapDisplayCount(
    lastDrawOverlapRuleMode,
    minRecentMatches,
    maxLastDrawMatchesValue,
  );
  const lastDrawOverlapRuleSummary = formatLastDrawOverlapRuleSummary(
    lastDrawOverlapRuleMode,
    minRecentMatches,
    maxLastDrawMatchesValue,
  );
  const lastDrawOverlapCountOptions = lastDrawOverlapRuleMode === "atLeast"
    ? [1, 2, 3, 4, 5, 6, 7, 8]
    : [0, 1, 2, 3, 4, 5, 6, 7, 8];
  const applyLastDrawOverlapRule = useCallback((mode: Exclude<LastDrawOverlapRuleMode, "customRange">, rawCount: number) => {
    const count = clampLastDrawOverlapCount(rawCount, mode);
    if (mode === "off") {
      setMinRecentMatches(0);
      setMaxLastDrawMatchesEnabled(false);
      return;
    }
    if (mode === "atLeast") {
      setMinRecentMatches(Math.max(1, count));
      setMaxLastDrawMatchesEnabled(false);
      return;
    }
    if (mode === "exactly") {
      setMinRecentMatches(count);
      setMaxLastDrawMatchesValue(count);
      setMaxLastDrawMatchesEnabled(true);
      return;
    }
    setMinRecentMatches(0);
    setMaxLastDrawMatchesValue(count);
    setMaxLastDrawMatchesEnabled(true);
  }, []);
  const [highlightMsg, setHighlightMsg] = useState<string>("");
  const [highlights, setHighlights] = useState<any[]>([]);
  const [dgaHeatmapExpanded, setDgaHeatmapExpanded] = useState<boolean>(false);
  const [dgaSectionOpen, setDgaSectionOpen] = useState<boolean>(false);
  const dgaWorkflowBodyId = "workflow-dga-body";
  const [dgaGridExpanded, setDgaGridExpanded] = useState<boolean>(false);

  const [excludedNumbers, setExcludedNumbers] = useState<number[]>([]);
  const [hotColdForcedNumbers, setHotColdForcedNumbers] = useState<number[]>([]);
  const [hotColdRankingSettings, setHotColdRankingSettings] = useState(normalizeHotColdRankingSettings);
  const [hotColdExcludedNumbers, setHotColdExcludedNumbers] = useState<number[]>([]);
  const [droughtBreakSelectedNumbers, setDroughtBreakSelectedNumbers] = useState<number[]>([]);
  const [pasteWeightedForcedNumbers, setPasteWeightedForcedNumbers] = useState<number[]>([]);
  const [signalConfluenceForcedNumbers, setSignalConfluenceForcedNumbers] = useState<number[]>([]);
  const [userSelectedNumbers, setUserSelectedNumbers] = useState<number[]>([]);
  const [autoExcludeUnselected, setAutoExcludeUnselected] = useState<boolean>(false);
  // Passes the user's selected numbers to generation as forced inclusions. Separate from
  // the exclusion switch beside it: excluding narrows the pool a candidate is drawn from,
  // forcing says a candidate must contain these. Both can be on at once.
  const [forceUserSelectedNumbers, setForceUserSelectedNumbers] = useState<boolean>(false);
  const normalizedUserSelectedNumbersForGeneration = useMemo(
    () => normalizeUserExclusionLocks(userSelectedNumbers),
    [userSelectedNumbers],
  );
  const autoExcludedFromSelection = useMemo(() => {
    if (!autoExcludeUnselected) return [] as number[];
    const picked = new Set(normalizedUserSelectedNumbersForGeneration);
    return Array.from({ length: 45 }, (_, i) => i + 1).filter((n) => !picked.has(n));
  }, [autoExcludeUnselected, normalizedUserSelectedNumbersForGeneration]);
  const effectiveExcludedNumbers = useMemo(
    () => normalizeUserExclusionLocks([...excludedNumbers, ...hotColdExcludedNumbers, ...autoExcludedFromSelection]),
    [excludedNumbers, hotColdExcludedNumbers, autoExcludedFromSelection]
  );
  const userExclusionLocks = useMemo(() => normalizeUserExclusionLocks(excludedNumbers), [excludedNumbers]);
  const manualExcludedSet = useMemo(() => new Set(userExclusionLocks), [userExclusionLocks]);
  const userExclusionReminder = useMemo(
    () => formatUserExclusionReminder(userExclusionLocks),
    [userExclusionLocks],
  );
  const [ratioOptions, setRatioOptions] = useState<{ ratio: string; count: number; percent: number }[]>([]);
  const [selectedRatios, setSelectedRatios] = useState<string[]>([]);
  const [independentTerminalShapeQuotaEnabled, setTerminalShapeQuotaEnabled] = useState(false);
  const [independentSelectedTerminalShapes, setSelectedTerminalShapes] = useState<string[]>([]);
  const [independentTerminalShapeAllocationBasis, setTerminalShapeAllocationBasis] = useState<"history" | "equal">("history");
  const [terminalShapeSelectionMode, setTerminalShapeSelectionMode] = useState<TerminalShapeSelectionMode>("observed");
  const [terminalRunShapeLinkEnabled, setTerminalRunShapeLinkEnabled] = useState(false);
  const [terminalRunRuleEnabled, setTerminalRunRuleEnabled] = useState(false);
  const [manualTerminalRunMode, setTerminalRunMode] = useState<TerminalRunRuleOptions["mode"]>("allocation");
  const [manualSelectedTerminalRuns, setSelectedTerminalRuns] = useState<string[]>([]);
  const [terminalRunUseAllObserved, setTerminalRunUseAllObserved] = useState(false);
  const [manualTerminalRunAllocationBasis, setTerminalRunAllocationBasis] = useState<"history" | "equal">("equal");
  const [useTrickyRule, setUseTrickyRule] = useState<boolean>(false);
  const [trendLookback, setTrendLookback] = useState<number>(4);
  const [trendThreshold, setTrendThreshold] = useState<number>(0.02);
  const [allowedTrendRatios, setAllowedTrendRatios] = useState<string[]>([]);
  const [trendSelectedNumbers, setTrendSelectedNumbers] = useState<number[]>([]);
  const [focusNumber, setFocusNumber] = useState<number | null>(null);
  const [showHeatmapLetters, setShowHeatmapLetters] = useState(false);
  const [showHeatmapHoverLabels, setShowHeatmapHoverLabels] = useState(true);
  const [showMbsHoverSparkline, setShowMbsHoverSparkline] = useState(true);
  const [hiddenDgaTemperatureBuckets, setHiddenDgaTemperatureBuckets] = useState<number[]>([]);
  const [tempMetric, setTempMetric] = useState<TemperatureMetricMode>("hybrid");
  const [dgaHeatmapView, setDgaHeatmapView] = useState<DgaHeatmapViewMode>("temperature");
  const [monthlyBucketTemperatureOverlayMode, setMonthlyBucketTemperatureOverlayMode] = useState<TemperatureOverlayMode>("off");
  const [monthlyBucketTemperatureMetric, setMonthlyBucketTemperatureMetric] = useState<TemperatureMetricMode>("recency");
  const [dgaMonthlyBucketStateOpacity, setDgaMonthlyBucketStateOpacity] = useState<number>(1);
  const [repeatWindowSizeW, setRepeatWindowSizeW] = useState<number>(12);
  const [repeatWindowAuto, setRepeatWindowAuto] = useState(true);
  const [minFromRecentUnionM, setMinFromRecentUnionM] = useState<number>(0);
  const [presets, setPresets] = useState<AppPreset[]>(() => listPresets());
  const [selectedPresetId, setSelectedPresetId] = useState<string>("");
  const [newPresetName, setNewPresetName] = useState<string>("");
  const [favoritePanelIds, setFavoritePanelIds] = useState<string[]>(() => loadFavoritePanelIds());
  const [includePanelFavoritesInPreset, setIncludePanelFavoritesInPreset] = useState<boolean>(true);
  const [zpaReloadKey, setZpaReloadKey] = useState<number>(0);
  const [selectedWindowPatterns, setSelectedWindowPatterns] = useState<WindowPattern[]>([]);
  const [patternConstraintMode, setPatternConstraintModeode] = useState<'boost' | 'restrict'>('boost');
  const [patternBoostFactor, setPatternBoostFactor] = useState<number>(0.15);
  const [patternSumTolerance, setPatternSumTolerance] = useState<number>(0);
  const toggleTrendRatio = useCallback((tag: string) => {
    setAllowedTrendRatios((current) => (
      current.includes(tag)
        ? current.filter((value) => value !== tag)
        : [...current, tag]
    ));
  }, []);

  // NEW: OGA bias UI state
  const [enableOGAForecastBias, setEnableOGAForecastBias] = useState<boolean>(false);
  const [ogaBaselineMode, setOGABaselineMode] = useState<"window" | "all">("window");
  const [ogaPreferredBand, setOGAPreferredBand] = useState<"auto" | "low" | "mid" | "high">("auto");
  const [ogaPreferredDeciles, setOGAPreferredDeciles] = useState<{ index: number; weight: number }[]>([]);

  const { zoneGamma, setZoneGamma } = useZPASettings();

  useEffect(() => {
    saveFavoritePanelIds(favoritePanelIds);
  }, [favoritePanelIds]);

  const toggleFavoritePanel = useCallback((panelId: string) => {
    setFavoritePanelIds((current) => {
      const normalized = normalizeFavoritePanelIds(current);
      return normalized.includes(panelId)
        ? normalized.filter((id) => id !== panelId)
        : normalizeFavoritePanelIds([...normalized, panelId]);
    });
  }, []);

  const restoredSettingsLedgerRef = useRef<EffectiveSettingsLedger | null>(null);
  /**
   * The app's own state as it stood on the very first render, before the autosave restore
   * effect runs. Resetting replays this rather than a hand-written list of defaults, so it
   * cannot fall out of step with the controls: anything added later is captured for free.
   */
  const pristineSetupRef = useRef<AppPresetSnapshot | null>(null);
  /**
   * Capture the shipped state once, on mount, for Reset setup to replay.
   *
   * What makes this correct is that it runs during the mount commit, before any state change
   * has been applied: the autosave restore below calls applySnapshot from an effect, and
   * those setState calls do not take effect until a later render, so this closure still sees
   * the controls as the app ships them. Moving the hook below useSettingsPersistence was
   * tried and changed nothing, so the declaration order is not what carries the guarantee -
   * it is kept above as cheap insurance in case that restore ever becomes synchronous.
   *
   * What does matter is that it runs at all. This was previously a plain statement further
   * down the component, and that position turned out to be after the component's JSX return,
   * so it never executed, pristineSetupRef stayed null, and every press of Reset setup hit
   * the `if (!pristine) return;` guard and silently did nothing. Several source-reading tests
   * passed throughout. Only driving the real button catches it, which is what
   * tests/generationSetupResetBehaviour.test.ts does.
   */
  useEffect(() => {
    if (pristineSetupRef.current === null) {
      pristineSetupRef.current = buildSnapshot({ includeReceipt: false });
    }
     
  }, []);
  const settingsPersistence = useSettingsPersistence<AppPresetSnapshot>(
    "app:autosave:v1", () => buildSnapshot({ includeReceipt: false }), (snapshot) => applySnapshot({
      ...snapshot,
      terminalDigitBoost: { ...normalizeTerminalDigitSelectionBoost(snapshot.terminalDigitBoost), enabled: false },
    }),
  );
  useEffect(() => {
    if (settingsPersistence.error) showToast(settingsPersistence.error);
  }, [settingsPersistence.error]);

  const [insightsEnabled, setInsightsEnabled] = useState<boolean>(false); // default OFF
  // OGA band state for panel (optional)
  const [activeOGABand, setActiveOGABand] = useState<{ lower: number; upper: number } | null>(null);

  // Once-per-toggle trace for Selection Insights
  useEffect(() => {
    setTraceMaybe(t => [...t, insightsEnabled ? "[TRACE] Selection Insights: ON" : "[TRACE] Selection Insights: OFF"]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [insightsEnabled]);

  const commitHistory = useCallback((nextHistory: Draw[]) => {
    historyRevisionRef.current += 1;
    const cacheableRealHistory = strictValidateDraws(nextHistory.filter((draw) => !draw.isSimulated));
    if (cacheableRealHistory.length > 0) {
      saveCachedDrawHistory(rowsFromDraws(cacheableRealHistory));
    } else {
      clearCachedDrawHistory();
    }
    startHistoryRefreshTransition(() => {
      setHistory(nextHistory);
      setStartupHistoryChoice(null);
      setHighlights([]);
    });
  }, [setHighlights, startHistoryRefreshTransition]);

  const csvHistoryTarget = useCsvHistoryTarget({ onLoad: commitHistory, onMissing: setStartupHistoryChoice, setTrace, historyRevision: historyRevisionRef });

  function getActiveWindowSize() {
    if (!windowEnabled) return history.length;
    if (windowMode === "Custom") return Math.min(history.length, Math.max(1, Math.trunc(customDrawCount) || 1));
    const windowOption = WINDOW_OPTIONS.find((opt) => opt.key === windowMode);
    if (!windowOption || windowOption.size === null) return history.length;
    return Math.min(windowOption.size, history.length);
  }

  const filteredHistory = useMemo<Draw[]>(() => {
    if (!history.length) return [];
    if (drawWindowMode === "lastN") {
      const n = getActiveWindowSize();
      return history.slice(-n);
    } else {
      const fromIdx = Math.max(1, Math.min(rangeFrom, history.length));
      const toIdx = Math.max(fromIdx, Math.min(rangeTo, history.length));
      return history.slice(fromIdx - 1, toIdx);
    }
  }, [history, drawWindowMode, rangeFrom, rangeTo, windowEnabled, windowMode, customDrawCount]);

  const customWindowDateRangeLabel = useMemo(
    () => formatWfmqyhDateRange(filteredHistory),
    [filteredHistory],
  );

  const realFilteredHistoryResult = useMemo(
    () => filterRealDrawHistory(filteredHistory, "active-window evidence panels and generation weights"),
    [filteredHistory],
  );
  const realFilteredHistory = realFilteredHistoryResult.history;
  const dgaActiveColumns = useMemo(() => dgaActiveDrawIndices(realHistory, realFilteredHistory), [realHistory, realFilteredHistory]);
  const dgaDrawDates = useMemo(() => realHistory.map(draw => draw.date), [realHistory]);
  const scoringGenerationProfile = useMemo(
    () => buildScoringGenerationProfile(realHistory, realFilteredHistory, {
      scope: "mains-plus-supps",
      influence: scoringGenerationInfluence,
    }),
    [realHistory, realFilteredHistory, scoringGenerationInfluence],
  );
  const activeScoringGenerationProfile = scoringGenerationProfile.enabled ? scoringGenerationProfile : undefined;
  const d1TerminalMomentumGenerationAnalysis = useMemo(() => {
    if (!realHistory.length || planningDrawContext.completedDrawsInTargetMonth <= 0) return null;
    const targetMonthOption = buildEndingDigitMonthOptions(realHistory, { includeSupp: true })
      .find((option) => option.monthKey === planningDrawContext.targetMonthLabel);
    if (!targetMonthOption) return null;
    return analyzeD1TerminalMomentum(realHistory, {
      includeSupp: true,
      monthKey: targetMonthOption.monthKey,
      drawCount: planningDrawContext.completedDrawsInTargetMonth,
      expectedDrawCount: planningDrawContext.targetMonthExpectedDrawCount,
    });
  }, [
    planningDrawContext.completedDrawsInTargetMonth,
    planningDrawContext.targetMonthExpectedDrawCount,
    planningDrawContext.targetMonthLabel,
    realHistory,
  ]);
  const d1TerminalMomentumGenerationProfile = useMemo(
    () => buildD1TerminalMomentumGenerationProfile(
      d1TerminalMomentumGenerationAnalysis,
      d1TerminalMomentumSgiEnabled,
    ),
    [d1TerminalMomentumGenerationAnalysis, d1TerminalMomentumSgiEnabled],
  );
  const dgaScoringNumberDiagnostics = useMemo<Record<number, DGAScoringNumberDiagnostic>>(() => {
    const rankedRows = Array.from({ length: 45 }, (_, index) => {
      const number = index + 1;
      return {
        number,
        score: scoringGenerationProfile.numberScores[number] ?? 0,
      };
    }).sort((left, right) => right.score - left.score || left.number - right.number);

    return rankedRows.reduce<Record<number, DGAScoringNumberDiagnostic>>((next, row, index) => {
      next[row.number] = { rank: index + 1, score: row.score };
      return next;
    }, {});
  }, [scoringGenerationProfile.numberScores]);

  const drawHistoryProvenance = useMemo(
    () => summarizeDrawHistoryProvenance(history),
    [history],
  );

  const activeWindowProvenance = useMemo(
    () => summarizeDrawHistoryProvenance(filteredHistory),
    [filteredHistory],
  );

  const previousNeighbourLatestDraw = useMemo(
    () => getMostRecentDraw(realFilteredHistory),
    [realFilteredHistory],
  );

  const previousNeighbourConstraintRows = useMemo(
    () => buildPreviousNeighbourConstraintRows(previousNeighbourLatestDraw, "mains-plus-supps"),
    [previousNeighbourLatestDraw],
  );

  const previousNeighbourCountRequirement = useMemo(
    () => countRequirementFromTargets(previousNeighbourConstraintRows, previousNeighbourConstraintNumbers),
    [previousNeighbourConstraintRows, previousNeighbourConstraintNumbers],
  );
  const previousNeighbourCountRequirementActive = previousNeighbourCountRequirementEnabled
    && previousNeighbourConstraintNumbers.length > 0;

  // The builder's switch drives the same exact-count constraint the manual control
  // uses, rather than a parallel one, so the two can never disagree about what the
  // generator was asked for.
  const latestNeighbourExactCounts = !latestNeighbourSupportEnabled
    ? undefined
    : previousNeighbourCountRequirementActive
      ? { enabled: true, ...previousNeighbourCountRequirement }
      : latestNeighbourCountSettings.enabled ? latestNeighbourCountSettings : undefined;
  const latestNeighbourRuleLabel = latestNeighbourExactCounts ? `LD ${formatLatestNeighbourExactCounts(latestNeighbourExactCounts)}` : latestNeighbourSupportTraceLabel(latestNeighbourSupportMode);

  const previousNeighbourConstraintTargetNumbers = useMemo(
    () => normalizePreviousNeighbourConstraintNumbers(previousNeighbourConstraintRows.flatMap((row) => row.targets)),
    [previousNeighbourConstraintRows],
  );

  useEffect(() => {
    setPreviousNeighbourConstraintNumbers((current) => {
      const targetSet = new Set(previousNeighbourConstraintTargetNumbers);
      const next = current.filter((number) => targetSet.has(number));
      return next.length === current.length ? current : next;
    });
  }, [previousNeighbourConstraintTargetNumbers]);

  const generationForcedNumbers = useMemo(() => {
    const seen = new Set<number>();
    const excluded = new Set(effectiveExcludedNumbers);
    const output: number[] = [];
    for (const number of [
      ...trendSelectedNumbers,
      // Ticked targets are a count, not a list, while the switch is on, so they must
      // not also be forced - that would be asking for both at once.
      ...(previousNeighbourCountRequirementActive ? [] : previousNeighbourConstraintNumbers),
      ...hotColdForcedNumbers,
      ...(forceUserSelectedNumbers ? normalizedUserSelectedNumbersForGeneration : []),
      ...droughtBreakSelectedNumbers,
      ...pasteWeightedForcedNumbers,
      ...signalConfluenceForcedNumbers,
    ]) {
      if (!Number.isInteger(number) || number < 1 || number > 45 || seen.has(number) || excluded.has(number)) continue;
      seen.add(number);
      output.push(number);
    }
    return output;
  }, [
    droughtBreakSelectedNumbers,
    effectiveExcludedNumbers,
    forceUserSelectedNumbers,
    normalizedUserSelectedNumbersForGeneration,
    hotColdForcedNumbers,
    pasteWeightedForcedNumbers,
    previousNeighbourConstraintNumbers,
    previousNeighbourCountRequirementActive,
    signalConfluenceForcedNumbers,
    trendSelectedNumbers,
  ]);

  const sortedGenerationForcedNumbers = useMemo(
    () => generationForcedNumbers.slice().sort((left, right) => left - right),
    [generationForcedNumbers],
  );
  const forcedInclusionSources = useMemo(() => {
    const activeSet = new Set(generationForcedNumbers);
    return [
      { label: "Number Trends", numbers: trendSelectedNumbers, clear: () => setTrendSelectedNumbers([]), remove: (number: number) => setTrendSelectedNumbers((current) => current.filter((value) => value !== number)) },
      { label: "Latest draw ±1/±2 builder", numbers: previousNeighbourConstraintNumbers, clear: () => setPreviousNeighbourConstraintNumbers([]), remove: (number: number) => setPreviousNeighbourConstraintNumbers((current) => current.filter((value) => value !== number)) },
      { label: "Hot vs Cold", numbers: hotColdForcedNumbers, clear: () => setHotColdForcedNumbers([]), remove: (number: number) => setHotColdForcedNumbers((current) => current.filter((value) => value !== number)) },
      { label: "User Selected Numbers", numbers: forceUserSelectedNumbers ? normalizedUserSelectedNumbersForGeneration : [], clear: () => setForceUserSelectedNumbers(false), remove: (number: number) => setUserSelectedNumbers((current) => current.filter((value) => value !== number)) },
      { label: "Drought-break shortlist", numbers: droughtBreakSelectedNumbers, clear: () => setDroughtBreakSelectedNumbers([]), remove: (number: number) => setDroughtBreakSelectedNumbers((current) => current.filter((value) => value !== number)) },
      { label: "Paste-Weighted", numbers: pasteWeightedForcedNumbers, clear: () => setPasteWeightedForcedNumbers([]), remove: (number: number) => setPasteWeightedForcedNumbers((current) => current.filter((value) => value !== number)) },
      { label: "Signal Confluence", numbers: signalConfluenceForcedNumbers, clear: () => setSignalConfluenceForcedNumbers([]), remove: (number: number) => setSignalConfluenceForcedNumbers((current) => current.filter((value) => value !== number)) },
    ].map((source) => ({ ...source, numbers: source.numbers.filter((number) => activeSet.has(number)) }));
  }, [generationForcedNumbers, trendSelectedNumbers, previousNeighbourConstraintNumbers, hotColdForcedNumbers, forceUserSelectedNumbers, normalizedUserSelectedNumbersForGeneration, setUserSelectedNumbers, droughtBreakSelectedNumbers, pasteWeightedForcedNumbers, signalConfluenceForcedNumbers]);

  const previousNeighbourConstraintNumberSet = useMemo(
    () => new Set(previousNeighbourConstraintNumbers),
    [previousNeighbourConstraintNumbers],
  );

  const numberTrendExternalSelectedNumbers = useMemo(
    () => generationForcedNumbers.filter((number) => !trendSelectedNumbers.includes(number)),
    [generationForcedNumbers, trendSelectedNumbers],
  );

  const generationForcedOverflow = generationForcedNumbers.length > 8;

  const togglePreviousNeighbourTarget = useCallback((target: number) => {
    if (manualExcludedSet.has(target)) return;
    setPreviousNeighbourConstraintNumbers((current) => togglePreviousNeighbourConstraintTarget(current, target));
  }, [manualExcludedSet]);

  const toggleHotColdForcedNumber = useCallback((number: number) => {
    if (manualExcludedSet.has(number)) return;
    const next = toggleHotColdIncludeSelection({
      forcedNumbers: hotColdForcedNumbers,
      excludedNumbers: hotColdExcludedNumbers,
    }, number);
    setHotColdForcedNumbers(next.forcedNumbers);
    setHotColdExcludedNumbers(next.excludedNumbers);
    if (next.forcedNumbers.includes(number)) {
      setExcludedNumbers((current) => current.filter((value) => value !== number));
    }
  }, [hotColdExcludedNumbers, hotColdForcedNumbers, manualExcludedSet]);

  const toggleHotColdExcludedNumber = useCallback((number: number) => {
    const next = toggleHotColdExcludeSelection({
      forcedNumbers: hotColdForcedNumbers,
      excludedNumbers: hotColdExcludedNumbers,
    }, number);
    setHotColdForcedNumbers(next.forcedNumbers);
    setHotColdExcludedNumbers(next.excludedNumbers);
  }, [hotColdExcludedNumbers, hotColdForcedNumbers]);

  const toggleDroughtBreakSelectedNumber = useCallback((number: number) => {
    if (!Number.isInteger(number) || number < 1 || number > 45) return;
    if (manualExcludedSet.has(number)) return;
    const normalizedCurrent = normalizeHotColdGenerationNumbers(droughtBreakSelectedNumbers);
    const alreadySelected = normalizedCurrent.includes(number);
    if (alreadySelected) {
      setDroughtBreakSelectedNumbers(normalizedCurrent.filter((value) => value !== number));
      return;
    }
    if (normalizedCurrent.length >= MAX_DROUGHT_BREAK_FORCED_NUMBERS) return;
    setDroughtBreakSelectedNumbers(normalizeHotColdGenerationNumbers([...normalizedCurrent, number]));
    setExcludedNumbers((current) => current.filter((value) => value !== number));
  }, [droughtBreakSelectedNumbers, manualExcludedSet]);

  const togglePasteWeightedForcedNumber = useCallback((number: number) => {
    if (!Number.isInteger(number) || number < 1 || number > 45) return;
    if (manualExcludedSet.has(number)) return;
    setPasteWeightedForcedNumbers((current) => {
      const normalized = normalizeHotColdGenerationNumbers(current);
      return normalized.includes(number)
        ? normalized.filter((value) => value !== number)
        : normalizeHotColdGenerationNumbers([...normalized, number]);
    });
  }, [manualExcludedSet]);

  const wfmqyhMainNumberCounts = useMemo(
    () => buildWfmqyhNumberCounts(realFilteredHistory),
    [realFilteredHistory],
  );

  /**
   * Window appearances per group, shown on each group's card so the bias can be set
   * without scrolling away to find them. Mains and supplementaries together, because
   * that is what a group bias weights; the decade cards count mains only, so the two
   * figures are deliberately labelled differently rather than quietly disagreeing.
   */
  const wfmqyhAllNumberCounts = useMemo(
    () => buildWfmqyhNumberCounts(realFilteredHistory, { includeSupp: true }),
    [realFilteredHistory],
  );
  /**
   * Rolling per-draw rates for the decade cards, from the active WFMQYH window rather than the
   * calendar month the monthly totals above use. Each decade carries its own chance rate because
   * the decades are different sizes; comparing one decade's rate with another's is the mistake
   * the equal groups exist to prevent.
   */
  const decadeRollingAverages = useMemo(
    () => buildDecadeRollingAverages(realFilteredHistory, DEFAULT_ROLLING_SPAN),
    [realFilteredHistory],
  );

  const groupWfmqyhHits = useMemo(
    () => groupWindowHits(groupBiasMode, wfmqyhAllNumberCounts),
    [groupBiasMode, wfmqyhAllNumberCounts],
  );
  const groupWfmqyhTotal = useMemo(
    () => Object.values(groupWfmqyhHits).reduce((sum, value) => sum + value, 0),
    [groupWfmqyhHits],
  );
  const groupFairSharePercent = fairGroupSharePercent(groupBiasMode);
  const groupTypicalSwing = useMemo(
    () => typicalSharePercentSwing(groupBiasMode, realFilteredHistory.length),
    [groupBiasMode, realFilteredHistory.length],
  );

  const generationConstraintBucketSummaries = useMemo(() => {
    return (Object.keys(generationConstraintNumberBuckets) as GenerationConstraintBucketKey[]).reduce<Record<GenerationConstraintBucketKey, {
      numberCounts: { number: number; count: number }[];
      drawResultCounts: { hits: number; count: number }[];
    }>>((acc, bucketKey) => {
      const bucketNumbers = generationConstraintNumberBuckets[bucketKey];
      const bucketSet = new Set<number>(bucketNumbers);
      const drawHitCounts = new Map<number, number>();

      realFilteredHistory.forEach((draw) => {
        const hits = draw.main.filter((n) => bucketSet.has(n)).length;
        drawHitCounts.set(hits, (drawHitCounts.get(hits) ?? 0) + 1);
      });

      acc[bucketKey] = {
        numberCounts: bucketNumbers.map((number) => ({ number, count: wfmqyhMainNumberCounts.get(number) ?? 0 })),
        drawResultCounts: Array.from({ length: Math.min(bucketNumbers.length, 6) + 1 }, (_, hits) => ({
          hits,
          count: drawHitCounts.get(hits) ?? 0,
        })),
      };

      return acc;
    }, {} as Record<GenerationConstraintBucketKey, {
      numberCounts: { number: number; count: number }[];
      drawResultCounts: { hits: number; count: number }[];
    }>);
  }, [realFilteredHistory, wfmqyhMainNumberCounts]);

  const generationConstraintDecadeSummaries = useMemo(() => {
    return (Object.keys(generationConstraintDecadeBuckets) as GenerationConstraintDecadeKey[]).reduce<Record<GenerationConstraintDecadeKey, {
      numberCounts: { number: number; count: number }[];
      drawResultCounts: { hits: number; count: number }[];
    }>>((acc, bucketKey) => {
      const bucketNumbers = generationConstraintDecadeBuckets[bucketKey];
      const bucketSet = new Set<number>(bucketNumbers);
      const drawHitCounts = new Map<number, number>();

      realFilteredHistory.forEach((draw) => {
        const hits = draw.main.filter((n) => bucketSet.has(n)).length;
        drawHitCounts.set(hits, (drawHitCounts.get(hits) ?? 0) + 1);
      });

      acc[bucketKey] = {
        numberCounts: bucketNumbers.map((number) => ({ number, count: wfmqyhMainNumberCounts.get(number) ?? 0 })),
        drawResultCounts: Array.from({ length: Math.min(bucketNumbers.length, 6) + 1 }, (_, hits) => ({
          hits,
          count: drawHitCounts.get(hits) ?? 0,
        })),
      };

      return acc;
    }, {} as Record<GenerationConstraintDecadeKey, {
      numberCounts: { number: number; count: number }[];
      drawResultCounts: { hits: number; count: number }[];
    }>);
  }, [realFilteredHistory, wfmqyhMainNumberCounts]);

  const mainConstraintAutoExclusions = useMemo(() => {
    return deriveMainConstraintExclusions(
      exactConstraintRows.map(({ bucketKey, enabled, mode, count, singleDigitBoost, twoDigitBoost }) => ({
        bucketKey,
        enabled,
        mode,
        count,
        singleDigitBoost,
        twoDigitBoost,
      })),
      generationConstraintNumberBuckets,
      8
    );
  }, [exactConstraintRows]);

  const generationExcludedNumbers = useMemo(
    () => Array.from(new Set([...effectiveExcludedNumbers, ...mainConstraintAutoExclusions.excludedNumbers])).sort((a, b) => a - b),
    [effectiveExcludedNumbers, mainConstraintAutoExclusions.excludedNumbers]
  );
  const autoSelectionExcludedSet = useMemo(() => new Set(autoExcludedFromSelection), [autoExcludedFromSelection]);
  const bucketAutoExcludedSet = useMemo(
    () => new Set(mainConstraintAutoExclusions.excludedNumbers),
    [mainConstraintAutoExclusions.excludedNumbers]
  );

  const mainConstraintAutoExcludedLabel = useMemo(() => {
    if (!mainConstraintAutoExclusions.shouldApply) return "";
    const bucketLabelMap = new Map(exactConstraintRows.map(({ bucketKey, label }) => [bucketKey, label]));
    return mainConstraintAutoExclusions.excludedBucketKeys
      .map((bucketKey) => bucketLabelMap.get(bucketKey) ?? bucketKey)
      .join("; ");
  }, [exactConstraintRows, mainConstraintAutoExclusions]);

  const activeMainDigitBoostSummary = useMemo(() => {
    return exactConstraintRows
      .flatMap(({ bucketKey, singleDigitBoost, twoDigitBoost }) => {
        const bucketLabel = `bucket ${bucketKey.replace("main", "")}`;
        const parts: string[] = [];
        if (singleDigitBoost > 0) parts.push(`single-digit +${singleDigitBoost}`);
        if (twoDigitBoost > 0) parts.push(`two-digit +${twoDigitBoost}`);
        return parts.length > 0 ? [`${bucketLabel} (${parts.join(", ")})`] : [];
      })
      .join(", ");
  }, [exactConstraintRows]);

  const activeMainDigitRuleSummary = useMemo(() => {
    return exactConstraintRows
      .flatMap(({ bucketKey, mode, count }) => (
        mode !== "off" ? [`bucket ${bucketKey.replace("main", "")} ${formatMainDigitCountModeLabel(mode)} ${count}`] : []
      ))
      .join(", ");
  }, [exactConstraintRows]);

  const activeMainGroupBiasSummary = useMemo(
    () => biasSummary(groupBiasMode, mainGroupBiases),
    [groupBiasMode, mainGroupBiases],
  );
  const groupBiasOverlap = useMemo(
    () => buildGroupBiasOverlap(mainDecadeBiases, groupBiasMode, mainGroupBiases),
    [mainDecadeBiases, groupBiasMode, mainGroupBiases],
  );
  const activeMainDecadeBiasSummary = useMemo(() => {
    return mainDecadeConstraintRows
      .filter(({ bias }) => bias !== 0)
      .map(({ bucketKey, bias }) => `${bucketKey.replace("decade", "")}:${bias > 0 ? `+${bias}` : bias}`)
      .join(", ");
  }, [mainDecadeConstraintRows]);

  const drawBucketPatternDigitBoostResult = useMemo(
    () => buildDrawBucketPatternDigitBoosts(drawBucketPatternInfluenceRows, drawBucketPatternInfluenceEnabled),
    [drawBucketPatternInfluenceEnabled, drawBucketPatternInfluenceRows],
  );

  const drawBucketPatternInfluenceTrace = useMemo(
    () => formatDrawBucketPatternInfluenceTrace(drawBucketPatternDigitBoostResult, DEFAULT_RECENT_DRAW_BUCKET_WINDOW),
    [drawBucketPatternDigitBoostResult],
  );

  const effectiveMainBucketBoosts = useMemo<MainBucketBoostState>(() => {
    return (Object.keys(generationConstraintNumberBuckets) as GenerationConstraintBucketKey[]).reduce<MainBucketBoostState>((acc, bucketKey) => {
      const digit = Number(bucketKey.replace("main", ""));
      const leaderboardBoost = drawBucketPatternDigitBoostResult.boostsByDigit[digit] ?? { singleDigit: 0, twoDigit: 0 };
      acc[bucketKey] = {
        singleDigit: Math.min(5, mainBucketBoosts[bucketKey].singleDigit + leaderboardBoost.singleDigit),
        twoDigit: Math.min(5, mainBucketBoosts[bucketKey].twoDigit + leaderboardBoost.twoDigit),
      };
      return acc;
    }, { ...defaultMainBucketBoosts });
  }, [drawBucketPatternDigitBoostResult.boostsByDigit, mainBucketBoosts]);

  const digitWidthConstraintTargets = useMemo(() => deriveDigitWidthTargets({
    enabled: digitWidthConstraintEnabled,
    singleDigitPercent: digitWidthSingleDigitPercent,
    scope: digitWidthConstraintScope,
  }), [digitWidthConstraintEnabled, digitWidthSingleDigitPercent, digitWidthConstraintScope]);

  const repeatedTerminalFamiliesMax = repeatedTerminalDigitFamilyMaxForScope(repeatedTerminalFamiliesScope);
  const repeatedTerminalFamiliesRule = useMemo(() => normalizeRepeatedTerminalDigitFamilyRule({
    enabled: repeatedTerminalFamiliesEnabled,
    mode: repeatedTerminalFamiliesMode,
    count: repeatedTerminalFamiliesCount,
    scope: repeatedTerminalFamiliesScope,
  }), [
    repeatedTerminalFamiliesCount,
    repeatedTerminalFamiliesEnabled,
    repeatedTerminalFamiliesMode,
    repeatedTerminalFamiliesScope,
  ]);
  const repeatedTerminalFamiliesSummary = repeatedTerminalFamiliesRule
    ? formatRepeatedTerminalDigitFamilyRule(repeatedTerminalFamiliesRule)
    : "off";

  useEffect(() => {
    setRepeatedTerminalFamiliesCount((current) => {
      const next = Math.max(0, Math.min(repeatedTerminalDigitFamilyMaxForScope(repeatedTerminalFamiliesScope), Math.round(current)));
      return next === current ? current : next;
    });
  }, [repeatedTerminalFamiliesScope]);

  const mainDigitGenerationOptions = useMemo(() => ({
    main0: buildMainDigitGenerationOption(mainZeroSetEnabled, mainZeroSetMode, maxMainZeroSetCount, effectiveMainBucketBoosts.main0),
    main1: buildMainDigitGenerationOption(mainOneSetEnabled, mainOneSetMode, maxMainOneSetCount, effectiveMainBucketBoosts.main1),
    main2: buildMainDigitGenerationOption(mainTwoSetEnabled, mainTwoSetMode, maxMainTwoSetCount, effectiveMainBucketBoosts.main2),
    main3: buildMainDigitGenerationOption(mainThreeSetEnabled, mainThreeSetMode, maxMainThreeSetCount, effectiveMainBucketBoosts.main3),
    main4: buildMainDigitGenerationOption(mainFourSetEnabled, mainFourSetMode, maxMainFourSetCount, effectiveMainBucketBoosts.main4),
    main5: buildMainDigitGenerationOption(mainFiveSetEnabled, mainFiveSetMode, maxMainFiveSetCount, effectiveMainBucketBoosts.main5),
    main6: buildMainDigitGenerationOption(mainSixSetEnabled, mainSixSetMode, maxMainSixSetCount, effectiveMainBucketBoosts.main6),
    main7: buildMainDigitGenerationOption(mainSevenSetEnabled, mainSevenSetMode, maxMainSevenSetCount, effectiveMainBucketBoosts.main7),
    main8: buildMainDigitGenerationOption(mainEightSetEnabled, mainEightSetMode, maxMainEightSetCount, effectiveMainBucketBoosts.main8),
    main9: buildMainDigitGenerationOption(mainNineSetEnabled, mainNineSetMode, maxMainNineSetCount, effectiveMainBucketBoosts.main9),
  }), [
    mainZeroSetEnabled,
    mainZeroSetMode,
    maxMainZeroSetCount,
    mainOneSetEnabled,
    mainOneSetMode,
    maxMainOneSetCount,
    mainTwoSetEnabled,
    mainTwoSetMode,
    maxMainTwoSetCount,
    mainThreeSetEnabled,
    mainThreeSetMode,
    maxMainThreeSetCount,
    mainFourSetEnabled,
    mainFourSetMode,
    maxMainFourSetCount,
    mainFiveSetEnabled,
    mainFiveSetMode,
    maxMainFiveSetCount,
    mainSixSetEnabled,
    mainSixSetMode,
    maxMainSixSetCount,
    mainSevenSetEnabled,
    mainSevenSetMode,
    maxMainSevenSetCount,
    mainEightSetEnabled,
    mainEightSetMode,
    maxMainEightSetCount,
    mainNineSetEnabled,
    mainNineSetMode,
    maxMainNineSetCount,
    effectiveMainBucketBoosts,
  ]);

  const mainDecadeGenerationBiases = useMemo(() => ({ ...mainDecadeBiases }), [mainDecadeBiases]);
  const mainGroupGenerationBiases = useMemo(
    () => ({ mode: groupBiasMode, biases: { ...mainGroupBiases } }),
    [groupBiasMode, mainGroupBiases],
  );

  const activeWindowSize = realFilteredHistory.length;
  const latestObservedMonthDrawCount = useMemo(
    () => getLatestObservedMonthDrawCount(realHistory),
    [realHistory],
  );
  const repeatWindowDefaultFromLatestMonth = latestObservedMonthDrawCount
    ? Math.min(latestObservedMonthDrawCount.drawCount, activeWindowSize || latestObservedMonthDrawCount.drawCount)
    : activeWindowSize;
  const effectiveRepeatWindowSizeW = Math.min(Math.max(0, repeatWindowSizeW), activeWindowSize);
  const repeatUnionNumbers = useMemo(() => {
    const union = new Set<number>();
    if (effectiveRepeatWindowSizeW <= 0) return union;
    realFilteredHistory.slice(realFilteredHistory.length - effectiveRepeatWindowSizeW).forEach((draw) => {
      [...draw.main, ...draw.supp].forEach((number) => union.add(number));
    });
    return union;
  }, [effectiveRepeatWindowSizeW, realFilteredHistory]);
  const repeatUnionUniqueCount = repeatUnionNumbers.size;
  const activeRepeatMonthlyConstraints = useMemo(() => (
    maxMonthlyFrequencyConstraints(
      monthlyConstraintPayload?.constraints,
      acceptanceNeedsEnabled ? effectiveMianCounts : null,
      monthlyOriginCounts,
    )
  ), [acceptanceNeedsEnabled, effectiveMianCounts, monthlyConstraintPayload, monthlyOriginCounts]);
  const activeRepeatMonthlyBuckets = monthlyOriginEnabled ? monthlyOriginProfile.currentBuckets : monthlyConstraintPayload?.buckets ?? monthlyBucketSetsAlways ?? null;
  const repeatUnionMonthlyFeasibility = useMemo(() => {
    if (repeatUnionNumbers.size === 0 || !activeRepeatMonthlyBuckets) return null;
    const activeRequirements = MONTHLY_FREQUENCY_KEYS
      .map((key) => ({ key, required: Math.max(0, Math.trunc(activeRepeatMonthlyConstraints[key] ?? 0)) }))
      .filter((entry) => entry.required > 0);
    if (activeRequirements.length === 0) return null;

    let requiredOutsideRepeat = 0;
    let totalRequired = 0;
    const shortageDetails: string[] = [];
    const impossibleDetails: string[] = [];

    for (const { key, required } of activeRequirements) {
      totalRequired += required;
      const bucket = activeRepeatMonthlyBuckets[key];
      const inRepeatPool = Array.from(bucket).filter((number) => repeatUnionNumbers.has(number)).length;
      const shortage = Math.max(0, required - inRepeatPool);
      if (shortage > 0) {
        requiredOutsideRepeat += shortage;
        shortageDetails.push(`${MONTHLY_FREQUENCY_SHORT_LABELS[key]} needs ${required}, repeat-pool has ${inRepeatPool}`);
      }
      if (bucket.size < required) {
        impossibleDetails.push(`${MONTHLY_FREQUENCY_SHORT_LABELS[key]} needs ${required}, bucket has ${bucket.size}`);
      }
    }

    return {
      maxFeasibleHits: Math.max(0, Math.min(8, 8 - requiredOutsideRepeat)),
      requiredOutsideRepeat,
      totalRequired,
      shortageDetails,
      impossibleDetails,
    };
  }, [activeRepeatMonthlyBuckets, activeRepeatMonthlyConstraints, repeatUnionNumbers]);
  const repeatUnionRawCandidateMax = Math.min(8, repeatUnionUniqueCount);
  const repeatUnionInputMax = repeatUnionRawCandidateMax;
  const repeatUnionCandidateMax = Math.min(
    repeatUnionRawCandidateMax,
    repeatUnionMonthlyFeasibility?.maxFeasibleHits ?? repeatUnionRawCandidateMax,
  );
  const repeatUnionEnabled = repeatWindowSizeW > 0 && minFromRecentUnionM > 0 && activeWindowSize > 0;
  const repeatUnionSummary = repeatUnionEnabled
    ? `W ${repeatWindowSizeW}${effectiveRepeatWindowSizeW !== repeatWindowSizeW ? ` (${effectiveRepeatWindowSizeW} effective)` : ""} · M ${minFromRecentUnionM}`
    : `off (W ${repeatWindowSizeW} · M ${minFromRecentUnionM})`;
  const repeatUnionMonthlyCompatibilityTrace = repeatUnionEnabled && repeatUnionMonthlyFeasibility
    ? [
      `Repeat + monthly bucket compatibility: M=${minFromRecentUnionM}, feasible repeat-pool max=${repeatUnionMonthlyFeasibility.maxFeasibleHits}`,
      repeatUnionMonthlyFeasibility.requiredOutsideRepeat > 0
        ? `because at least ${repeatUnionMonthlyFeasibility.requiredOutsideRepeat} required bucket number${repeatUnionMonthlyFeasibility.requiredOutsideRepeat === 1 ? "" : "s"} must come from outside the newest-draw pool (${repeatUnionMonthlyFeasibility.shortageDetails.join("; ")})`
        : "all active bucket minimums can be satisfied inside the repeat pool",
      repeatUnionMonthlyFeasibility.totalRequired > 8
        ? `total active bucket minimums sum to ${repeatUnionMonthlyFeasibility.totalRequired}, above the 8-number candidate size`
        : null,
      repeatUnionMonthlyFeasibility.impossibleDetails.length > 0
        ? `bucket-size conflict: ${repeatUnionMonthlyFeasibility.impossibleDetails.join("; ")}`
        : null,
      minFromRecentUnionM > repeatUnionMonthlyFeasibility.maxFeasibleHits
        ? "INCOMPATIBLE: lower the repeat-pool minimum or loosen the monthly/stage bucket counts."
        : "compatible.",
    ].filter(Boolean).join(" · ")
    : null;
  const generatedCandidateCountWindowDefault = useMemo(
    () => getGeneratedCandidateCountWindowDefault(activeWindowSize, DEFAULT_GENERATED_CANDIDATE_COUNT),
    [activeWindowSize],
  );
  const mostRecentDrawDateLabel = useMemo(() => {
    if (realHistory.length === 0) return "no real draws yet";
    const latestDraw = realHistory.reduce((latest, draw) => {
      return parseCsvDateToEpoch(draw.date) >= parseCsvDateToEpoch(latest.date) ? draw : latest;
    }, realHistory[0]);
    return latestDraw.date || "unknown date";
  }, [realHistory]);

  // Default the repeat pool to the latest observed month, capped by the active WFMQYH window.
  useEffect(() => {
    if (repeatWindowAuto && activeWindowSize > 0) {
      setRepeatWindowSizeW(repeatWindowDefaultFromLatestMonth);
    }
  }, [activeWindowSize, repeatWindowDefaultFromLatestMonth, repeatWindowAuto]);

  useEffect(() => {
    const previousWindowDefault = lastWindowDefaultNumCandidatesRef.current;
    setNumCandidatesState((previousCount) => (
      previousCount === previousWindowDefault
        ? generatedCandidateCountWindowDefault
        : previousCount
    ));
    lastWindowDefaultNumCandidatesRef.current = generatedCandidateCountWindowDefault;
  }, [generatedCandidateCountWindowDefault]);

  const sde1Exclusions = useMemo(
    () => (knobs.enableSDE1 ? getSDE1FilteredPool(realFilteredHistory).excludedNumbers : []),
    [knobs.enableSDE1, realFilteredHistory],
  );
  const hc3Exclusions = useMemo(
    () => (knobs.enableHC3 ? getHC3OverlapNumbers(realFilteredHistory) : []),
    [knobs.enableHC3, realFilteredHistory],
  );
  const allExclusions = useMemo(
    () => Array.from(new Set([...generationExcludedNumbers, ...sde1Exclusions, ...hc3Exclusions])).sort((a, b) => a - b),
    [generationExcludedNumbers, hc3Exclusions, sde1Exclusions]
  );
  const bucketCoveragePlannerBuckets = monthlyOriginEnabled ? monthlyOriginProfile.currentBuckets : monthlyConstraintPayload?.buckets ?? monthlyBucketSetsAlways ?? null;
  // Single source of truth for "do monthly minimums actually reach the generator".
  // Both generation call sites and the receipt read this; nothing re-derives it.
  const monthlyCountsGate = useMemo(() => resolveMonthlyCountsGate({
    construction: monthlyConstructiveEnabled ? monthlyConstraintPayload?.constraints : null,
    acceptanceNeeds: acceptanceNeedsEnabled ? effectiveMianCounts : null,
    monthlyOrigin: monthlyOriginCounts,
    buckets: bucketCoveragePlannerBuckets,
    fillScope: monthlyOriginEnabled ? "draw" : "entry",
  }), [acceptanceNeedsEnabled, bucketCoveragePlannerBuckets, effectiveMianCounts, monthlyConstraintPayload,
    monthlyConstructiveEnabled, monthlyOriginCounts, monthlyOriginEnabled]);
  const bucketCoveragePlannerCounts = monthlyCountsGate.counts;
  const bucketCoveragePlannerCountTotal = monthlyCountsGate.total;
  const bucketCoveragePlannerPoolSize = rwr45Enabled
    ? RWR45_CANDIDATE_COUNT
    : numCandidates * Math.max(1, overgenFactor);
  const bucketCoveragePlannerIgnoredBucketKeys = useMemo<MonthlyBucketKey[]>(
    () => (bucketCoveragePlannerIgnoreUndrawn ? ["undrawn"] : []),
    [bucketCoveragePlannerIgnoreUndrawn],
  );
  const bucketCoveragePlannerPreview = useMemo(() => (
    analyzeBucketCoveragePlanner({
      enabled: bucketCoveragePlannerEnabled,
      constraints: bucketCoveragePlannerCountTotal > 0 ? bucketCoveragePlannerCounts : null,
      buckets: bucketCoveragePlannerBuckets,
      ignoredBucketKeys: bucketCoveragePlannerIgnoredBucketKeys,
      excludedNumbers: allExclusions,
      forcedNumbers: generationForcedNumbers,
      requestedPoolSize: bucketCoveragePlannerPoolSize,
      candidateSlots: 8,
      maxFullCoverage: BUCKET_COVERAGE_FULL_LIMIT,
      maxSampledCoverage: BUCKET_COVERAGE_SAMPLED_LIMIT,
    })
  ), [
    allExclusions,
    bucketCoveragePlannerBuckets,
    bucketCoveragePlannerCountTotal,
    bucketCoveragePlannerCounts,
    bucketCoveragePlannerEnabled,
    bucketCoveragePlannerIgnoredBucketKeys,
    bucketCoveragePlannerPoolSize,
    generationForcedNumbers,
  ]);
  const selectionUnavailableNumbers = allExclusions;
  const selectionUnavailableSet = useMemo(
    () => new Set(selectionUnavailableNumbers),
    [selectionUnavailableNumbers],
  );
  const toggleSignalConfluenceForcedNumber = useCallback((number: number) => {
    if (!Number.isInteger(number) || number < 1 || number > 45) return;
    if (selectionUnavailableSet.has(number)) return;
    setSignalConfluenceForcedNumbers((current) => {
      const normalized = normalizeHotColdGenerationNumbers(current);
      if (normalized.includes(number)) {
        return normalized.filter((value) => value !== number);
      }
      const alreadyForcedByAnotherSource = generationForcedNumbers.includes(number);
      if (!alreadyForcedByAnotherSource && generationForcedNumbers.length >= 8) {
        return normalized;
      }
      return normalizeHotColdGenerationNumbers([...normalized, number]);
    });
  }, [generationForcedNumbers, selectionUnavailableSet]);
  const toggleSharedUserSelectedNumber = useCallback((number: number) => {
    if (!Number.isInteger(number) || number < 1 || number > 45) return;
    if (selectionUnavailableSet.has(number)) return;
    setUserSelectedNumbers((current) => toggleUserSelectedNumber(current, number));
  }, [selectionUnavailableSet]);
  const addSharedUserSelectedNumbers = useCallback((numbers: number[]) => {
    setUserSelectedNumbers(current => removeUserExcludedNumbers([...current, ...numbers], selectionUnavailableNumbers));
  }, [selectionUnavailableNumbers]);
  /**
   * Replace the shared selection with a month's undrawn numbers. This discards whatever was
   * selected, so the toast reports what it replaced rather than letting the loss be silent.
   */
  const useUndrawnNumbersAsSelection = useCallback((numbers: number[], monthLabel: string) => {
    const usable = removeUserExcludedNumbers(numbers, selectionUnavailableNumbers);
    if (usable.length === 0) {
      showToast(`Every number undrawn in ${monthLabel} is currently excluded, so the selection was left unchanged.`);
      return;
    }
    const dropped = numbers.length - usable.length;
    setUserSelectedNumbers((current) => {
      const replaced = current.length;
      showToast(
        `User Selected numbers replaced with ${usable.length} number${usable.length === 1 ? "" : "s"} undrawn in ${monthLabel}`
        + (replaced > 0 ? `, clearing the ${replaced} previously selected` : "")
        + (dropped > 0 ? `. ${dropped} excluded number${dropped === 1 ? " was" : "s were"} left out` : "")
        + ".",
      );
      return usable;
    });
  }, [selectionUnavailableNumbers]);
  const strictDroughtQuotaShortlist = useMemo(
    () => buildStrictDroughtQuotaShortlist(realFilteredHistory, realHistory, {
      threshold: STRICT_DROUGHT_DEFAULT_THRESHOLD,
      topK: STRICT_DROUGHT_QUOTA_TOP_K,
    }),
    [realFilteredHistory, realHistory],
  );
  const strictDroughtQuotaEligibleNumbers = useMemo(
    () => strictDroughtQuotaShortlist.numbers.filter((number) => !selectionUnavailableSet.has(number)),
    [selectionUnavailableSet, strictDroughtQuotaShortlist.numbers],
  );
  const empiricalDroughtQuotaShortlist = useMemo(
    () => buildEmpiricalDroughtQuotaShortlist(realFilteredHistory, {
      topK: STRICT_DROUGHT_QUOTA_TOP_K,
    }),
    [realFilteredHistory],
  );
  const empiricalDroughtQuotaEligibleNumbers = useMemo(
    () => empiricalDroughtQuotaShortlist.numbers.filter((number) => !selectionUnavailableSet.has(number)),
    [empiricalDroughtQuotaShortlist.numbers, selectionUnavailableSet],
  );
  const droughtQuotaOverlapNumbers = useMemo(
    () => strictDroughtQuotaEligibleNumbers.filter((number) => empiricalDroughtQuotaEligibleNumbers.includes(number)),
    [empiricalDroughtQuotaEligibleNumbers, strictDroughtQuotaEligibleNumbers],
  );
  const strictDroughtQuotaAdvice = useMemo(
    () => buildStrictDroughtQuotaAdvice(baselineHistory, {
      targetDrawOrdinal: planningDrawContext.targetDrawOrdinal,
      targetMonthExpectedDrawCount: planningDrawContext.targetMonthExpectedDrawCount,
      currentShortlistSize: strictDroughtQuotaEligibleNumbers.length,
      threshold: strictDroughtQuotaShortlist.threshold,
      topK: strictDroughtQuotaShortlist.topK,
    }),
    [
      baselineHistory,
      planningDrawContext.targetDrawOrdinal,
      planningDrawContext.targetMonthExpectedDrawCount,
      strictDroughtQuotaEligibleNumbers.length,
      strictDroughtQuotaShortlist.threshold,
      strictDroughtQuotaShortlist.topK,
    ],
  );
  const empiricalDroughtQuotaAdvice = useMemo(
    () => buildEmpiricalDroughtQuotaAdvice(baselineHistory, {
      currentShortlistSize: empiricalDroughtQuotaEligibleNumbers.length,
      topK: empiricalDroughtQuotaShortlist.topK,
    }),
    [
      baselineHistory,
      empiricalDroughtQuotaEligibleNumbers.length,
      empiricalDroughtQuotaShortlist.topK,
    ],
  );
  const strictDroughtQuotaEffectiveMin = useMemo(() => {
    if (strictDroughtQuotaMode === "off") return 0;
    const raw = strictDroughtQuotaMode === "advised"
      ? strictDroughtQuotaAdvice.recommendedMinCount
      : strictDroughtQuotaManualMin;
    return Math.max(0, Math.min(8, Math.floor(raw)));
  }, [
    strictDroughtQuotaAdvice.recommendedMinCount,
    strictDroughtQuotaEligibleNumbers.length,
    strictDroughtQuotaManualMin,
    strictDroughtQuotaMode,
  ]);
  const empiricalDroughtQuotaEffectiveMin = useMemo(() => {
    if (empiricalDroughtQuotaMode === "off") return 0;
    const raw = empiricalDroughtQuotaMode === "advised"
      ? empiricalDroughtQuotaAdvice.recommendedMinCount
      : empiricalDroughtQuotaManualMin;
    return Math.max(0, Math.min(8, Math.floor(raw)));
  }, [
    empiricalDroughtQuotaAdvice.recommendedMinCount,
    empiricalDroughtQuotaEligibleNumbers.length,
    empiricalDroughtQuotaManualMin,
    empiricalDroughtQuotaMode,
  ]);
  const strictDroughtQuotaSummary = strictDroughtQuotaMode === "off"
    ? "off"
    : `${strictDroughtQuotaMode === "advised" ? "SDSR" : "manual"} min ${strictDroughtQuotaEffectiveMin}`;
  const empiricalDroughtQuotaSummary = empiricalDroughtQuotaMode === "off"
    ? "off"
    : `${empiricalDroughtQuotaMode === "advised" ? "hazard" : "manual"} min ${empiricalDroughtQuotaEffectiveMin}`;
  const droughtQuotaSummary = `strict ${strictDroughtQuotaSummary} · empirical ${empiricalDroughtQuotaSummary}`;
  const strictDroughtQuotaGenerationOptions = useMemo<GenerateWorkerArgs["strictDroughtQuotaOptions"] | undefined>(() => {
    if (strictDroughtQuotaMode === "off") return undefined;
    return {
      enabled: true,
      minCount: strictDroughtQuotaEffectiveMin,
      shortlist: strictDroughtQuotaShortlist.numbers,
      rankMultipliers: droughtQuotaBoostEnabled ? strictDroughtQuotaShortlist.rankMultipliers : undefined,
      sourceLabel: strictDroughtQuotaMode === "advised"
        ? `SDSR-advised · ${strictDroughtQuotaAdvice.sourceLabel}`
        : "manual",
    };
  }, [
    strictDroughtQuotaAdvice.sourceLabel,
    strictDroughtQuotaEffectiveMin,
    strictDroughtQuotaMode,
    strictDroughtQuotaShortlist.numbers,
    strictDroughtQuotaShortlist.rankMultipliers,
    droughtQuotaBoostEnabled,
  ]);
  const empiricalDroughtQuotaGenerationOptions = useMemo<GenerateWorkerArgs["empiricalDroughtQuotaOptions"] | undefined>(() => {
    if (empiricalDroughtQuotaMode === "off") return undefined;
    return {
      enabled: true,
      minCount: empiricalDroughtQuotaEffectiveMin,
      shortlist: empiricalDroughtQuotaShortlist.numbers,
      rankMultipliers: droughtQuotaBoostEnabled ? empiricalDroughtQuotaShortlist.rankMultipliers : undefined,
      sourceLabel: empiricalDroughtQuotaMode === "advised"
        ? `hazard-advised · ${empiricalDroughtQuotaAdvice.sourceLabel}`
        : "manual",
    };
  }, [
    empiricalDroughtQuotaAdvice.sourceLabel,
    empiricalDroughtQuotaEffectiveMin,
    empiricalDroughtQuotaMode,
    empiricalDroughtQuotaShortlist.numbers,
    empiricalDroughtQuotaShortlist.rankMultipliers,
    droughtQuotaBoostEnabled,
  ]);
  const strictDroughtQuotaTraceLine = useCallback((label: string): string | null => {
    if (strictDroughtQuotaMode === "off") return null;
    const current = strictDroughtQuotaEligibleNumbers.length
      ? `current eligible top ${strictDroughtQuotaEligibleNumbers.length}: ${strictDroughtQuotaEligibleNumbers.join(", ")}`
      : "current eligible top shortlist is empty";
    if (strictDroughtQuotaMode === "advised") {
      return `[TRACE] ${label}: Strict drought quota SDSR-advised ${strictDroughtQuotaAdvice.shouldApplyQuota ? "ON" : "observe-only"}; effective minimum ${strictDroughtQuotaEffectiveMin}; ${current}; ${strictDroughtQuotaAdvice.reason}`;
    }
    return `[TRACE] ${label}: Strict drought quota manual ON; effective minimum ${strictDroughtQuotaEffectiveMin}; ${current}.`;
  }, [
    strictDroughtQuotaAdvice.reason,
    strictDroughtQuotaAdvice.shouldApplyQuota,
    strictDroughtQuotaEffectiveMin,
    strictDroughtQuotaEligibleNumbers,
    strictDroughtQuotaMode,
  ]);
  const empiricalDroughtQuotaTraceLine = useCallback((label: string): string | null => {
    if (empiricalDroughtQuotaMode === "off") return null;
    const current = empiricalDroughtQuotaEligibleNumbers.length
      ? `current eligible top ${empiricalDroughtQuotaEligibleNumbers.length}: ${empiricalDroughtQuotaEligibleNumbers.join(", ")}`
      : "current eligible top empirical shortlist is empty";
    if (empiricalDroughtQuotaMode === "advised") {
      return `[TRACE] ${label}: Empirical drought quota hazard-advised ${empiricalDroughtQuotaAdvice.shouldApplyQuota ? "ON" : "observe-only"}; effective minimum ${empiricalDroughtQuotaEffectiveMin}; ${current}; ${empiricalDroughtQuotaAdvice.reason}`;
    }
    return `[TRACE] ${label}: Empirical drought quota manual ON; effective minimum ${empiricalDroughtQuotaEffectiveMin}; ${current}.`;
  }, [
    empiricalDroughtQuotaAdvice.reason,
    empiricalDroughtQuotaAdvice.shouldApplyQuota,
    empiricalDroughtQuotaEffectiveMin,
    empiricalDroughtQuotaEligibleNumbers,
    empiricalDroughtQuotaMode,
  ]);
  const hotColdExcludedSet = useMemo(
    () => new Set(hotColdExcludedNumbers),
    [hotColdExcludedNumbers],
  );
  const sde1ExcludedSet = useMemo(
    () => new Set(sde1Exclusions),
    [sde1Exclusions],
  );
  const hc3ExcludedSet = useMemo(
    () => new Set(hc3Exclusions),
    [hc3Exclusions],
  );
  const pruneSelectionUnavailableNumbers = useCallback((current: number[], limit?: number): number[] => {
    const pruned = removeUserExcludedNumbers(current, selectionUnavailableNumbers);
    const next = typeof limit === "number" ? pruned.slice(0, limit) : pruned;
    return current.length === next.length && current.every((value, index) => value === next[index])
      ? current
      : next;
  }, [selectionUnavailableNumbers]);

  useEffect(() => {
    const removed = removedForcedInclusions([
      { label: "Number Trends", numbers: trendSelectedNumbers },
      { label: "Latest draw +/-1/+/-2 builder", numbers: previousNeighbourConstraintNumbers },
      { label: "Hot vs Cold", numbers: hotColdForcedNumbers },
      { label: "Drought-break shortlist", numbers: droughtBreakSelectedNumbers },
      { label: "Paste-Weighted", numbers: pasteWeightedForcedNumbers },
      { label: "Signal Confluence", numbers: signalConfluenceForcedNumbers },
    ], [
      { label: "User Exclusions", numbers: excludedNumbers },
      { label: "Hot vs Cold exclusions", numbers: hotColdExcludedNumbers },
      { label: "Exclude unselected", numbers: autoExcludedFromSelection },
      { label: "Ending-digit auto-exclusions", numbers: mainConstraintAutoExclusions.excludedNumbers },
      { label: "SDE1", numbers: sde1Exclusions },
      { label: "HC3", numbers: hc3Exclusions },
    ]);
    if (removed.length) {
      setForcedRemovalNotice(removed);
      setTrace((current) => [...current, ...removed.map((row) => `[TRACE] Exclusions removed forced inclusion ${row.number} from ${row.inclusionSources.join(", ")}: excluded by ${row.exclusionSources.join(", ")}.`)]);
    }
    setTrendSelectedNumbers((current) => pruneSelectionUnavailableNumbers(current));
    setPreviousNeighbourConstraintNumbers((current) => pruneSelectionUnavailableNumbers(current));
    setHotColdForcedNumbers((current) => pruneSelectionUnavailableNumbers(current));
    setDroughtBreakSelectedNumbers((current) => pruneSelectionUnavailableNumbers(current, MAX_DROUGHT_BREAK_FORCED_NUMBERS));
    setPasteWeightedForcedNumbers((current) => pruneSelectionUnavailableNumbers(current));
    setSignalConfluenceForcedNumbers((current) => pruneSelectionUnavailableNumbers(current));
    setUserSelectedNumbers((current) => pruneSelectionUnavailableNumbers(current));
    setSelectedCarryOverBoostNumbers((current) => pruneSelectionUnavailableNumbers(current));
  }, [pruneSelectionUnavailableNumbers, trendSelectedNumbers, previousNeighbourConstraintNumbers, hotColdForcedNumbers,
    droughtBreakSelectedNumbers, pasteWeightedForcedNumbers, signalConfluenceForcedNumbers, excludedNumbers,
    hotColdExcludedNumbers, autoExcludedFromSelection, mainConstraintAutoExclusions.excludedNumbers, sde1Exclusions, hc3Exclusions]);

  const temperatureSignal = useMemo(
    () => computeTemperatureSignal(realFilteredHistory, {
      alpha: 0.25,
      hybridWeight: 0.6,
      emaNormalize: "per-number",
      enforcePeaks: true,
      metric: "hybrid",
      heightNumbers: 45
    }),
    [realFilteredHistory]
  );

  const sharedHotColdSummary = useMemo(
    () => analyzeHotColdRankingProfile(realHistory, hotColdRankingSettings, activeWindowSize),
    [realHistory, hotColdRankingSettings, activeWindowSize],
  );
  const hotColdScopeLabel = `Hot vs Cold profile: ${sharedHotColdSummary.totalDraws} all real draws; ${hotColdRankingSettings.includeSupp ? "mains + supps" : "mains only"}; recent ${sharedHotColdSummary.recentWindow}; half-life ${formatHotColdWindowChoiceLabel(parseHotColdWindowChoice(hotColdRankingSettings.halfLifeChoice, 10), realHistory.length, 10, "halfLife", activeWindowSize)}.`;
  const portfolioHotColdRows = useMemo<PortfolioHotColdEvidenceRow[]>(() => {
    if (sharedHotColdSummary.totalDraws === 0) return [];
    return sharedHotColdSummary.rows.map((row) => ({
      number: row.number,
      status: row.status,
      hotScore: row.hotScore,
      hotRank: row.hotRank,
      recentRank: row.recentRank,
      recentCount: row.recentCount,
      weightedRank: row.weightedRank,
    }));
  }, [sharedHotColdSummary]);

  const portfolioWindowShapeRows = useMemo(
    () => buildPortfolioWindowShapeEvidence(realFilteredHistory, { includeSupp: false }).rows,
    [realFilteredHistory],
  );

  // Row simulation
  const [simulatedDraw, setSimulatedDraw] = useState<(Draw & { evidencePortfolioSimulationKey?: string; simulationOrigin?: DgaSimulationOrigin }) | null>(null);
  const [simSource, setSimSource] = useState<'none' | 'user' | 'candidate' | 'dga-strip'>('none');
  const [simCandidateIdx, setSimCandidateIdx] = useState<number | null>(null);
  const [predictionJournalOpen, setPredictionJournalOpen] = useState<boolean>(false);
  const [predictionJournalDraftRequest, setPredictionJournalDraftRequest] = useState<PredictionJournalDraftRequest | null>(null);
  const [predictionJournalEntriesRequestId, setPredictionJournalEntriesRequestId] = useState(0);
  const [nextDrawEvidenceResultForConfluence, setNextDrawEvidenceResultForConfluence] = useState<NextDrawEvidenceResult | null>(null);
  const [previousNeighbourAtlasScope, setPreviousNeighbourAtlasScope] = useState<PreviousNeighbourScope>("mains-plus-supps");
  // The ±1/±2 cloud is built from the immediately preceding draw. It was a user choice of one
  // or two draws; two covers most of the field and answers a different question from the one the
  // generator's rules act on.
  const previousNeighbourAtlasLookback = 1 as const;
  const [previousNeighbourAtlasHistorySource, setPreviousNeighbourAtlasHistorySource] = useState<PreviousNeighbourAtlasHistorySource>("baseline");
  const [showDgaNeighbourAtlasOverlay, setShowDgaNeighbourAtlasOverlay] = useState(false);
  // On by default so a target ticked in the Constraint Builder shows in the grid at once.
  const [showDgaConstraintTargets, setShowDgaConstraintTargets] = useState(true);
  const predictionJournalDraftIdRef = useRef(0);
  const predictionJournalEntriesRequestIdRef = useRef(0);

  const previousNeighbourAtlasAnalysis = useMemo(
    () => analyzePreviousNeighbourCountShapeAtlas(
      previousNeighbourAtlasHistorySource === "baseline" ? realHistory : realFilteredHistory,
      {
        scope: previousNeighbourAtlasScope,
        lookbackDraws: previousNeighbourAtlasLookback,
        excludedTargetMonthLabels: previousNeighbourAtlasHistorySource === "baseline"
          ? baselineHistoryScope.excludedMonthLabels
          : [],
      },
    ),
    [
      baselineHistoryScope.excludedMonthLabels,
      previousNeighbourAtlasHistorySource,
      previousNeighbourAtlasLookback,
      previousNeighbourAtlasScope,
      realFilteredHistory,
      realHistory,
    ],
  );
  const previousNeighbourAtlasEvidence = useMemo<PreviousNeighbourAtlasEvidenceSnapshot>(
    () => buildPreviousNeighbourAtlasEvidence(previousNeighbourAtlasAnalysis, {
      historySource: previousNeighbourAtlasHistorySource,
      historySourceLabel: previousNeighbourAtlasHistorySource === "baseline"
        ? baselineHistoryScopeLabel
        : `Current WFMQYH (${realFilteredHistory.length} real draws)`,
      targetDate: planningDrawContext.targetDrawDate,
      targetDrawOrdinal: planningDrawContext.targetDrawOrdinal,
      targetMonthExpectedDrawCount: planningDrawContext.targetMonthExpectedDrawCount,
    }),
    [
      baselineHistoryScopeLabel,
      planningDrawContext.targetDrawDate,
      planningDrawContext.targetDrawOrdinal,
      planningDrawContext.targetMonthExpectedDrawCount,
      previousNeighbourAtlasAnalysis,
      previousNeighbourAtlasHistorySource,
      realFilteredHistory.length,
    ],
  );

  const dgaNeighbourAtlasOverlayNumbers = useMemo(
    () => previousNeighbourAtlasEvidence?.currentCloud?.targetNumbers ?? [],
    [previousNeighbourAtlasEvidence],
  );
  const dgaNeighbourAtlasOverlayLabels = useMemo(
    () => Object.fromEntries(
      (previousNeighbourAtlasEvidence?.currentCloud?.numbers ?? []).map((row) => [
        row.number,
        row.directions.length ? row.directions.join("/") : "target",
      ]),
    ) as Record<number, string>,
    [previousNeighbourAtlasEvidence],
  );

  const selectionInsightsAnchorNumbers = useMemo(
    () => mergeSelectionInsightAnchorNumbers(userSelectedNumbers, generationForcedNumbers),
    [generationForcedNumbers, userSelectedNumbers],
  );

  const selectionInsightsWindowAnalytics = useMemo(
    () => buildSelectionInsightsAnalytics(realFilteredHistory, selectionInsightsAnchorNumbers, { topKTriplets: 10 }),
    [realFilteredHistory, selectionInsightsAnchorNumbers],
  );
  const selectionInsightsAllHistoryAnalytics = useMemo(
    () => buildSelectionInsightsAnalytics(realHistory, selectionInsightsAnchorNumbers, { topKTriplets: 10 }),
    [realHistory, selectionInsightsAnchorNumbers],
  );

  const selectionInsightsPredictedCompanionRows = useMemo(
    () => buildSelectionInsightPredictedCompanions(selectionInsightsWindowAnalytics, selectionInsightsAllHistoryAnalytics).slice(0, 12),
    [selectionInsightsAllHistoryAnalytics, selectionInsightsWindowAnalytics],
  );

  const signalConfluenceScoringNumberRows = useMemo(
    () => analyzeScoringSystemDiagnostics(realHistory, realFilteredHistory, { scope: "mains-plus-supps" }).numberRows,
    [realFilteredHistory, realHistory],
  );

  const signalConfluenceDrawBucketPatternRows = useMemo<DrawBucketPatternGenerationInfluenceRow[]>(() => {
    const stats = analyzeDrawBucketPatterns(realFilteredHistory, {
      includeSupp: true,
      recentWindowSize: DEFAULT_RECENT_DRAW_BUCKET_WINDOW,
    });
    return buildDrawBucketPatternLeaderboard(stats, "overall").map((row) => ({
      key: row.stat.key,
      label: row.stat.label,
      numbers: row.stat.numbers,
      recentAverageHits: row.recentAverageHits,
    }));
  }, [realFilteredHistory]);

  // DGA grid strips mirror the shared user-selected numbers; DGA simulation uses the first 8.
  const [mirrorDgaStripToPreviousNeighbour, setMirrorDgaStripToPreviousNeighbour] = useState<boolean>(false);

  const dgaStripSelectedNumbers = useMemo(
    () => removeUserExcludedNumbers(normalizeDgaSelectedNumbers(userSelectedNumbers), selectionUnavailableNumbers),
    [selectionUnavailableNumbers, userSelectedNumbers],
  );
  const dgaSuppSuggestion = useMemo(
    () => buildDgaSuppSuggestion(dgaStripSelectedNumbers, realFilteredHistory, realHistory),
    [dgaStripSelectedNumbers, realFilteredHistory, realHistory],
  );
  const buildDgaStripSimulationDraw = useCallback((simulationNumbers: number[]): Draw => {
    const suggestion = buildDgaSuppSuggestion(simulationNumbers, realFilteredHistory, realHistory);
    return {
      main: suggestion?.main ?? simulationNumbers.slice(0, 6),
      supp: suggestion?.supp ?? simulationNumbers.slice(6, 8),
      date: "DGAStrip",
      isSimulated: true,
    };
  }, [realFilteredHistory, realHistory]);
  const dgaStripSelectedKey = useMemo(
    () => dgaStripSelectedNumbers.slice(0, 8).join(","),
    [dgaStripSelectedNumbers],
  );
  const activeSimulatedDgaSelectionKey = useMemo(() => {
    if (!simulatedDraw) return "";
    return normalizeDgaSelectedNumbers([
      ...(simulatedDraw.main ?? []),
      ...(simulatedDraw.supp ?? []),
    ]).slice(0, 8).join(",");
  }, [simulatedDraw]);
  const activeSimulatedDgaRoleKey = useMemo(() => {
    if (!simulatedDraw) return "";
    return `${(simulatedDraw.main ?? []).join(",")}|${(simulatedDraw.supp ?? []).join(",")}`;
  }, [simulatedDraw]);
  const desiredDgaStripSimulationRoleKey = useMemo(() => {
    const simulationNumbers = dgaStripSelectedNumbers.slice(0, 8);
    if (simulationNumbers.length === 0) return "";
    const draw = buildDgaStripSimulationDraw(simulationNumbers);
    return `${draw.main.join(",")}|${draw.supp.join(",")}`;
  }, [buildDgaStripSimulationDraw, dgaStripSelectedNumbers]);
  const dgaStripSimulationRefreshKey = useMemo(
    () => `${dgaStripSelectedKey}::${desiredDgaStripSimulationRoleKey}`,
    [desiredDgaStripSimulationRoleKey, dgaStripSelectedKey],
  );
  const lastDgaStripSimulationRefreshKeyRef = useRef(dgaStripSimulationRefreshKey);

  const dgaStripPreviousNeighbourMatches = useMemo(() => {
    const targetSet = new Set(previousNeighbourConstraintTargetNumbers);
    return normalizePreviousNeighbourConstraintNumbers(
      dgaStripSelectedNumbers.filter((number) => targetSet.has(number))
    );
  }, [dgaStripSelectedNumbers, previousNeighbourConstraintTargetNumbers]);

  const dgaStripInvalidPreviousNeighbourTargets = useMemo(() => {
    const targetSet = new Set(previousNeighbourConstraintTargetNumbers);
    return normalizePreviousNeighbourConstraintNumbers(
      dgaStripSelectedNumbers.filter((number) => !targetSet.has(number))
    );
  }, [dgaStripSelectedNumbers, previousNeighbourConstraintTargetNumbers]);

  const applyDgaStripMirrorToPreviousNeighbour = useCallback((numbers: readonly number[]) => {
    const targetSet = new Set(previousNeighbourConstraintTargetNumbers);
    setPreviousNeighbourConstraintNumbers(
      normalizePreviousNeighbourConstraintNumbers(numbers.filter((number) => targetSet.has(number)))
    );
  }, [previousNeighbourConstraintTargetNumbers]);

  useEffect(() => {
    if (!mirrorDgaStripToPreviousNeighbour) return;
    applyDgaStripMirrorToPreviousNeighbour(dgaStripSelectedNumbers);
  }, [applyDgaStripMirrorToPreviousNeighbour, dgaStripSelectedNumbers, mirrorDgaStripToPreviousNeighbour]);

  // Ref for scrolling to DGA grid after simulate, and back-navigation
  const dgaGridRef = useRef<HTMLDivElement>(null);
  const [simScrollOriginY, setSimScrollOriginY] = useState<number | null>(null);
  const scrollToDGA = useCallback(() => {
    setDgaSectionOpen(true);
    setDgaGridExpanded(true);
    setSimScrollOriginY(window.scrollY);
    requestAnimationFrame(() => {
      dgaGridRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, []);
  const scrollBackToOrigin = useCallback(() => {
    if (simScrollOriginY === null) return;
    // The page can be shorter than it was when the position was recorded, so clamp instead of
    // aiming past the end. The return control keeps its place whether or not it is armed, so
    // clearing the position here no longer removes anything above the grid mid-scroll.
    const maxTop = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    window.scrollTo({ top: Math.min(simScrollOriginY, maxTop), behavior: "smooth" });
    setSimScrollOriginY(null);
  }, [simScrollOriginY]);
  const navigateToActiveSetupProvenanceTarget = useCallback((target: ActiveSetupProvenanceTarget) => {
    const targetId = ACTIVE_SETUP_PROVENANCE_TARGET_IDS[target];

    if (target === "filtersDistance") setHardFiltersExpanded(true);
    if (target === "recencyLatestDraw") setRecencyLatestDrawExpanded(true);
    if (target === "geometryPattern") setEngineRankingExpanded(true);
    if (target === "endingBuckets" || target === "monthlyCarryOver") setShapeBucketQuotasExpanded(true);

    if (typeof window === "undefined") return;

    const openDetailsPanel = (id: string): void => {
      const panel = document.getElementById(id);
      if (!(panel instanceof HTMLDetailsElement) || panel.open) return;
      const summary = panel.querySelector("summary");
      if (summary instanceof HTMLElement) {
        summary.click();
      } else {
        panel.open = true;
      }
    };

    if (target === "historySource") {
      openDetailsPanel(targetId);
    }

    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        const element = document.getElementById(targetId)
          ?? ((target === "endingBuckets" || target === "monthlyCarryOver")
            ? document.getElementById(ACTIVE_SETUP_SHAPE_BUCKET_CARD_ID)
            : null);
        if (!(element instanceof HTMLElement)) return;

        const details = element.closest("details");
        if (details instanceof HTMLDetailsElement && !details.open) {
          const summary = details.querySelector("summary");
          if (summary instanceof HTMLElement) summary.click();
          else details.open = true;
        }

        element.scrollIntoView({ behavior: "smooth", block: "start" });
        element.focus({ preventScroll: true });
        element.classList.add("windfall-provenance-target-pulse");
        window.setTimeout(() => {
          element.classList.remove("windfall-provenance-target-pulse");
        }, 1200);
      });
    });
  }, []);

  const navigateToGenerationSetupSummaryTarget = useCallback((target: GenerationSetupSummaryTarget) => {
    if (target === "forcedExcluded") setActiveSetupSummaryExpanded(true);
    if (target === "ratios" || target === "droughtGovernor" || target === "latestNeighbour" || target === "overlap") {
      setRecencyLatestDrawExpanded(true);
    }
    if (target === "numbersDiagnostic" || target === "d1Sgi" || target === "ogaForecast") setEngineRankingExpanded(true);
    if (target === "monthlyTransition" || target === "carryOver" || target === "bucketPlan" || target === "endingDigits") {
      setShapeBucketQuotasExpanded(true);
    }
    if (target === "readinessFilters") setHardFiltersExpanded(true);
    if (typeof window === "undefined") return;

    const targetId = GENERATION_SETUP_SUMMARY_TARGET_IDS[target];
    if (target === "terminalShapes" || target === "terminalRuns" || target === "selectedTerminal" || target === "monthlyOrigin") {
      const panel = document.getElementById(target === "monthlyOrigin" ? "panel-monthly-bucket-transition-lab" : target === "selectedTerminal" ? "panel-generated-candidates" : GENERATION_SETUP_SUMMARY_TARGET_IDS.compositionQuotas);
      if (panel instanceof HTMLDetailsElement && !panel.open) {
        const summary = panel.querySelector("summary");
        if (summary instanceof HTMLElement) summary.click();
      }
    }
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        const element = document.getElementById(targetId);
        if (!(element instanceof HTMLElement)) return;

        const details = element.closest("details");
        if (details instanceof HTMLDetailsElement && !details.open) {
          const summary = details.querySelector("summary");
          if (summary instanceof HTMLElement) summary.click();
          else details.open = true;
        }

        window.requestAnimationFrame(() => {
          element.scrollIntoView({ behavior: "smooth", block: "center" });
          element.focus({ preventScroll: true });
          element.classList.add("windfall-provenance-target-pulse");
          window.setTimeout(() => element.classList.remove("windfall-provenance-target-pulse"), 1200);
        });
      });
    });
  }, []);

  const navigateToMonthlyTransitionEvidence = useCallback(() => {
    navigateToGenerationSetupSummaryTarget("monthlyTransition");
  }, [navigateToGenerationSetupSummaryTarget]);

  const handleDgaStripChange = useCallback((nums: number[]) => {
    const sorted = removeUserExcludedNumbers(normalizeDgaSelectedNumbers(nums), selectionUnavailableNumbers);
    const simulationNumbers = sorted.slice(0, 8);
    setUserSelectedNumbers(sorted);
    if (mirrorDgaStripToPreviousNeighbour) {
      applyDgaStripMirrorToPreviousNeighbour(sorted);
    }

    if (simulationNumbers.length === 0) {
      setSimulatedDraw(null);
      setSimSource("none");
      setSimCandidateIdx(null);
      return;
    }

    setSimulatedDraw(buildDgaStripSimulationDraw(simulationNumbers));
    setSimSource("dga-strip");
    setSimCandidateIdx(null);
  }, [applyDgaStripMirrorToPreviousNeighbour, buildDgaStripSimulationDraw, mirrorDgaStripToPreviousNeighbour, selectionUnavailableNumbers]);

  // The panels' forced picks and the strip's own selection are deliberately separate lists: one
  // tells the generator what to build around, the other is the line being assembled by hand.
  // This is the single deliberate crossing, so it is an explicit action rather than a sync, and
  // it reports what it cannot take instead of trimming to the limit.
  const dgaStripPullPlan = useMemo(
    () => planDgaStripPull({
      selectedNumbers: userSelectedNumbers,
      forcedNumbers: generationForcedNumbers,
      excludedNumbers: selectionUnavailableNumbers,
    }),
    [generationForcedNumbers, selectionUnavailableNumbers, userSelectedNumbers],
  );
  const handlePullForcedIntoDgaStrip = useCallback(() => {
    if (!dgaStripPullPlan.pullableNumbers.length) return;
    handleDgaStripChange(dgaStripPullPlan.nextSelection);
    setTraceMaybe((current) => [...current,
      `[TRACE] Added forced picks to the DGA strip selection: ${describeDgaStripPull(dgaStripPullPlan)} The panels keep their own forced selections and nothing was cleared, so these numbers are now both forced for generation and selected on the strip.`]);
  }, [dgaStripPullPlan, handleDgaStripChange]);
  const dgaStripPullControl = useMemo(
    () => (dgaStripPullPlan.pullableNumbers.length ? {
      label: `Add ${dgaStripPullPlan.pullableNumbers.length} to strip`,
      title: describeDgaStripPull(dgaStripPullPlan),
      onPull: handlePullForcedIntoDgaStrip,
    } : undefined),
    [dgaStripPullPlan, handlePullForcedIntoDgaStrip],
  );

  useEffect(() => {
    if (lastDgaStripSimulationRefreshKeyRef.current === dgaStripSimulationRefreshKey) return;
    lastDgaStripSimulationRefreshKeyRef.current = dgaStripSimulationRefreshKey;

    const simulationNumbers = dgaStripSelectedNumbers.slice(0, 8);
    if (simulationNumbers.length === 0) {
      setSimulatedDraw(null);
      setSimSource("none");
      setSimCandidateIdx(null);
      return;
    }

    if (
      activeSimulatedDgaSelectionKey === dgaStripSelectedKey &&
      (simSource !== "dga-strip" || activeSimulatedDgaRoleKey === desiredDgaStripSimulationRoleKey)
    ) return;

    setSimulatedDraw(buildDgaStripSimulationDraw(simulationNumbers));
    setSimSource("dga-strip");
    setSimCandidateIdx(null);
  }, [
    activeSimulatedDgaRoleKey,
    activeSimulatedDgaSelectionKey,
    buildDgaStripSimulationDraw,
    desiredDgaStripSimulationRoleKey,
    dgaStripSelectedKey,
    dgaStripSimulationRefreshKey,
    dgaStripSelectedNumbers,
    simSource,
  ]);

  // Manual simulation is a prize-worthiness scratchpad for the generated-candidate table.
  const [manualSimSelected, setManualSimSelected] = useState<number[]>([]);
  const [isSavingManualPrizeCheckAsDraw, setIsSavingManualPrizeCheckAsDraw] = useState(false);
  const [pickSixSource, setPickSixSource] = useState<PickSixSource>("manual");
  const [pickSixManual, setPickSixManual] = useState<number[]>([1, 2, 3, 4, 5, 6, 7, 8]);

  const manualPrizeCheckNextDraw = useMemo(
    () => findNextHistoryDrawDate(realHistory, planningDrawContext.today),
    [planningDrawContext.todayIso, realHistory],
  );

  const manualPrizeCheckSaveDisabledReason = useMemo(() => {
    if (!manualPrizeCheckNextDraw.targetDate) {
      return "Load real draw history before saving an official draw result.";
    }
    if (manualPrizeCheckNextDraw.isFuture) {
      return `The next history draw date is ${manualPrizeCheckNextDraw.targetDate}, which is still in the future. Save after the draw has happened, or use Draw History Manager for a deliberate manual correction.`;
    }
    return null;
  }, [manualPrizeCheckNextDraw]);

  const handleSaveManualPrizeCheckAsNextDraw = useCallback(async (numbers: number[]) => {
    if (isSavingManualPrizeCheckAsDraw) return;

    const normalized = normalizeManualPrizeCheckNumbers(numbers, [], NUM_MAINS + NUM_SUPPS);
    if (normalized.length !== NUM_MAINS + NUM_SUPPS) {
      showToast("Manual Prize Check needs 8 unique numbers before it can be saved as an official draw result.");
      setTraceMaybe((traceLines) => [
        ...traceLines,
        `[TRACE] Save Official Draw Result blocked: Manual Prize Check had ${normalized.length}/8 usable numbers.`,
      ]);
      return;
    }

    const targetInfo = findNextHistoryDrawDate(realHistory, planningDrawContext.today);
    if (!targetInfo.targetDate) {
      showToast("Load real draw history before saving an official draw result.");
      setTraceMaybe((traceLines) => [...traceLines, "[TRACE] Save Official Draw Result blocked: no next history draw date could be resolved."]);
      return;
    }
    if (targetInfo.isFuture) {
      showToast(`Next history draw date ${targetInfo.targetDate} is still in the future.`);
      setTraceMaybe((traceLines) => [
        ...traceLines,
        `[TRACE] Save Official Draw Result blocked: target ${targetInfo.targetDate} is still in the future.`,
      ]);
      return;
    }

    const mainNumbers = normalized.slice(0, NUM_MAINS);
    const suppNumbers = normalized.slice(NUM_MAINS, NUM_MAINS + NUM_SUPPS);
    const outputDateFormat = dateFormatForDrawHistory(realHistory);
    const validated = validateDrawEntry({
      date: targetInfo.targetDate,
      mains: mainNumbers.map(String),
      supps: suppNumbers.map(String),
    }, {
      mainCount: NUM_MAINS,
      suppCount: NUM_SUPPS,
      minNumber: MAIN_MIN,
      maxNumber: MAIN_MAX,
      outputDateFormat,
    });

    if (!validated.ok) {
      showToast(validated.message);
      setTraceMaybe((traceLines) => [...traceLines, `[TRACE] Save Official Draw Result blocked: ${validated.message}`]);
      return;
    }

    const localRows = rowsFromDraws(realHistory).filter((row) => !row.isSimulated);
    const exactKey = buildHistoryExactKey(validated.row);
    if (localRows.some((row) => buildHistoryExactKey(row) === exactKey)) {
      const message = `That exact draw already exists in history (${validated.row.date}). Nothing was saved.`;
      showToast(message);
      setTraceMaybe((traceLines) => [...traceLines, `[TRACE] Save Official Draw Result blocked: ${message}`]);
      return;
    }

    const normalizedDate = normalizeHistoryDate(validated.row.date);
    if (localRows.some((row) => normalizeHistoryDate(row.date) === normalizedDate)) {
      const message = `A different draw is already stored for ${validated.row.date}. Resolve the date conflict in Draw History Manager before saving another version.`;
      showToast(message);
      setTraceMaybe((traceLines) => [...traceLines, `[TRACE] Save Official Draw Result blocked: ${message}`]);
      return;
    }

    const nextRows = sortHistoryRows([validated.row, ...localRows], "desc");
    let persistenceLabel = "CSV download created";

    setIsSavingManualPrizeCheckAsDraw(true);
    try {
      const supportsFileSystemAccess = typeof window !== "undefined" && "showOpenFilePicker" in window;
      let csv = toCsv(nextRows);
      if (supportsFileSystemAccess) {
        try {
          const handle = csvHistoryTarget.target?.handle ?? await pickCsvFile();
          const readable = await readCsvHistoryTarget(handle, true);
          if (!readable) { showToast("CSV read permission was not granted. History was not changed."); return; }
          const existingCsv = readable.csvText ?? "";
          const header = existingCsv ? parseCsv(existingCsv).header : undefined;
          csv = toCsv(nextRows, header);
          await writeCsvToHandle(handle, csv);
          await csvHistoryTarget.remember({ ...readable, csvText: csv });
          persistenceLabel = `saved to ${readable.fileName}`;
        } catch (caught) {
          if (isFilePickerCancelError(caught)) {
            const message = "Save Official Draw Result cancelled. History was not changed and no CSV fallback was created.";
            showToast(message);
            setTraceMaybe((traceLines) => [
              ...traceLines,
              `[TRACE] Save Official Draw Result cancelled by user before file selection; history unchanged.`,
            ]);
            return;
          }
          downloadCsvFallback("windfall_history_lottolyzer.csv", csv);
          persistenceLabel = "CSV download created after direct write was not completed";
        }
      } else if (typeof document !== "undefined") {
        downloadCsvFallback("windfall_history_lottolyzer.csv", csv);
      }

      commitHistory(drawsFromRows(nextRows));
      broadcastDrawHistoryUpdated({ rows: nextRows, added: validated.row });
      showToast(`Saved draw ${validated.row.date}.`);
      setTraceMaybe((traceLines) => [
        ...traceLines,
        `[TRACE] Save Official Draw Result: saved ${validated.row.date} from Manual Prize Check (${persistenceLabel}). Main ${mainNumbers.join(", ")} · Supp ${suppNumbers.join(", ")}.`,
      ]);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught);
      showToast(`Save Official Draw Result failed: ${message}`);
      setTraceMaybe((traceLines) => [...traceLines, `[TRACE] Save Official Draw Result failed: ${message}`]);
    } finally {
      setIsSavingManualPrizeCheckAsDraw(false);
    }
  }, [
    commitHistory,
    csvHistoryTarget.target,
    csvHistoryTarget.remember,
    isSavingManualPrizeCheckAsDraw,
    planningDrawContext.today,
    realHistory,
    setTraceMaybe,
  ]);

  const numberConflictLedger = useMemo(
    () => buildNumberConflictLedger([
      { kind: "hardInclude", label: "Number Trends selections", numbers: trendSelectedNumbers },
      { kind: "hardInclude", label: "Latest +/-1/+/-2 constraint", numbers: previousNeighbourConstraintNumbers },
      { kind: "hardInclude", label: "Hot/Cold include rows", numbers: hotColdForcedNumbers },
      { kind: "hardInclude", label: "Drought-break shortlist", numbers: droughtBreakSelectedNumbers },
      { kind: "hardInclude", label: "Paste-Weighted missing-number selections", numbers: pasteWeightedForcedNumbers },
      { kind: "hardInclude", label: "Signal Confluence forced", numbers: signalConfluenceForcedNumbers },
      { kind: "hardExclude", label: "User Exclusions", numbers: excludedNumbers },
      { kind: "hardExclude", label: "Hot/Cold exclude rows", numbers: hotColdExcludedNumbers },
      { kind: "hardExclude", label: "Auto-exclude unselected user numbers", numbers: autoExcludedFromSelection },
      { kind: "hardExclude", label: "Main bucket auto-exclusions", numbers: mainConstraintAutoExclusions.excludedNumbers },
      { kind: "hardExclude", label: "SDE1", numbers: sde1Exclusions },
      { kind: "hardExclude", label: "HC3", numbers: hc3Exclusions },
      { kind: "softInclude", label: "User selected boost", numbers: selectedBoostEnabled ? userSelectedNumbers : [] },
      {
        kind: "softInclude",
        label: `Month-end carry-over ${SELECTED_CARRY_OVER_BOOSTS[selectedCarryOverBoostMode].label} boost`,
        numbers: selectedCarryOverBoostNumbers,
      },
      { kind: "simulation", label: "DGA simulation strip", numbers: dgaStripSelectedNumbers },
    ]),
    [
      autoExcludedFromSelection,
      dgaStripSelectedNumbers,
      droughtBreakSelectedNumbers,
      excludedNumbers,
      hc3Exclusions,
      hotColdExcludedNumbers,
      hotColdForcedNumbers,
      mainConstraintAutoExclusions.excludedNumbers,
      pasteWeightedForcedNumbers,
      previousNeighbourConstraintNumbers,
      selectedBoostEnabled,
      selectedCarryOverBoostMode,
      selectedCarryOverBoostNumbers,
      sde1Exclusions,
      signalConfluenceForcedNumbers,
      trendSelectedNumbers,
      userSelectedNumbers,
    ],
  );

  const buildKeptGeneratedCandidateRow = useCallback((
    candidate: CandidateSet,
    sourceIndex: number,
    id: string,
  ): KeptGeneratedCandidateRow | null => {
    const main = candidate.main
      .filter((number) => Number.isInteger(number) && number >= 1 && number <= 45)
      .slice(0, 6);
    const supp = candidate.supp
      .filter((number) => Number.isInteger(number) && number >= 1 && number <= 45)
      .slice(0, 2);

    if (main.length !== 6) return null;

    return {
      id,
      sourceIndex,
      main,
      supp,
    };
  }, []);
  const navigateToHotColdSettings = useCallback(() => {
    const panel = document.getElementById("panel-hot-cold-ranking");
    if (!(panel instanceof HTMLDetailsElement)) return;
    if (!panel.open) (panel.querySelector("summary") as HTMLElement | null)?.click();
    window.requestAnimationFrame(() => {
      panel.scrollIntoView({ behavior: "smooth", block: "start" });
      (panel.querySelector("select") as HTMLSelectElement | null)?.focus({ preventScroll: true });
    });
  }, []);

  // What a Simulate press overwrote the shared selection with, and what was there before,
  // so that clearing the simulation can put it back without clobbering a later manual edit.
  const selectionBeforeSimulationRef = useRef<{ previous: number[]; applied: number[] } | null>(null);

  const syncUserSelectionForExternalSimulation = useCallback((numbers: number[]) => {
    if (autoExcludeUnselected) return;
    setUserSelectedNumbers((current) => {
      const chain = selectionBeforeSimulationRef.current;
      selectionBeforeSimulationRef.current = {
        // One simulation after another is one chain: the selection worth restoring is the
        // one held before the FIRST of them, not the candidate shown a moment ago.
        previous: chain ? chain.previous : [...current],
        applied: [...numbers],
      };
      return numbers;
    });
  }, [autoExcludeUnselected]);

  /**
   * Step through the generated candidates from the grid itself, so they can be compared one
   * after another without scrolling back to the generator. Wraps at the end. The per-row
   * Simulate buttons track along, since they and this share one loaded-simulation state.
   */
  const candidateStepState = {
    candidateCount: candidates.length,
    loadedIndex: simSource === "candidate" ? simCandidateIdx : null,
  };
  const simSourceIsGeneratedCandidate = simSource === "candidate" && simCandidateIdx !== null;
  const stepCandidateLabel = candidateStepLabel(candidateStepState);

  /** Second press of a pressed Simulate button: empty the DGA simulation and step back. */
  const clearDgaSimulation = useCallback(() => {
    setSimulatedDraw(null);
    setSimSource('none');
    setSimCandidateIdx(null);
    setSelectedCandidateIdx(-1);
    const remembered = selectionBeforeSimulationRef.current;
    if (remembered && !autoExcludeUnselected) {
      setUserSelectedNumbers((current) => selectionAfterClearingSimulation({
        current, appliedBySimulation: remembered.applied, previous: remembered.previous,
      }));
    }
    selectionBeforeSimulationRef.current = null;
  }, [autoExcludeUnselected]);

  const handleSimulateCandidate = (idx: number, options?: { readonly scroll?: boolean }) => {
    const cand = candidates[idx];
    if (!cand) return;
    if (pressRepeatsLoadedSimulation({ kind: "generated-candidate", index: idx }, loadedDgaSimulation)) {
      clearDgaSimulation();
      return;
    }
    const simulatedNumbers = [...cand.main, ...cand.supp].slice(0, 8);
    setSelectedCandidateIdx(idx);
    syncUserSelectionForExternalSimulation(simulatedNumbers);
    setSimulatedDraw({
      main: cand.main.slice(),
      supp: cand.supp.slice(),
      date: "Simulated",
      isSimulated: true,
      simulationOrigin: "generated-candidate",
    } as any);
    setSimSource('candidate');
    setSimCandidateIdx(idx);
    if (options?.scroll !== false) scrollToDGA();
  };

  /**
   * Advance to the next generated candidate, wrapping at the end. Never steps onto the
   * candidate already loaded, so it cannot trip the press-again-to-clear behaviour, and it
   * does not scroll: the user is already looking at the grid.
   */
  const stepToNextCandidate = useCallback(() => {
    const next = nextCandidateIndex({
      candidateCount: candidates.length,
      loadedIndex: simSource === "candidate" ? simCandidateIdx : null,
    });
    if (next === null) return;
    handleSimulateCandidate(next, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidates.length, simSource, simCandidateIdx]);

  const stepToPreviousCandidate = useCallback(() => {
    const previous = previousCandidateIndex({
      candidateCount: candidates.length,
      loadedIndex: simSource === "candidate" ? simCandidateIdx : null,
    });
    if (previous === null) return;
    handleSimulateCandidate(previous, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidates.length, simSource, simCandidateIdx]);

  const handleSimulateEvidencePortfolioCandidate = (candidate: PortfolioCandidate, source: EvidencePortfolioSimulationSource, simulationKey: string) => {
    if (pressRepeatsLoadedSimulation({ kind: "evidence-portfolio", simulationKey }, loadedDgaSimulation)) {
      clearDgaSimulation();
      return;
    }
    const numbers = [...candidate.main, ...candidate.supp];
    const unavailable = numbers.filter(number => selectionUnavailableNumbers.includes(number));
    if (unavailable.length === 0) syncUserSelectionForExternalSimulation(numbers);
    setSelectedCandidateIdx(-1);
    setSimulatedDraw({ main: candidate.main.slice(), supp: candidate.supp.slice(), date: source === "shadow-baseline" ? "EvidencePortfolioShadow" : source === "challenger" ? "EvidencePortfolioChallenger" : "EvidencePortfolio", isSimulated: true, evidencePortfolioSimulationKey: simulationKey, simulationOrigin: "evidence-portfolio" });
    setSimSource("candidate");
    setSimCandidateIdx(null);
    const label = source === "shadow-baseline"
      ? "Unplayed shadow baseline"
      : source === "challenger"
        ? `Unplayed experimental challenger ${candidate.role}`
        : `Evidence Portfolio ${candidate.role}`;
    showToast(`${label} simulated in DGA with its saved mains and supps.${unavailable.length ? ` Shared selections kept unchanged because ${unavailable.join(", ")} are actively excluded.` : autoExcludeUnselected ? " Exclude-unselected pool kept unchanged." : ""}`);
    setTraceMaybe(lines => [...lines, `[TRACE] ${label} DGA simulation: mains [${candidate.main.join(", ")}]; supps [${candidate.supp.join(", ")}]; simulated only, no history or frozen portfolio changes.`]);
    setDgaSectionOpen(true);
    scrollToDGA();
  };

  const handleSimulateJournalGame = (numbers: number[]) => {
    const main = normalizePredictionCaptureGame(numbers);
    if (!main) { showToast("Journal simulation needs exactly six distinct numbers from 1 to 45."); return; }
    const unavailable = main.filter(number => selectionUnavailableNumbers.includes(number));
    if (!unavailable.length) syncUserSelectionForExternalSimulation(main);
    setSelectedCandidateIdx(-1);
    setSimulatedDraw({ main, supp: [], date: "PredictionJournalGame", isSimulated: true });
    setSimSource("candidate");
    setSimCandidateIdx(null);
    setDgaSectionOpen(true);
    showToast(`Journal game simulated in DGA: six mains, no supplementary choices.${unavailable.length ? " Shared selections kept unchanged because some numbers are actively excluded." : autoExcludeUnselected ? " Exclude-unselected pool kept unchanged." : ""}`);
    setTraceMaybe(lines => [...lines, `[TRACE] Prediction Journal game DGA simulation: mains [${main.join(", ")}]; supps []; simulated only. History, saved entries and forced constraints unchanged.`]);
    scrollToDGA();
  };

  const handleSimulatePredictorGame = (game: PredictorGame) => {
    const numbers = [...game.main, ...game.supp];
    if (!numbers.some(number => selectionUnavailableNumbers.includes(number))) syncUserSelectionForExternalSimulation(numbers);
    setSelectedCandidateIdx(-1);
    setSimulatedDraw({ main: game.main.slice(), supp: game.supp.slice(), date: "WindfallPredictor", isSimulated: true });
    setSimSource("candidate"); setSimCandidateIdx(null);
    setTraceMaybe(lines => [...lines, `[TRACE] Windfall Predictor DGA simulation: ${game.recipe}; mains [${game.main.join(", ")}]; suggested supps [${game.supp.join(", ")}]. Simulation only; official history and frozen receipt unchanged.`]);
    scrollToDGA();
  };

  function recordPredictionCaptureOutput(action: PredictionCaptureAction, outputCandidates: CandidateSet[], generatedSetup?: AppPresetSnapshot): void {
    if (outputCandidates.length === 0) return;
    const originalRun = generatedSetup ? undefined : findCapturedOutputRun(journalCaptureSession, outputCandidates);
    const setup = generatedSetup ?? originalRun?.setupSnapshot;
    // Copying an old/external row must never relabel today's controls as its generation provenance.
    if (!setup) return;
    const latestRealDraw = realFilteredHistory[realFilteredHistory.length - 1] ?? realHistory[realHistory.length - 1];
    const options = {
      action,
      candidates: outputCandidates,
      setupSnapshot: setup,
      latestDrawDate: originalRun?.latestDrawDate ?? latestRealDraw?.date,
      latestDrawFingerprint: originalRun?.latestDrawFingerprint ?? (latestRealDraw ? drawFingerprint(latestRealDraw) : undefined),
      windowLabel: originalRun?.windowLabel ?? historyWindowName,
      windowDrawCount: originalRun?.windowDrawCount ?? realFilteredHistory.length,
    };
    const sessionActive = predictionCaptureSession?.status === "active";
    if (!sessionActive && action !== "generated") return;
    const result = appendPredictionCaptureRun(sessionActive ? predictionCaptureSession! : createPredictionCaptureSession(), options);
    if (!result.runId) return;
    if (action === "generated") {
      const latest: PredictionCaptureSession = { ...result.session, status: "ended",
        runs: result.session.runs.filter(run => run.id === result.runId), rows: result.session.rows.filter(row => row.runId === result.runId) };
      setLatestOutputCapture(latest);
      if (!saveLatestOutputCapture(latest)) showToast("Latest output receipt could not be backed up locally. Save the prediction or export a backup before closing Windfall.");
    }
    if (!sessionActive) return;
    setPredictionCaptureSession(result.session);
    setTraceMaybe((traceLines) => [
      ...traceLines,
      `[TRACE] Prediction Capture ${action}: recorded ${result.capturedRows} displayed candidate${result.capturedRows === 1 ? "" : "s"} under immutable run ${result.runId}; rejected invalid rows ${result.rejectedRows}.`,
    ]);
  }

  const handleStartPredictionCapture = () => {
    const now = new Date().toISOString();
    const next = predictionCaptureSession
      ? setPredictionCaptureSessionStatus(predictionCaptureSession, "active", now)
      : createPredictionCaptureSession(now);
    setPredictionCaptureSession(next);
    setPredictionCaptureStorageMessage("Capture is active. Only output created from this point forward will be recorded.");
    setTraceMaybe((traceLines) => [
      ...traceLines,
      `[TRACE] Prediction Capture started explicitly: ${next.rows.length} prior row occurrence${next.rows.length === 1 ? "" : "s"} retained; future displayed candidate output will receive immutable setup provenance.`,
    ]);
  };

  const handleEndPredictionCapture = () => {
    if (!predictionCaptureSession || predictionCaptureSession.status !== "active") return;
    const next = setPredictionCaptureSessionStatus(predictionCaptureSession, "ended");
    setPredictionCaptureSession(next);
    setPredictionCaptureStorageMessage("Capture is paused. Stored rows remain available for selection and backup.");
    setTraceMaybe((traceLines) => [
      ...traceLines,
      `[TRACE] Prediction Capture ended: ${next.rows.length} captured row occurrence${next.rows.length === 1 ? "" : "s"} retained locally.`,
    ]);
  };

  const handleClearPredictionCapture = () => {
    const cleared = predictionCaptureSession?.rows.length ?? 0;
    setPredictionCaptureSession(null);
    setLatestOutputCapture(null);
    saveLatestOutputCapture(null);
    setPredictionCaptureStorageMessage("Prediction Capture is empty.");
    setTraceMaybe((traceLines) => [
      ...traceLines,
      `[TRACE] Prediction Capture cleared: removed ${cleared} captured row occurrence${cleared === 1 ? "" : "s"}.`,
    ]);
  };

  const handleReplacePredictionCapture = (session: PredictionCaptureSession) => {
    const imported = session.status === "active"
      ? setPredictionCaptureSessionStatus(session, "ended")
      : session;
    setPredictionCaptureSession(imported);
    setPredictionCaptureStorageMessage("Imported capture is paused. Resume explicitly before recording new output.");
    setTraceMaybe((traceLines) => [
      ...traceLines,
      `[TRACE] Prediction Capture imported: ${imported.runs.length} run${imported.runs.length === 1 ? "" : "s"}; ${imported.rows.length} row occurrence${imported.rows.length === 1 ? "" : "s"}; capture paused on import.`,
    ]);
  };

  const handleSavePredictionCapture = (batch: PredictionCaptureBatch) => {
    const firstGameNumbers = batch.games.length === 1 ? batch.games[0].numbers : undefined;
    predictionJournalDraftIdRef.current += 1;
    setPredictionJournalDraftRequest({
      id: predictionJournalDraftIdRef.current,
      setupSnapshot: buildSnapshot({ includePanelFavorites: true, includeDerivedPredictionEvidence: true }),
      inputOverrides: {
        ...(firstGameNumbers ? { numbers: firstGameNumbers } : {}),
        notes: `Prediction Capture batch: ${batch.sourceSummary.distinctGames} distinct played game${batch.sourceSummary.distinctGames === 1 ? "" : "s"}, ${batch.sourceSummary.purchasedLines} purchased line${batch.sourceSummary.purchasedLines === 1 ? "" : "s"}, ${batch.sourceSummary.capturedGames} exact captured-source match${batch.sourceSummary.capturedGames === 1 ? "" : "es"}, ${batch.sourceSummary.externalGames} external/source-unknown.`,
      },
      captureBatch: batch,
      sourceLabel: "Prediction Capture draft",
    });
    setPredictionJournalOpen(true);
    if (typeof window !== "undefined") {
      window.requestAnimationFrame(() => {
        document.getElementById("panel-prediction-journal")?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  };

  const handleStartGenerationSession = useCallback(() => {
    setGenerationSessionActive(true);
    setTraceMaybe((traceLines) => [
      ...traceLines,
      `[TRACE] Generation session started: ${generationSessionRows.length} stored mains-unique candidate${generationSessionRows.length === 1 ? "" : "s"} protected against duplicate mains while active.`,
    ]);
  }, [generationSessionRows.length, setTraceMaybe]);

  const handleEndGenerationSession = useCallback(() => {
    setGenerationSessionActive(false);
    setTraceMaybe((traceLines) => [
      ...traceLines,
      `[TRACE] Generation session ended: ${generationSessionRows.length} stored candidate${generationSessionRows.length === 1 ? "" : "s"} remain available for export or clearing.`,
    ]);
  }, [generationSessionRows.length, setTraceMaybe]);

  const handleClearGenerationSession = useCallback(() => {
    const clearedCount = generationSessionRows.length;
    setGenerationSessionRows([]);
    setTraceMaybe((traceLines) => [
      ...traceLines,
      `[TRACE] Generation session cleared: removed ${clearedCount} stored candidate${clearedCount === 1 ? "" : "s"}.`,
    ]);
  }, [generationSessionRows.length, setTraceMaybe]);

  const handleExportGenerationSession = useCallback(() => {
    if (generationSessionRows.length === 0) {
      setTraceMaybe((traceLines) => [
        ...traceLines,
        "[TRACE] Generation session export skipped: no stored candidates to export.",
      ]);
      return;
    }

    const exportedRows = generationSessionRows.map((row, index) => ({
      ...row,
      id: `generation-session-export-${Date.now()}-${index + 1}`,
    }));
    recordPredictionCaptureOutput("exported", exportedRows.map((row) => ({ main: row.main, supp: row.supp })));
    setKeptGeneratedCandidateRows((current) => [...current, ...exportedRows]);
    setGenerationSessionRows([]);
    setTraceMaybe((traceLines) => [
      ...traceLines,
      `[TRACE] Generation session exported: ${exportedRows.length} candidate${exportedRows.length === 1 ? "" : "s"} appended to Portfolio Compression as mains+supps and Paste-Weighted as mains-only rows; session storage cleared${generationSessionActive ? " and capture remains active" : ""}.`,
    ]);
  }, [generationSessionActive, generationSessionRows, recordPredictionCaptureOutput, setTraceMaybe]);

  const handleKeepGeneratedCandidate = useCallback((idx: number) => {
    const candidate = candidates[idx];
    if (!candidate) return;

    keptGeneratedCandidateSequenceRef.current += 1;
    const keptRow = buildKeptGeneratedCandidateRow(
      candidate,
      idx,
      `generated-${Date.now()}-${keptGeneratedCandidateSequenceRef.current}`,
    );

    if (!keptRow) {
      setTraceMaybe((traceLines) => [
        ...traceLines,
        `[TRACE] Keep candidate #${idx + 1} skipped: candidate does not contain six valid main numbers.`,
      ]);
      return;
    }

    setKeptGeneratedCandidateRows((current) => [...current, keptRow]);
    recordPredictionCaptureOutput("kept", [candidate]);
    setTraceMaybe((traceLines) => [
      ...traceLines,
      `[TRACE] Kept generated candidate #${idx + 1}: mains [${keptRow.main.join(", ")}]${keptRow.supp.length ? ` supps [${keptRow.supp.join(", ")}]` : ""} appended to Portfolio Compression and Paste-Weighted rows.`,
    ]);
  }, [buildKeptGeneratedCandidateRow, candidates, recordPredictionCaptureOutput, setTraceMaybe]);

  const handleSimulatePickSixManual = (nums: number[]) => {
    if (nums.length !== 8 || nums.some((n) => !Number.isFinite(n))) return;
    const simulatedNumbers = nums.slice(0, 8);
    const main = simulatedNumbers.slice(0, 6).sort((a, b) => a - b);
    const supp = simulatedNumbers.slice(6, 8).sort((a, b) => a - b);
    syncUserSelectionForExternalSimulation(simulatedNumbers);
    setSimulatedDraw({ main, supp, date: "PickSixManual", isSimulated: true } as any);
    setSimSource('user');
    setSimCandidateIdx(null);
    scrollToDGA();
  };

  const activeSimulatedDraw = simulatedDraw;
  const activeSimulatedMainKey = useMemo(() => {
    const mainNumbers = Array.isArray(simulatedDraw?.main)
      ? simulatedDraw.main.filter((value) => Number.isFinite(value))
      : [];
    if (mainNumbers.length === 0) return null;
    return [...mainNumbers].sort((left, right) => left - right).join(",");
  }, [simulatedDraw]);

  // Exactly what the per-row Simulate buttons colour themselves on, so a press clears
  // precisely when its button looks pressed.
  const loadedDgaSimulation = useMemo<LoadedDgaSimulation>(() => ({
    source: simSource,
    candidateIndex: simCandidateIdx,
    mainKey: activeSimulatedMainKey,
    origin: simulatedDraw?.simulationOrigin ?? null,
    evidencePortfolioKey: simulatedDraw?.evidencePortfolioSimulationKey ?? null,
  }), [simSource, simCandidateIdx, activeSimulatedMainKey, simulatedDraw]);

  /** A panel's rows may only read as pressed when that panel is what loaded the simulation. */
  const simulatedKeyForOrigin = useCallback((origin: DgaSimulationOrigin): string | null => (
    simulatedDraw?.simulationOrigin === origin ? activeSimulatedMainKey : null
  ), [simulatedDraw, activeSimulatedMainKey]);
  const dgaSimNumbers = useMemo(() => {
    if (!simulatedDraw) return [];
    const nums = [...(simulatedDraw.main || []), ...(simulatedDraw.supp || [])].filter((n) => Number.isFinite(n));
    return nums.length === 8 ? nums : [];
  }, [simulatedDraw]);
  
  const historyWindowName = useMemo(() => {
    if (drawWindowMode === "range") return `Range ${rangeFrom}-${rangeTo}`;
    switch (windowMode) {
      case "W": return "Weekly";
      case "F": return "Fortnight";
      case "M": return "Month";
      case "Q": return "Quarter";
      case "Y": return "Year";
      case "H": return "Full History";
      case "Custom": return `Custom (${filteredHistory.length})`;
      default: return "";
    }
  }, [windowMode, filteredHistory.length, drawWindowMode, rangeFrom, rangeTo]);

  const handleSimulateAcceptanceNeeds = useCallback((numbers: number[]) => {
    const simulatedNumbers = numbers
      .filter((value) => Number.isFinite(value))
      .slice(0, 8);

    if (simulatedNumbers.length < 6) return;

    const main = simulatedNumbers.slice(0, 6).sort((a, b) => a - b);
    const supp = simulatedNumbers.slice(6, 8).sort((a, b) => a - b);

    syncUserSelectionForExternalSimulation(simulatedNumbers);
    setSelectedCandidateIdx(-1);
    setSimulatedDraw({ main, supp, date: "AcceptanceNeeds", isSimulated: true } as any);
    setSimSource('user');
    setSimCandidateIdx(null);
    scrollToDGA();
  }, [scrollToDGA, syncUserSelectionForExternalSimulation]);

  const handleSimulatePasteWeightedCandidate = useCallback((numbers: number[]) => {
    const main = numbers
      .filter((value) => Number.isFinite(value))
      .slice(0, 6)
      .sort((left, right) => left - right);

    if (main.length < 6) return;
    if (pressRepeatsLoadedSimulation({ kind: "main-key", origin: "paste-weighted", main }, loadedDgaSimulation)) {
      clearDgaSimulation();
      return;
    }

    setSelectedCandidateIdx(-1);
    syncUserSelectionForExternalSimulation(main);
    setSimulatedDraw({ main, supp: [], date: "PasteWeighted", isSimulated: true, simulationOrigin: "paste-weighted" } as any);
    setSimSource('candidate');
    setSimCandidateIdx(null);
    scrollToDGA();
  }, [scrollToDGA, syncUserSelectionForExternalSimulation, loadedDgaSimulation, clearDgaSimulation]);

  const handleSimulatePortfolioCore = useCallback((numbers: number[], origin: DgaSimulationOrigin = "portfolio-core") => {
    const main = numbers
      .filter((value) => Number.isFinite(value))
      .slice(0, 6)
      .sort((left, right) => left - right);

    if (main.length !== 6) return;
    if (pressRepeatsLoadedSimulation({ kind: "main-key", origin, main }, loadedDgaSimulation)) {
      clearDgaSimulation();
      return;
    }

    setSelectedCandidateIdx(-1);
    setSimulatedDraw({ main, supp: [], date: "PortfolioCore", isSimulated: true, simulationOrigin: origin } as any);
    setSimSource('candidate');
    setSimCandidateIdx(null);
    scrollToDGA();
  }, [scrollToDGA, loadedDgaSimulation, clearDgaSimulation]);

  /**
   * One loaded Portfolio Compression source row. Those rows are stored in ascending order, so
   * they carry no main/supp roles: the six lowest numbers are simulated as mains.
   */
  const handleSimulatePortfolioSourceRow = useCallback((main: number[], supp: number[]) => {
    const mains = main.filter((value) => Number.isFinite(value)).slice(0, 6);
    if (mains.length !== 6) return;
    if (pressRepeatsLoadedSimulation(
      { kind: "main-key", origin: "portfolio-source-row", main: mains }, loadedDgaSimulation,
    )) {
      clearDgaSimulation();
      return;
    }
    const supps = supp.filter((value) => Number.isFinite(value)).slice(0, 2);
    setSelectedCandidateIdx(-1);
    syncUserSelectionForExternalSimulation([...mains, ...supps]);
    setSimulatedDraw({
      main: mains.slice(), supp: supps.slice(), date: "PortfolioSourceRow", isSimulated: true,
      simulationOrigin: "portfolio-source-row",
    } as any);
    setSimSource('candidate');
    setSimCandidateIdx(null);
    scrollToDGA();
  }, [scrollToDGA, syncUserSelectionForExternalSimulation, loadedDgaSimulation, clearDgaSimulation]);
  

  // Trend series for panels
  const trendValueSeries = useMemo(() => {
    return buildTrendValueSeries(realFilteredHistory);
  }, [realFilteredHistory]);

  const activeTrendMap = useMemo(
    () => computeTrendMap(trendValueSeries, { lookback: trendLookback, threshold: trendThreshold }),
    [trendValueSeries, trendLookback, trendThreshold],
  );

  const historicalTrendRatioStats = useMemo(
    () => computeHistoricalTrendRatios({
      lookback: trendLookback,
      threshold: trendThreshold,
      valueSeries: trendValueSeries,
      historyDraws: realFilteredHistory.map((d) => ({ main: d.main, supp: d.supp })),
    }),
    [realFilteredHistory, trendLookback, trendThreshold, trendValueSeries],
  );

  const trendRatioEligibleDraws = useMemo(
    () => historicalTrendRatioStats.reduce((sum, row) => sum + row.count, 0),
    [historicalTrendRatioStats],
  );

  const trendRatioCoveragePercent = useMemo(() => {
    if (!allowedTrendRatios.length || trendRatioEligibleDraws <= 0) return 100;
    const allowed = new Set(allowedTrendRatios);
    const selectedDraws = historicalTrendRatioStats
      .filter((row) => allowed.has(row.tag))
      .reduce((sum, row) => sum + row.count, 0);
    return +(100 * selectedDraws / trendRatioEligibleDraws).toFixed(2);
  }, [allowedTrendRatios, historicalTrendRatioStats, trendRatioEligibleDraws]);

  useEffect(() => {
    setKnobs((prev) => ({
      ...prev,
      gpwf_window_size,
      gpwf_bias_factor,
      gpwf_floor,
      gpwf_scale_multiplier,
      lambda: lambda,
      octagonal_top: octagonalTop,
    }));
  }, [gpwf_window_size, gpwf_bias_factor, gpwf_floor, gpwf_scale_multiplier, lambda, octagonalTop]);

  // Build DGA grid with a synthetic column only when simulatedDraw is set.
  // The grid always covers the FULL history so the user-exclusion strip on the
  // right never leaves blank space. DGAVisualizer receives the exact active
  // column indices separately, including historical custom ranges.
  useEffect(() => {
    const allDraws = realHistory.length;
    if (allDraws === 0) {
      setDgaDiamonds([]); setDgaPredictions([]); setDgaGrid([]); setDgaDrawLabels([]);
      setHighlightMsg("No real draws available for visualization.");
      return;
    }
    let grid = buildDrawGrid(realHistory, 45, allDraws).map((row) => [...row, 0]);
    // drawLabels only covers the actual historical draws; the synthetic column
    // at grid index `allDraws` is exposed as the "Next" column inside DGAVisualizer.
    const drawLabels = Array.from({ length: allDraws }, (_, i) => (i + 1).toString());
    if (simulatedDraw) {
      for (const n of simulatedDraw.main) if (n >= 1 && n <= 45) grid[n - 1][grid[0].length - 1] = 1;
      for (const n of simulatedDraw.supp) if (n >= 1 && n <= 45) grid[n - 1][grid[0].length - 1] = 2;
    }
    const diamonds = findDiamondsAllRadii(grid, 1, 4);
    const predictions = getPredictedNumbers(diamonds, grid[0].length - 1);
    setDgaGrid(grid); setDgaDiamonds(diamonds); setDgaPredictions(predictions); setDgaDrawLabels(drawLabels);
    setHighlightMsg("");
  }, [realHistory, simulatedDraw]);

  useEffect(() => {
    const nextRatioOptions = computeOddEvenRatios(realFilteredHistory);
    setRatioOptions(nextRatioOptions);
    setSelectedRatios((ratios) => ratios.filter((r) => nextRatioOptions.some((opt) => opt.ratio === r)));
  }, [realFilteredHistory]);

  const numberTrends = useMemo(() => computeNumberTrends(realFilteredHistory), [realFilteredHistory]);
  const shortTrends = useMemo(() => numberTrends.map((t) => ({ number: t.number, fortnight: t.fortnight, month: t.month, recentDrawCount: Math.min(6, realFilteredHistory.length), comparisonDrawCount: Math.min(NUMBER_TREND_MONTH_DRAW_WINDOW, realFilteredHistory.length) })), [numberTrends, realFilteredHistory.length]);
  const trendWeights = useMemo(() => buildTrendWeights(shortTrends, { method: "exp", beta: 3.0 }), [shortTrends]);

  const conditionalProb = useMemo(
    () => buildConditionalProb(realFilteredHistory, temperatureSignal, 0.5, 0.3),
    [realFilteredHistory, temperatureSignal]
  );
  const ratioOptionValues = useMemo(() => ratioOptions.map((option) => option.ratio), [ratioOptions]);
  /** The same window measured over the six drawn mains: the unit a standard entry has. */
  const mainsOnlyRatioOptions = useMemo(
    () => computeOddEvenRatioOptions(realFilteredHistory, "mains"),
    [realFilteredHistory],
  );
  const allVisibleRatiosSelected = ratioOptionValues.length > 0
    && ratioOptionValues.every((ratio) => selectedRatios.includes(ratio));
  const activeOddEvenRatioShares = useMemo(
    () => buildOddEvenRatioActiveShares(selectedRatios, ratioOptions),
    [ratioOptions, selectedRatios],
  );
  const oddEvenQuotaRequested = rwr45Enabled ? RWR45_CANDIDATE_COUNT : numCandidates;
  const selectedTerminalTemplate = useMemo(() => buildSelectedTerminalRule(
    userSelectedNumbers, useSelectedTerminalShape, useSelectedTerminalRuns, selectionUnavailableNumbers,
  ), [userSelectedNumbers, useSelectedTerminalShape, useSelectedTerminalRuns, selectionUnavailableNumbers]);
  const selectedTerminalStatus = selectedTerminalTemplate.error ?? (selectedTerminalTemplate.rule
    ? `Active across all 8 candidate numbers · ${useSelectedTerminalShape ? "shape" : ""}${useSelectedTerminalShape && useSelectedTerminalRuns ? " + " : ""}${useSelectedTerminalRuns ? "exact runs" : ""}`
    : useSelectedTerminalShape || useSelectedTerminalRuns ? "Inactive: no numbers selected; current generation behavior unchanged." : "Off · current generation behavior unchanged.");
  const activeOddEvenRatioQuotas = useMemo(
    () => buildOddEvenRatioQuotas(oddEvenQuotaRequested, selectedRatios, ratioOptions),
    [oddEvenQuotaRequested, ratioOptions, selectedRatios],
  );
  const independentTerminalShapeOptions = useMemo(() => buildTerminalShapeOptions(realFilteredHistory), [realFilteredHistory]);
  const independentShapeSelection = useMemo(() => resolveTerminalShapeSelection(terminalShapeSelectionMode,
    independentSelectedTerminalShapes, independentTerminalShapeOptions, independentTerminalShapeAllocationBasis),
  [terminalShapeSelectionMode, independentSelectedTerminalShapes, independentTerminalShapeOptions, independentTerminalShapeAllocationBasis]);
  const handleTerminalShapeEnabled = (enabled: boolean) => {
    setTerminalShapeQuotaEnabled(enabled);
  };
  const handleTerminalShapeSelection = (shapes: string[]) => {
    setTerminalShapeAllocationBasis(resolveTerminalShapeSelection("custom", shapes, independentTerminalShapeOptions, independentShapeSelection.allocationBasis).allocationBasis);
    setSelectedTerminalShapes(shapes);
    setTerminalShapeSelectionMode("custom");
  };
  const terminalRunHistoryEvidence = useMemo(() => terminalRunEvidence(realFilteredHistory, realHistory), [realFilteredHistory, realHistory]);
  const selectedTerminalRuns = useMemo(() => terminalRunUseAllObserved
    ? observedTerminalRunKeys(terminalRunHistoryEvidence.options) : manualSelectedTerminalRuns,
  [terminalRunUseAllObserved, terminalRunHistoryEvidence, manualSelectedTerminalRuns]);
  const terminalSimpleSetup = useTerminalSimpleSetup({
    manualRunMode: manualTerminalRunMode, manualSelectedRuns: manualSelectedTerminalRuns,
    useAllObservedRuns: terminalRunUseAllObserved, manualAllocationBasis: manualTerminalRunAllocationBasis,
    shapeLinkEnabled: terminalRunShapeLinkEnabled, independentShapesEnabled: independentTerminalShapeQuotaEnabled,
    runRulesEnabled: terminalRunRuleEnabled, selectedShapes: independentSelectedTerminalShapes,
    shapeSelectionMode: terminalShapeSelectionMode, shapeAllocationBasis: independentTerminalShapeAllocationBasis,
  }, settings => {
    setTerminalRunMode(settings.manualRunMode); setSelectedTerminalRuns(settings.manualSelectedRuns);
    setTerminalRunUseAllObserved(settings.useAllObservedRuns); setTerminalRunAllocationBasis(settings.manualAllocationBasis);
    setTerminalRunShapeLinkEnabled(settings.shapeLinkEnabled); setTerminalShapeQuotaEnabled(settings.independentShapesEnabled);
  });
  const terminalRunMode = terminalRunUseAllObserved ? "allocation" : manualTerminalRunMode;
  const terminalRunAllocationBasis = terminalRunUseAllObserved ? "history" : manualTerminalRunAllocationBasis;
  const terminalRunRuleOptions = useMemo<TerminalRunRuleOptions>(() => ({
    enabled: terminalRunRuleEnabled, mode: terminalRunMode, selectedRuns: selectedTerminalRuns,
    useAllObservedRuns: terminalRunUseAllObserved, allocationBasis: terminalRunAllocationBasis,
    runOptions: terminalRunHistoryEvidence.options, finalRequested: numCandidates,
  }), [terminalRunRuleEnabled, terminalRunMode, selectedTerminalRuns, terminalRunUseAllObserved, terminalRunAllocationBasis, terminalRunHistoryEvidence, numCandidates]);
  const terminalRunShapeLinkActive = terminalRunShapeLinkEnabled && terminalRunRuleEnabled;
  const terminalShapeLinkEvidence = useMemo(() => terminalRunShapeLinkActive
    ? linkedTerminalShapeEvidence(realFilteredHistory, terminalRunRuleOptions) : null,
  [terminalRunShapeLinkActive, realFilteredHistory, terminalRunRuleOptions]);
  const terminalShapeQuotaEnabled = terminalRunShapeLinkActive || independentTerminalShapeQuotaEnabled;
  const selectedTerminalShapes = terminalShapeLinkEvidence?.selectedShapes ?? independentShapeSelection.selectedShapes;
  const terminalShapeOptions = terminalShapeLinkEvidence?.shapeOptions ?? independentTerminalShapeOptions;
  const terminalShapeQuotaOptions = useMemo<TerminalShapeQuotaOptions>(() => ({
    enabled: terminalShapeQuotaEnabled, selectedShapes: selectedTerminalShapes,
    shapeOptions: terminalShapeOptions, finalRequested: numCandidates, sourceError: terminalShapeLinkEvidence?.error,
    allocationBasis: terminalRunShapeLinkActive ? "history" : independentShapeSelection.allocationBasis,
    selectionMode: terminalRunShapeLinkActive ? undefined : terminalShapeSelectionMode,
  }), [terminalShapeQuotaEnabled, selectedTerminalShapes, terminalShapeOptions, numCandidates, terminalShapeLinkEvidence, terminalRunShapeLinkActive, independentShapeSelection.allocationBasis, terminalShapeSelectionMode]);
  /**
   * Which evidence families already reach generation through an enabled control. Used only
   * to warn that applying a suggestion from the same family would count it twice.
   */
  const activeGenerationFamilies = useMemo(() => {
    const families: string[] = [];
    if (latestNeighbourSupportEnabled) families.push("previous-neighbour");
    if (terminalRunRuleEnabled || terminalShapeQuotaEnabled || terminalDigitBoost.enabled) families.push("terminal-digit");
    if (monthlyConstructiveEnabled) families.push("monthly-stage");
    return families;
  }, [latestNeighbourSupportEnabled, terminalRunRuleEnabled, terminalShapeQuotaEnabled,
    terminalDigitBoost.enabled, monthlyConstructiveEnabled]);

  const buildDecadeBiasPreview = useCallback(() => {
    const counts = decadeBiasSourceId === "neighbour-cloud"
      ? countNumbersByDecade(previousNeighbourAtlasEvidence?.currentCloud?.targetNumbers ?? [])
      : decadeBiasSourceId === "terminal-families"
        ? countTerminalFamilyNumbersByDecade(terminalDigitBoost.digits ?? [])
        : (Object.fromEntries(DECADE_KEYS.map((key) => [
            key, currentMonthDecadeTotals.totals[key]?.total ?? 0,
          ])) as Record<(typeof DECADE_KEYS)[number], number>);
    const suggestion = buildDecadeBiasSuggestion({
      sourceId: decadeBiasSourceId, counts,
      direction: decadeBiasDirection, strength: decadeBiasStrength,
      activeGenerationFamilies,
    });
    setDecadeBiasSuggestion(suggestion);
    setTraceMaybe((t) => [...t, `[TRACE] Decade bias suggestion previewed from ${suggestion.sourceId}`
      + ` (${suggestion.direction}, strength ${suggestion.strength}); counts `
      + `${DECADE_KEYS.map((key) => `${key.slice(6)}:${suggestion.counts[key]}`).join(", ")}`
      + `; nothing applied. Preview only, observe-only evidence unchanged.`]);
  }, [decadeBiasSourceId, decadeBiasDirection, decadeBiasStrength, activeGenerationFamilies,
    previousNeighbourAtlasEvidence, terminalDigitBoost.digits, currentMonthDecadeTotals]);

  const applyDecadeBiasSuggestion = useCallback(() => {
    if (!decadeBiasSuggestion) return;
    setMainDecadeBiases({ ...decadeBiasSuggestion.biases });
    setTraceMaybe((t) => [...t, `[TRACE] Decade bias applied from ${decadeBiasSuggestion.sourceId}`
      + ` (${decadeBiasSuggestion.direction}, strength ${decadeBiasSuggestion.strength}): `
      + `${DECADE_KEYS.map((key) => `${key.slice(6)}:${decadeBiasSuggestion.biases[key] >= 0 ? "+" : ""}${decadeBiasSuggestion.biases[key]}`).join(", ")}`
      + `. Deliberate user action; the source panel remains observe-only.`
      + (decadeBiasSuggestion.doubleCountWarning ? " Applied despite a double-count warning." : "")]);
    setDecadeBiasSuggestion(null);
  }, [decadeBiasSuggestion]);

  const handleTerminalRunShapeLink = (enabled: boolean) => {
    setTerminalRunShapeLinkEnabled(enabled);
    if (enabled) setTerminalRunRuleEnabled(true);
  };
  const predictorCompositionInput = useMemo<PredictorCompositionInput>(() => ({
    history: realFilteredHistory, ratios: selectedRatios, shapes: terminalShapeQuotaOptions,
    runs: terminalRunRuleOptions, linked: terminalRunShapeLinkActive,
  }), [realFilteredHistory, selectedRatios, terminalShapeQuotaOptions, terminalRunRuleOptions, terminalRunShapeLinkActive]);

  // Minimum number of prior draws required for a stable OGA baseline.
  // Draws computed against fewer than this many draws produce unreliable scores
  // that pollute the percentile distribution — especially under small WFMQYH windows.
  const MIN_OGA_BASELINE = 10;

  const pastOGAScores = useMemo(
    () =>
      realFilteredHistory.map((draw, idx, arr) =>
        computeOGA([...draw.main, ...draw.supp], arr.slice(0, idx) || [], ogaSpokeCount)
      ),
    [realFilteredHistory, ogaSpokeCount]
  );

  // Stable subset: only scores computed with >= MIN_OGA_BASELINE draws of history.
  // Used for percentile calculations so early unreliable scores don't skew the distribution.
  // Falls back to all scores when the window is too small for the baseline threshold.
  const stableOGAScores = useMemo(
    () => {
      const stable = pastOGAScores.slice(MIN_OGA_BASELINE);
      return stable.length > 0 ? stable : pastOGAScores;
    },
    [pastOGAScores]
  );
  const ogaForecastBaselineHistory = ogaBaselineMode === "window" ? realFilteredHistory : realHistory;
  const ogaForecastStats = useMemo(
    () => forecastOGA(realFilteredHistory, ogaForecastBaselineHistory, ogaSpokeCount),
    [realFilteredHistory, ogaForecastBaselineHistory, ogaSpokeCount],
  );
  const ogaForecastBiasOptions = useMemo<OgaForecastBiasOptions>(() => ({
    enabled: enableOGAForecastBias,
    preferredBand: ogaPreferredBand,
    bands: ogaForecastStats.bands,
    deciles: ogaForecastStats.deciles,
    preferredDeciles: ogaPreferredDeciles,
    baselineHistory: ogaForecastBaselineHistory,
    baselineLabel: `${ogaBaselineMode === "all" ? "Full History" : "Windowed"} (${ogaForecastBaselineHistory.length} real draws)`,
    evidenceDrawCount: ogaForecastStats.n,
  }), [enableOGAForecastBias, ogaPreferredBand, ogaForecastStats, ogaPreferredDeciles, ogaForecastBaselineHistory, ogaBaselineMode]);

  /** Monthly Repeat Bias: compute per-number weights for once-drawn numbers this month.
   *
   * mrbEffectiveDate: resolves which calendar month to treat as "current".
   * - Uses the shared next-draw planning context rather than max observed month
   *   length, so completed 12/13-draw months advance correctly even when the
   *   history also contains 14-draw months.
   */
  const mrbEffectiveDate = useMemo(
    (): Date => dateFromMonthLabel(planningDrawContext.targetMonthLabel) ?? planningDrawContext.today,
    [planningDrawContext.targetMonthLabel, planningDrawContext.todayIso, planningDrawContext.today],
  );

  const monthlyRepeatBiasResult = useMemo(() => {
    if (!mrbEnabled || !realFilteredHistory.length) return null;
    return buildMonthlyRepeatBiasWeights(realFilteredHistory, mrbBucketBoosts, mrbIncludeSupp, mrbEffectiveDate);
  }, [mrbEnabled, realFilteredHistory, mrbBucketBoosts, mrbIncludeSupp, mrbEffectiveDate]);

  const monthEndCarryOverStrengthSettings = MONTH_END_CARRY_OVER_STRENGTHS[monthEndCarryOverStrength];
  const selectedCarryOverBoostSettings = SELECTED_CARRY_OVER_BOOSTS[selectedCarryOverBoostMode];
  const selectedCarryOverBoostFactor = selectedCarryOverBoostSettings.factor;

  const monthEndCarryOverWeighting = useMemo(() => {
    return buildMonthEndCarryOverWeighting(realHistory, {
      includeSupp: true,
      earlyDrawLimit: 3,
      referenceDate: mrbEffectiveDate,
      factorScale: monthEndCarryOverStrengthSettings.factorScale,
      includeMonthEndUndrawn: monthEndCarryOverIncludeMonthEndUndrawn,
      includeBoundaryRepeats: monthEndCarryOverIncludeBoundaryRepeats,
    });
  }, [
    realHistory,
    mrbEffectiveDate,
    monthEndCarryOverStrengthSettings.factorScale,
    monthEndCarryOverIncludeMonthEndUndrawn,
    monthEndCarryOverIncludeBoundaryRepeats,
  ]);

  const monthEndCarryOverBiasEnabled = monthEndCarryOverAutoEnabled
    ? monthEndCarryOverWeighting.defaultEnabled : monthEndCarryOverManualEnabled;

  const setMonthEndCarryOverBiasEnabledManual = useCallback((enabled: boolean) => {
    setMonthEndCarryOverAutoEnabled(false);
    setMonthEndCarryOverBiasEnabled(enabled);
  }, []);

  const setMonthEndCarryOverStrengthManual = useCallback((value: MonthEndCarryOverStrength) => {
    setMonthEndCarryOverStrength(value);
  }, []);

  const setMonthEndCarryOverIncludeMonthEndUndrawnManual = useCallback((enabled: boolean) => {
    setMonthEndCarryOverIncludeMonthEndUndrawn(enabled);
  }, []);

  const setMonthEndCarryOverIncludeBoundaryRepeatsManual = useCallback((enabled: boolean) => {
    setMonthEndCarryOverIncludeBoundaryRepeats(enabled);
  }, []);

  const setSelectedCarryOverBoostModeManual = useCallback((value: SelectedCarryOverBoostMode) => {
    setSelectedCarryOverBoostMode(value);
  }, []);

  const toggleSelectedCarryOverBoostNumber = useCallback((number: number) => {
    if (!Number.isInteger(number) || number < 1 || number > 45) return;
    if (selectionUnavailableSet.has(number)) return;
    setSelectedCarryOverBoostNumbers((previous) => (
      previous.includes(number)
        ? previous.filter((item) => item !== number)
        : [...previous, number].sort((left, right) => left - right)
    ));
  }, [selectionUnavailableSet]);

  const monthEndCarryOverWeightsForGeneration = useMemo(() => {
    if (!monthEndCarryOverBiasEnabled) return undefined;
    return buildEffectiveMonthEndCarryOverWeights(
      monthEndCarryOverWeighting.weights,
      selectedCarryOverBoostNumbers,
      selectedCarryOverBoostFactor,
    );
  }, [monthEndCarryOverBiasEnabled, monthEndCarryOverWeighting.weights, selectedCarryOverBoostNumbers, selectedCarryOverBoostFactor]);

  const formatMonthEndCarryOverWeight = useCallback((number: number, factor: number): string => {
    const direction = factor > 1 + 1e-9
      ? "boost"
      : factor < 1 - 1e-9
        ? "penalty"
        : "neutral";
    const formattedFactor = factor >= 100
      ? factor.toFixed(0)
      : factor.toFixed(2);
    return `${number}×${formattedFactor} ${direction}`;
  }, []);

  const monthEndCarryOverTopWeightSummary = useMemo(() => {
    if (monthEndCarryOverWeightsForGeneration) {
      return Object.entries(monthEndCarryOverWeightsForGeneration)
        .map(([number, factor]) => ({ number: Number(number), factor }))
        .filter(({ number, factor }) => number >= 1 && number <= 45 && Math.abs(factor - 1) > 1e-9)
        .sort((left, right) => Math.abs(right.factor - 1) - Math.abs(left.factor - 1) || left.number - right.number)
        .slice(0, 8)
        .map(({ number, factor }) => formatMonthEndCarryOverWeight(number, factor))
        .join(", ");
    }
    return monthEndCarryOverWeighting.weightedNumbers
      .slice(0, 8)
      .map((item) => formatMonthEndCarryOverWeight(item.number, item.factor))
      .join(", ");
  }, [formatMonthEndCarryOverWeight, monthEndCarryOverWeighting.weightedNumbers, monthEndCarryOverWeightsForGeneration]);

  const monthEndCarryOverDirectionSummary = useMemo(() => {
    const boosted = monthEndCarryOverWeighting.weightedNumbers.filter((item) => item.factor > 1 + 1e-9).length;
    const penalized = monthEndCarryOverWeighting.weightedNumbers.filter((item) => item.factor < 1 - 1e-9).length;
    if (boosted === 0 && penalized === 0) return "all active weights are neutral";
    return `${boosted} boost${boosted === 1 ? "" : "s"} · ${penalized} penalt${penalized === 1 ? "y" : "ies"}`;
  }, [monthEndCarryOverWeighting.weightedNumbers]);

  const selectedCarryOverBoostSummary = useMemo(() => (
    selectedCarryOverBoostNumbers.length > 0 ? selectedCarryOverBoostNumbers.join(", ") : ""
  ), [selectedCarryOverBoostNumbers]);

  const monthEndCarryOverPoolBreakdown = useMemo(() => {
    const parts: string[] = [];
    const monthEndUndrawnCount = monthEndCarryOverWeighting.monthEndUndrawnNumbers.length;
    const boundaryRepeatCount = monthEndCarryOverWeighting.boundaryRepeatNumbers.length;
    if (monthEndUndrawnCount > 0) {
      parts.push(`${monthEndUndrawnCount} month-end undrawn`);
    }
    if (boundaryRepeatCount > 0) {
      parts.push(`${boundaryRepeatCount} last→first repeat${boundaryRepeatCount === 1 ? "" : "s"}`);
    }
    return parts.join(" + ");
  }, [monthEndCarryOverWeighting.boundaryRepeatNumbers, monthEndCarryOverWeighting.monthEndUndrawnNumbers]);

  const monthEndCarryOverDefaultLabel = useMemo(() => {
    const nextDrawOrdinal = monthEndCarryOverWeighting.drawsSoFarThisMonth + 1;
    if (monthEndCarryOverWeighting.defaultEnabled) {
      return `Auto eligible • next draw is D${nextDrawOrdinal} of ${monthEndCarryOverWeighting.targetMonthLabel}`;
    }
    if (monthEndCarryOverWeighting.drawsSoFarThisMonth < monthEndCarryOverWeighting.earlyDrawLimit) {
      return `Auto inactive • no positive active signal for D${nextDrawOrdinal} of ${monthEndCarryOverWeighting.targetMonthLabel}`;
    }
    return `Auto inactive • first ${monthEndCarryOverWeighting.earlyDrawLimit} draws of ${monthEndCarryOverWeighting.targetMonthLabel} are already recorded`;
  }, [monthEndCarryOverWeighting.defaultEnabled, monthEndCarryOverWeighting.drawsSoFarThisMonth, monthEndCarryOverWeighting.earlyDrawLimit, monthEndCarryOverWeighting.targetMonthLabel]);

  const droughtEvidenceGovernorProfile = useMemo(() => buildDroughtEvidenceGovernorProfile({
    mode: droughtEvidenceGovernorMode,
    settings: droughtEvidenceGovernorSettings,
    strictAdvice: strictDroughtQuotaAdvice,
    strictShortlist: strictDroughtQuotaShortlist,
    strictEligibleNumbers: strictDroughtQuotaEligibleNumbers,
    empiricalAdvice: empiricalDroughtQuotaAdvice,
    empiricalShortlist: empiricalDroughtQuotaShortlist,
    empiricalEligibleNumbers: empiricalDroughtQuotaEligibleNumbers,
    monthlyBuckets: dgaLiveMonthlyBuckets,
    carryOverNumbers: monthEndCarryOverWeighting.monthEndUndrawnNumbers,
    targetMonthLabel: planningDrawContext.targetMonthLabel,
    targetDrawOrdinal: planningDrawContext.targetDrawOrdinal,
    targetMonthExpectedDrawCount: planningDrawContext.targetMonthExpectedDrawCount,
  }), [
    droughtEvidenceGovernorMode,
    droughtEvidenceGovernorSettings,
    dgaLiveMonthlyBuckets,
    empiricalDroughtQuotaAdvice,
    empiricalDroughtQuotaEligibleNumbers,
    empiricalDroughtQuotaShortlist,
    monthEndCarryOverWeighting.monthEndUndrawnNumbers,
    planningDrawContext.targetDrawOrdinal,
    planningDrawContext.targetMonthExpectedDrawCount,
    planningDrawContext.targetMonthLabel,
    strictDroughtQuotaAdvice,
    strictDroughtQuotaEligibleNumbers,
    strictDroughtQuotaShortlist,
  ]);
  const monthlyBucketTransitionWatchProfile = useMemo(() => buildMonthlyBucketTransitionGovernorProfile({
    mode: "auto",
    history: realHistory,
    monthlyBuckets: dgaLiveMonthlyBuckets,
    targetMonthLabel: planningDrawContext.targetMonthLabel,
    targetDrawOrdinal: planningDrawContext.targetDrawOrdinal,
    targetMonthExpectedDrawCount: planningDrawContext.targetMonthExpectedDrawCount,
    includeSupp: true,
  }), [
    dgaLiveMonthlyBuckets,
    planningDrawContext.targetDrawOrdinal,
    planningDrawContext.targetMonthExpectedDrawCount,
    planningDrawContext.targetMonthLabel,
    realHistory,
  ]);
  const monthlyBucketTransitionGovernorProfile = useMemo(() => (
    monthlyBucketTransitionGovernorMode === "auto"
      ? monthlyBucketTransitionWatchProfile
      : buildMonthlyBucketTransitionGovernorProfile({
        mode: monthlyBucketTransitionGovernorMode,
        history: realHistory,
        monthlyBuckets: dgaLiveMonthlyBuckets,
        targetMonthLabel: planningDrawContext.targetMonthLabel,
        targetDrawOrdinal: planningDrawContext.targetDrawOrdinal,
        targetMonthExpectedDrawCount: planningDrawContext.targetMonthExpectedDrawCount,
        includeSupp: true,
      })
  ), [
    dgaLiveMonthlyBuckets,
    monthlyBucketTransitionGovernorMode,
    monthlyBucketTransitionWatchProfile,
    planningDrawContext.targetDrawOrdinal,
    planningDrawContext.targetMonthExpectedDrawCount,
    planningDrawContext.targetMonthLabel,
    realHistory,
  ]);
  const monthlyTransitionDisplaySummary = monthlyBucketTransitionGovernorDisplaySummary(
    monthlyBucketTransitionGovernorProfile, rwr45Enabled,
  );
  const activeDroughtEvidenceGovernorProfile = droughtEvidenceGovernorMode !== "off"
    ? droughtEvidenceGovernorProfile
    : undefined;
  const activeMonthlyBucketTransitionGovernorProfile = monthlyBucketTransitionGovernorMode !== "off"
    ? monthlyBucketTransitionGovernorProfile
    : undefined;

  // Reference mode for OGA percentiles and histogram
  const [ogaRefMode, setOgaRefMode] = useState<"window" | "all">("window");

  // Windowed reference distribution computed against current window baseline
  const pastOGAScoresRefWindow = useMemo(
    () => realFilteredHistory.map((draw) => computeOGA([...draw.main, ...draw.supp], realFilteredHistory, ogaSpokeCount)),
    [realFilteredHistory, ogaSpokeCount]
  );
  // Full-history reference distribution computed against full history baseline
  const pastOGAScoresRefAll = useMemo(
    () => realHistory.map((draw) => computeOGA([...draw.main, ...draw.supp], realHistory, ogaSpokeCount)),
    [realHistory, ogaSpokeCount]
  );
  // Active reference based on toggle
  const pastOGAScoresRef = useMemo(
    () => (ogaRefMode === "window" ? pastOGAScoresRefWindow : pastOGAScoresRefAll),
    [ogaRefMode, pastOGAScoresRefWindow, pastOGAScoresRefAll]
  );
  
  const baseScores: Record<number, number> = useMemo(() => {
    const src =
      (Array.isArray(conditionalProb) && conditionalProb.length === 45 ? conditionalProb :
        Array.isArray(temperatureSignal) && temperatureSignal.length === 45 ? temperatureSignal :
          Array(45).fill(0)) as number[];
    const map: Record<number, number> = {};
    for (let n = 1; n <= 45; n++) map[n] = src[n - 1] ?? 0;
    return map;
  }, [conditionalProb, temperatureSignal]);

  const savedZoneWeights = useSavedZoneWeights();

  const [applyZoneBias, setApplyZoneBias] = useState<boolean>(false);

  const finalScores: Record<number, number> = useMemo(() => {
    if (!applyZoneBias) return baseScores;
    return applyZoneWeightBiasToScores(baseScores, savedZoneWeights, zoneGamma);
  }, [applyZoneBias, baseScores, savedZoneWeights, zoneGamma]);

  const rankedNumbers = useMemo(() => {
    return Object.entries(finalScores)
      .map(([n, s]) => ({ n: Number(n), s }))
      .sort((a, b) => b.s - a.s || a.n - b.n);
  }, [finalScores]);

  function getSurvivorSelectionState() {
    const hasRecentDraw = realFilteredHistory.length > 0;
    const carryOverWeight = monthEndCarryOverBiasEnabled ? monthEndCarryOverStrengthSettings.rankingWeight : 0;
    return {
      oga: knobs.enableOGA && rankingWeights.oga > 0,
      selected: rankingWeights.selHitsEnabled && userSelectedNumbers.length > 0 && rankingWeights.sel > 0,
      recent: rankingWeights.recentHitsEnabled && hasRecentDraw && rankingWeights.recent > 0,
      carryOver: monthEndCarryOverBiasEnabled && carryOverWeight > 0,
      scoring: Boolean(activeScoringGenerationProfile),
      carryOverWeight,
      boosts: buildSurvivorRankingBoostState({
        selHitsEnabled: rankingWeights.selHitsEnabled,
        selectedNumberCount: userSelectedNumbers.length,
        selBonusThreshold: rankingWeights.selBonusThreshold,
        selBonusWeight: rankingWeights.selBonusWeight,
        patternMode: patternConstraintMode,
        selectedPatternCount: selectedWindowPatterns.length,
        patternBoostFactor,
      }),
    };
  }

  function compareFinalSurvivorCandidates(a: CandidateSet, b: CandidateSet): number {
    const survivorState = getSurvivorSelectionState();
    if ((b.finalCompositeAdj ?? 0) !== (a.finalCompositeAdj ?? 0)) {
      return (b.finalCompositeAdj ?? 0) - (a.finalCompositeAdj ?? 0);
    }
    if (survivorState.scoring && (b.scoreEvidence ?? 0) !== (a.scoreEvidence ?? 0)) {
      return (b.scoreEvidence ?? 0) - (a.scoreEvidence ?? 0);
    }
    if (survivorState.oga && (b.ogaPercentile ?? 0) !== (a.ogaPercentile ?? 0)) {
      return (b.ogaPercentile ?? 0) - (a.ogaPercentile ?? 0);
    }
    return 0;
  }

  function buildSurvivorSelectionTrace(label: string, poolBeforeSlice: number, kept: number, requested: number): string {
    const survivorState = getSurvivorSelectionState();
    const activeSignals: string[] = [];
    if (survivorState.oga) activeSignals.push(`OGA weight ${rankingWeights.oga}`);
    if (survivorState.selected) activeSignals.push(`SelHits weight ${rankingWeights.sel}`);
    if (survivorState.recent) activeSignals.push(`RecentHits weight ${rankingWeights.recent}`);
    if (survivorState.carryOver) activeSignals.push(`carry-over weight ${survivorState.carryOverWeight}`);
    activeSignals.push(...survivorRankingBoostDescriptions(survivorState.boosts));
    if (survivorState.scoring && activeScoringGenerationProfile) {
      activeSignals.push(`Numbers diagnostic ${activeScoringGenerationProfile.influence} (mean Numbers score only; tie-break)`);
    }
    if (selectedRatios.length > 0) activeSignals.push(`odd/even quota ${selectedRatios.join(", ")}`);
    if (terminalShapeQuotaEnabled) activeSignals.push(`terminal shape quotas ${selectedTerminalShapes.join(", ") || "none selected"}`);
    if (terminalRunRuleEnabled) activeSignals.push(`exact terminal runs ${terminalRunMode}: ${selectedTerminalRuns.join(", ") || "none selected"}`);

    const sliceSummary = poolBeforeSlice > requested
      ? `pool ${poolBeforeSlice} -> kept ${kept}`
      : `pool ${poolBeforeSlice}; no final overgen slice needed`;
    const signalSummary = activeSignals.length
      ? `chosen by ${activeSignals.join(" · ")}`
      : "no active survivor-ranking signals; generated order preserved";
    return `[TRACE] ${label} survivor selection: ${sliceSummary}; ${signalSummary}.`;
  }

  function recomputeCompositeRanking(base: CandidateSet[]): CandidateSet[] {
    if (!base.length) return base;
    const manualDraw = splitWeekdayWindfallRow(manualSimSelected);
    const manualMainSet = new Set(manualDraw.played);
    const manualSuppSet = new Set(manualDraw.suppSlots);
    // A standard entry is the candidate's six main numbers; its supp slots are not played.
    const computePrize = (main: number[]) => {
      const label = computeWeekdayWindfallPrizeDivision(main, manualMainSet, manualSuppSet);
      return { label, rank: rankWeekdayWindfallPrizeDivision(label) };
    };
     const recentDraw = realFilteredHistory[realFilteredHistory.length - 1];
     const recentSet = recentDraw ? new Set([...recentDraw.main, ...recentDraw.supp]) : null;
     const selectedSet = new Set(userSelectedNumbers);
      const carryOverWeight = monthEndCarryOverBiasEnabled ? monthEndCarryOverStrengthSettings.rankingWeight : 0;
      const carryOverWeights = monthEndCarryOverBiasEnabled ? monthEndCarryOverWeightsForGeneration : undefined;
     const survivorState = getSurvivorSelectionState();
      const sumW =
        (survivorState.oga ? rankingWeights.oga : 0) +
        (survivorState.selected ? rankingWeights.sel : 0) +
        (survivorState.recent ? rankingWeights.recent : 0) +
        (survivorState.carryOver ? carryOverWeight : 0) ||
        1;
     const wOGA = rankingWeights.oga / sumW;
     const wSel = rankingWeights.sel / sumW;
     const wRecent = rankingWeights.recent / sumW;
      const wCarryOver = carryOverWeight / sumW;

    return base
      .map((c: any) => {
        const nums = [...c.main, ...c.supp];
        // Skip expensive OGA computation when OGA is toggled off
        const ogaScore = knobs.enableOGA
          ? (c.ogaScore ?? computeOGA(nums, realFilteredHistory, ogaSpokeCount))
          : 0;
        const ogaPercentile = knobs.enableOGA
          ? (c.ogaPercentile ?? getOGAPercentile(ogaScore, stableOGAScores))
          : 0;
        const selHits = nums.filter(n => selectedSet.has(n)).length;
        const recentHits = recentSet ? nums.filter(n => recentSet.has(n)).length : 0;
        const carryOver = scoreMonthEndCarryOverCandidate(nums, carryOverWeights);
        const ogaNorm = knobs.enableOGA ? Math.max(0, Math.min(1, ogaPercentile / 100)) : 0;
        const finalComposite =
          (survivorState.oga ? wOGA * ogaNorm : 0) +
          (survivorState.selected ? wSel * (selHits / 8) : 0) +
          (survivorState.recent ? wRecent * (recentHits / 8) : 0) +
          (survivorState.carryOver ? wCarryOver * carryOver.normalizedScore : 0);
        const patternMatches = countCandidateWindowPatternMatches(c, selectedWindowPatterns, patternSumTolerance);
        const rankingBoost = applySurvivorRankingBoosts(finalComposite, selHits, patternMatches, survivorState.boosts);
        const evidence = activeScoringGenerationProfile
          ? scoreCandidateWithScoringProfile(c, activeScoringGenerationProfile) : undefined;
        const { label: prizeLabel, rank: prizeRank } = computePrize(c.main);
        return {
          ...c,
          ogaScore,
          ogaPercentile,
          selHits,
          recentHits,
          carryOverHits: carryOver.hits,
          carryOverScore: carryOver.normalizedScore,
          patternMatches,
          patternRankingBonus: rankingBoost.patternBonus,
          selHitsRankingBonus: rankingBoost.selectedBonus,
          finalCompositeAdj: rankingBoost.score,
          scoreEvidence: evidence?.normalizedScore,
          scoreEvidenceTrace: evidence?.trace,
          prizeLabel,
          prizeRank,
        };
      })
      .sort((a: any, b: any) => {
        // Sort by statistical quality only. Prize is a display/evaluation metric
        // and must NOT influence pool ranking (otherwise Manual Prize Check
        // changes which candidates survive the over-generation slice).
        if (b.finalCompositeAdj !== a.finalCompositeAdj) return b.finalCompositeAdj - a.finalCompositeAdj;
        if (survivorState.carryOver && b.carryOverScore !== a.carryOverScore) return b.carryOverScore - a.carryOverScore;
        if (survivorState.carryOver && b.carryOverHits !== a.carryOverHits) return b.carryOverHits - a.carryOverHits;
        if (survivorState.selected && b.selHits !== a.selHits) return b.selHits - a.selHits;
        if (survivorState.recent && b.recentHits !== a.recentHits) return b.recentHits - a.recentHits;
        // Skip OGA tiebreaker when disabled
        if (survivorState.oga && b.ogaPercentile !== a.ogaPercentile) return b.ogaPercentile - a.ogaPercentile;
        return 0;
      });
   }

  function applyConfiguredReadinessHardFilters(pool: CandidateSet[]): ApplyReadinessHardFiltersResult {
    return applyReadinessHardFiltersToCandidates(pool, readinessHardFilters, {
      monthlyBuckets: monthlyBucketSetsAlways ?? monthlyConstraintPayload?.buckets ?? null,
      monthlyIdealDrawState,
      idmTargetComposition: activeReadinessIdmTarget?.composition ?? null,
      monthlyAvgBuckets,
      historyForOga: realFilteredHistory.length ? realFilteredHistory : realHistory,
      ogaRefScores: pastOGAScoresRef,
      ogaSpokeCount,
      trustCandidateOgaScores: knobs.enableOGA,
    });
  }

  function emitReadinessHardFilterTrace(label: string, result: ApplyReadinessHardFiltersResult): void {
    const rejectTotal = totalReadinessHardFilterRejects(result.rejects);
    if (readinessHardFiltersActive || rejectTotal > 0 || result.skipped.length > 0) {
      const idmTargetTrace = activeReadinessIdmTarget
        ? `; IDM target ${activeReadinessIdmTarget.traceLabel}`
        : "; IDM target unavailable";
      setTraceMaybe((traceLines) => [
        ...traceLines,
        `[TRACE] ${label}: Rdy component hard filters ${readinessHardFilterSummary}${idmTargetTrace}; rejected IDM:${result.rejects.idm} Conv:${result.rejects.conv} OGA:${result.rejects.oga}`,
        ...result.skipped.map((message) => `[TRACE] ${label}: ${message}`),
      ]);
    }
  }

  /**
   * Acceptance Needs read as minimums over the eight numbers a draw supplies. The counts come
   * from a panel describing a whole draw, and candidates are built as eight numbers, so the
   * check covers mains and supplementaries together. See lib/monthlyBucketQuotas.ts.
   */
  function meetsMonthlyConstraints(candidate: CandidateSet): boolean {
    if (monthlyOriginEnabled && !matchesMonthlyOriginMix(monthlyOriginProfile, [...candidate.main, ...candidate.supp])) return false;
    if (!monthlyConstraintPayload) return true;
    const { buckets } = monthlyConstraintPayload;
    return drawMeetsMonthlyQuotas([...candidate.main, ...candidate.supp], buckets, monthlyEntryCapRule);
  }

  /** MiAN counts, read as minimums over the drawn eight for the same reason as above. */
  function meetsAcceptanceNeeds(candidate: CandidateSet): boolean {
    if (!acceptanceNeedsEnabled) return true;
    const buckets = monthlyBucketSetsAlways ?? monthlyConstraintPayload?.buckets ?? null;
    if (!buckets) return true; // no bucket data available — skip filter
    return drawMeetsMonthlyQuotas([...candidate.main, ...candidate.supp], buckets, mianEntryCapRule);
  }

  /** Compute hard-exclusion numbers for MiAN: numbers in buckets where required count is 0 */
  function getMianHardExclusions(countsOverride?: MonthlyFrequencyConstraints, bucketsOverride?: MonthlyBucketSets): number[] {
    if (!acceptanceNeedsEnabled || !acceptanceNeedsHardExclude) return [];
    const buckets = bucketsOverride ?? monthlyBucketSetsAlways ?? monthlyConstraintPayload?.buckets ?? null;
    if (!buckets) return [];
    const activeMianCounts = countsOverride ?? effectiveMianCounts;
    const excluded: number[] = [];
    const bucketKeys: (keyof typeof buckets)[] = ['undrawn', 'times1', 'times2', 'times3', 'times4', 'times5', 'times6', 'times7', 'times8'];
    const countKeys: (keyof MonthlyFrequencyConstraints)[] = ['undrawn', 'times1', 'times2', 'times3', 'times4', 'times5', 'times6', 'times7', 'times8'];
    for (let i = 0; i < bucketKeys.length; i++) {
      if (activeMianCounts[countKeys[i]] === 0) {
        for (const n of buckets[bucketKeys[i]]) excluded.push(n);
      }
    }
    return excluded;
  }

  const inclusionResetSources: NumberConstraintSource[] = [
    ...forcedInclusionSources.map(source => ({
      id: source.label, label: source.label, numbers: source.numbers,
      clearImpact: source.label === "Latest draw ±1/±2 builder" && mirrorDgaStripToPreviousNeighbour
        ? "Clear the builder's forced numbers and turn off DGA strip mirroring. Ordinary user selections remain."
        : source.label === "User Selected Numbers"
          ? "Turn off Force selected. The selected numbers themselves are kept, and go on feeding highlights, weighted targets, selected boosts and simulation."
          : "Clear the forced-number selections from this source; ordinary user selections remain.",
      onClear: () => { if (source.label === "Latest draw ±1/±2 builder") setMirrorDgaStripToPreviousNeighbour(false); source.clear(); },
      onRemoveNumber: source.remove,
    })),
    { id: "dga-mirror", label: "DGA strip mirroring", numbers: [], enabled: mirrorDgaStripToPreviousNeighbour,
      detail: "An enabled mirror can repopulate the latest-draw builder when user selections change.",
      clearImpact: "Turn off Mirror strip to ±1/±2 builder. Keep ordinary user selections and the DGA simulation.",
      onClear: () => setMirrorDgaStripToPreviousNeighbour(false) },
  ];
  const exclusionResetSources: NumberConstraintSource[] = [
    { id: "manual", label: "User Exclusions / Next Hot Blocks", numbers: excludedNumbers,
      detail: "These controls share one stored list; Windfall does not retain a separate origin for each number.",
      clearImpact: "Clear the shared manual and Next Hot Blocks exclusion list.", onClear: () => setExcludedNumbers([]) },
    { id: "hot-cold", label: "Hot vs Cold exclusions", numbers: hotColdExcludedNumbers,
      clearImpact: "Clear numbers selected in Hot vs Cold exclusion mode.", onClear: () => setHotColdExcludedNumbers([]) },
    { id: "unselected", label: "Exclude unselected", numbers: autoExcludedFromSelection, enabled: autoExcludeUnselected,
      clearImpact: "Turn off Exclude unselected. Keep the ordinary user-selected number pool.", onClear: () => setAutoExcludeUnselected(false) },
    { id: "sde1", label: "SDE1", numbers: sde1Exclusions, enabled: knobs.enableSDE1,
      clearImpact: "Turn off SDE1 so its exclusions are no longer rebuilt.", onClear: () => setKnobs(current => ({ ...current, enableSDE1: false })) },
    { id: "hc3", label: "HC3", numbers: hc3Exclusions, enabled: knobs.enableHC3,
      clearImpact: "Turn off HC3 so its exclusions are no longer rebuilt.", onClear: () => setKnobs(current => ({ ...current, enableHC3: false })) },
    { id: "ending-auto", label: "Ending-digit derived exclusions", numbers: mainConstraintAutoExclusions.excludedNumbers,
      enabled: mainConstraintAutoExclusions.shouldApply,
      detail: mainConstraintAutoExclusions.shouldApply ? `Derived from enabled At most caps totalling ${mainConstraintAutoExclusions.totalSelectedMax}.` : undefined,
      clearImpact: `Turn off the enabled At most ending-digit caps that activate this derived list: ${exactConstraintRows.filter(row => row.enabled && row.mode === "atMost").map(row => row.label).join(", ") || "none"}. Stored counts and soft boosts stay unchanged.`,
      onClear: () => { if (mainConstraintAutoExclusions.shouldApply) exactConstraintRows.filter(row => row.enabled && row.mode === "atMost").forEach(row => row.setEnabled(false)); } },
    { id: "mian", label: "MiAN zero-count hard exclusions", numbers: getMianHardExclusions(), enabled: acceptanceNeedsHardExclude,
      scope: "generation-only", detail: acceptanceNeedsEnabled ? "Applies only inside generation, not the shared number-strip exclusion list." : "Armed setting; MiAN is currently off.",
      clearImpact: "Turn off MiAN zero-count hard exclusions. Keep the monthly minimum-count settings.", onClear: () => setAcceptanceNeedsHardExclude(false) },
  ];
  const handleNumberConstraintsCleared = (kind: NumberConstraintKind, report: ClearedNumberConstraintSource[]) => {
    setTraceMaybe(current => [...current, `[TRACE] Cleared forced ${kind} sources: ${report.map(source => `${source.label} [${source.numbers.join(", ") || "no current numbers"}] - ${source.clearImpact}`).join(" | ")}. Other candidate filters, weights, user selections, history and journal entries were not reset.`]);
    showToast(`Cleared ${kind} from ${report.length} source${report.length === 1 ? "" : "s"}. Ordinary user selections were kept.`);
  };
  // What belongs to the line being built rather than to the setup: the hand-assembled strip
  // selection. The forced-inclusion sources are added by the summary itself, and the live ±1/±2
  // mirror is among them, so a clear cannot be undone a moment later by the mirror refilling.
  const lineSelectionSources: NumberConstraintSource[] = [
    { id: "dga-strip-selection", label: "DGA strip selection",
      numbers: normalizeDgaSelectedNumbers(userSelectedNumbers),
      detail: dgaStripSelectedNumbers.length > 8
        ? `${dgaStripSelectedNumbers.length} selected; the DGA grid simulates the first 8.`
        : "The numbers you are assembling by hand, and the DGA simulation built from them.",
      clearImpact: "Clear the user-selected numbers and the DGA strip simulation built from them.",
      onClear: () => handleDgaStripChange([]),
      onRemoveNumber: (number: number) => handleDgaStripChange(normalizeDgaSelectedNumbers(userSelectedNumbers).filter((value) => value !== number)) },
  ];
  // The panels holding numbers right now, for the per-number record on a saved line. The strip
  // selection is deliberately not one of them: it is where the line is assembled, so counting it
  // would attribute every number to it and leave nothing unattributed. A number no panel holds is
  // one picked straight onto the strip, or one whose panel was cleared before saving, and the
  // record says exactly that rather than guessing between the two.
  const lineNumberSources = useMemo<PredictionNumberSourceInput[]>(
    () => forcedInclusionSources
      .filter((source) => source.numbers.length > 0)
      .map((source) => ({ label: source.label, numbers: source.numbers })),
    [forcedInclusionSources],
  );
  const handleLineReset = (report: ClearedNumberConstraintSource[], clearedExclusions: boolean) => {
    setTraceMaybe(current => [...current, `[TRACE] Started a new line: cleared ${report.map(source => `${source.label} [${source.numbers.join(", ") || "no current numbers"}]`).join(" | ")}.${clearedExclusions ? " Exclusion sources were cleared as well; selections an earlier exclusion already removed were not restored." : " Exclusions were kept, being standing decisions rather than part of one line."} Quota shares, run and shape selections, weights, saved candidates, history and journal entries were not reset.`]);
    showToast(`Started a new line. Cleared ${report.length} source${report.length === 1 ? "" : "s"}; ${clearedExclusions ? "exclusions cleared too" : "exclusions kept"}.`);
  };
  const renderNumberConstraintSummary = (expanded = false) => <NumberConstraintSourcesSummary
    inclusionSources={inclusionResetSources} exclusionSources={exclusionResetSources}
    busy={isGenerating || isBatching || isBatchSessionRunning} defaultExpanded={expanded} onCleared={handleNumberConstraintsCleared}
    lineReset={{ label: "Start next line", selectionSources: lineSelectionSources, onCleared: handleLineReset }} />;

  function buildLatestNeighbourStageMatchCompatibilityLine(excludedForRun: readonly number[]): string | null {
    if (!latestNeighbourSupportEnabled || latestNeighbourExactCounts) return null;
    const hasMonthlyDrawSummaryCounts = !!monthlyConstraintPayload;
    const hasMianCounts = acceptanceNeedsEnabled;
    if (!hasMonthlyDrawSummaryCounts && !hasMianCounts && !monthlyOriginEnabled) return null;

    const counts = maxMonthlyFrequencyConstraints(
      monthlyConstraintPayload?.constraints,
      hasMianCounts ? effectiveMianCounts : null,
      monthlyOriginCounts,
    );
    const countSourceLabel = [
      hasMonthlyDrawSummaryCounts
        ? monthlyConstructiveEnabled
          ? "Stage-Match constructive + Monthly Draws Summary post-filter counts"
          : "Monthly Draws Summary post-filter counts"
        : null,
      hasMianCounts ? "MiAN post-filter counts" : null,
      monthlyOriginEnabled ? "Monthly Origin exact mix" : null,
    ].filter(Boolean).join(" + ");
    const analysisBuckets = monthlyOriginEnabled && monthlyOriginProfile.currentBuckets ? monthlyOriginProfile.currentBuckets : monthlyConstructiveEnabled && monthlyConstraintPayload
      ? monthlyConstraintPayload!.buckets
      : monthlyBucketSetsAlways ?? monthlyConstraintPayload?.buckets ?? dgaLiveMonthlyBuckets;
    const compatibilityBuckets = (monthlyOriginEnabled ? monthlyOriginProfile.currentBuckets : null) ?? monthlyConstraintPayload?.buckets
      ?? (hasMianCounts ? monthlyBucketSetsAlways ?? null : null);

    return buildLatestNeighbourStageMatchCompatibilityTrace({
      enabled: latestNeighbourSupportEnabled,
      history: realFilteredHistory,
      analysisBuckets,
      compatibilityBuckets,
      counts,
      countSourceLabel,
      excludedNumbers: excludedForRun,
      planningLastDrawOverride: planningDrawContext.isPlanningLastDraw,
      terminalRuleActive: {
        0: hasActiveTerminalCoordinationRuleForTrace(mainDigitGenerationOptions.main0),
        5: hasActiveTerminalCoordinationRuleForTrace(mainDigitGenerationOptions.main5),
      },
      mode: latestNeighbourSupportMode,
    }).traceLine;
  }

  const buildMonthlyTrace = () => {
    if (!monthlyConstraintPayload) return null;
    const { buckets, constraints } = monthlyConstraintPayload;
    const sizes = {
      undrawn: buckets.undrawn.size,
      times1: buckets.times1.size,
      times2: buckets.times2.size,
      times3: buckets.times3.size,
      times4: buckets.times4.size,
      times5: buckets.times5.size,
      times6: buckets.times6.size,
      times7: buckets.times7.size,
      times8: buckets.times8.size,
    };
    const req = constraints;
    return `Monthly buckets — sizes und:${sizes.undrawn} 1x:${sizes.times1} 2x:${sizes.times2} 3x:${sizes.times3} 4x:${sizes.times4} 5x:${sizes.times5} 6x:${sizes.times6} 7x:${sizes.times7} 8x+:${sizes.times8}; required ≥ und:${req.undrawn} 1x:${req.times1} 2x:${req.times2} 3x:${req.times3} 4x:${req.times4} 5x:${req.times5} 6x:${req.times6} 7x:${req.times7} 8x+:${req.times8}`;
  };

  const terminalPlannerContext = useMemo(() => {
    const buckets = monthlyOriginEnabled ? monthlyOriginProfile.currentBuckets : monthlyConstraintPayload?.buckets ?? monthlyBucketSetsAlways ?? null;
    const hardBuckets = monthlyBucketSetsAlways ?? buckets;
    const excluded = new Set([...allExclusions, ...(acceptanceNeedsEnabled && acceptanceNeedsHardExclude && hardBuckets
      ? MONTHLY_FREQUENCY_KEYS.flatMap(key => effectiveMianCounts[key] === 0 ? [...hardBuckets[key]] : []) : [])]);
    return {
      available: Array.from({ length: 45 }, (_, i) => i + 1).filter(n => !excluded.has(n)),
      forced: generationForcedNumbers.filter(n => !excluded.has(n)),
      monthly: { buckets, counts: maxMonthlyFrequencyConstraints(monthlyConstraintPayload?.constraints, acceptanceNeedsEnabled ? effectiveMianCounts : null, monthlyOriginCounts) },
    };
  }, [monthlyConstraintPayload, monthlyBucketSetsAlways, monthlyOriginEnabled, monthlyOriginProfile.currentBuckets, monthlyOriginCounts, allExclusions, acceptanceNeedsEnabled, acceptanceNeedsHardExclude, effectiveMianCounts, generationForcedNumbers]);
  const terminalPlanPreview = useMemo(() => terminalRunRuleEnabled && selectedTerminalRuns.length && !rwr45Enabled
    ? terminalCompositionPreview(terminalRunRuleOptions, terminalPlannerContext.available, terminalPlannerContext.forced, terminalPlannerContext.monthly) : null,
  [terminalRunRuleEnabled, selectedTerminalRuns, rwr45Enabled, terminalRunRuleOptions, terminalPlannerContext]);
  const terminalCompatibleShapes = useMemo(() => terminalPlanPreview && !terminalPlanPreview.error
    ? [...new Set(terminalPlanPreview.cells.filter(cell => !selectedRatios.length || selectedRatios.includes(cell.ratio)).map(cell => cell.shape))] : undefined,
  [terminalPlanPreview, selectedRatios]);

  const latestNeighbourUsesConstructiveBuckets = monthlyCountsGate.open;
  const latestNeighbourAnalysisBuckets = latestNeighbourUsesConstructiveBuckets ? bucketCoveragePlannerBuckets : dgaEffectiveMonthlyBuckets;
  const latestNeighbourPlanningLast = planningDrawContext.isPlanningLastDraw;
  const latestNeighbourExactPreview = useMemo(() => {
    if (!latestNeighbourExactCounts) return null;
    const mianBuckets = monthlyBucketSetsAlways ?? monthlyConstraintPayload?.buckets;
    const mianExclusions = acceptanceNeedsEnabled && acceptanceNeedsHardExclude && mianBuckets
      ? MONTHLY_FREQUENCY_KEYS.flatMap(key => effectiveMianCounts[key] === 0 ? [...mianBuckets[key]] : []) : [];
    const exclusions = [...allExclusions, ...mianExclusions];
    const analysis = analyzeLatestNeighbourSupport(realFilteredHistory, latestNeighbourAnalysisBuckets, {
      enabled: true, exactCounts: latestNeighbourExactCounts, excludedNumbers: exclusions, planningLastDrawOverride: latestNeighbourPlanningLast,
    });
    const unavailable = new Set([...exclusions, ...(latestNeighbourUsesConstructiveBuckets && monthlyConstructiveEnabled && monthlyConstraintPayload?.boostPenalize && latestNeighbourAnalysisBuckets
      ? [...latestNeighbourAnalysisBuckets.undrawn] : [])]);
    const available = Array.from({ length: 45 }, (_, i) => i + 1).filter(number => !unavailable.has(number));
    const plan = buildLatestNeighbourExactCountPlan(analysis, latestNeighbourExactCounts, available);
    return { availability: plan.availability, error: rwr45Enabled
      ? "RwR45 does not apply separate neighbour counts. Turn off RwR45 or choose another Latest support mode."
      : plan.errorFor(generationForcedNumbers) };
  }, [latestNeighbourExactCounts, realFilteredHistory, latestNeighbourAnalysisBuckets, latestNeighbourPlanningLast,
    latestNeighbourUsesConstructiveBuckets, monthlyConstructiveEnabled, monthlyConstraintPayload, monthlyBucketSetsAlways,
    acceptanceNeedsEnabled, acceptanceNeedsHardExclude, effectiveMianCounts, allExclusions, generationForcedNumbers, rwr45Enabled]);

  // Mirrors latestNeighbourExactPreview's view of what is actually available, so the table the
  // user reads and the quotas the generator applies are built from the same pool.
  const latestNeighbourProfilePlan = useMemo(() => {
    if (!latestNeighbourSupportEnabled || !latestNeighbourProfileQuotasActive || latestNeighbourExactCounts) return null;
    if (!latestNeighbourProfileScope) return null;
    const latestNumbers = latestRealDrawNumbers(realFilteredHistory);
    if (latestNumbers.length === 0) return null;
    const mianBuckets = monthlyBucketSetsAlways ?? monthlyConstraintPayload?.buckets;
    const mianExclusions = acceptanceNeedsEnabled && acceptanceNeedsHardExclude && mianBuckets
      ? MONTHLY_FREQUENCY_KEYS.flatMap(key => effectiveMianCounts[key] === 0 ? [...mianBuckets[key]] : []) : [];
    const unavailable = new Set([...allExclusions, ...mianExclusions]);
    const available = Array.from({ length: 45 }, (_, i) => i + 1).filter(number => !unavailable.has(number));
    // Same eligibility screen the generator applies, so the table the user reads and the quotas
    // the run enforces are counted against the same neighbours.
    const screen = analyzeLatestNeighbourSupport(realFilteredHistory, latestNeighbourAnalysisBuckets, {
      enabled: true, excludedNumbers: [...allExclusions, ...mianExclusions],
      planningLastDrawOverride: latestNeighbourPlanningLast,
    });
    return buildNeighbourProfileQuotaPlan(numCandidates, realFilteredHistory, {
      countScope: latestNeighbourProfileScope,
      cloud: buildNeighbourProfileCloud(latestNumbers),
      availableNumbers: available,
      eligibleNeighbours: screen.targetNumbers,
    });
  }, [latestNeighbourSupportEnabled, latestNeighbourProfileQuotasActive, latestNeighbourProfileScope, latestNeighbourExactCounts,
    latestNeighbourCountScope, numCandidates, realFilteredHistory, monthlyBucketSetsAlways, monthlyConstraintPayload,
    acceptanceNeedsEnabled, acceptanceNeedsHardExclude, effectiveMianCounts, allExclusions]);

  const latestNeighbourProfileDisabledReason = !neighbourRulesEnabled
    ? "Set by the one ±1/±2 switch in Previous ±1/±2 Neighbour Diagnostics, between the field map and the Scope selector."
    : latestNeighbourExactCounts
    ? "Separate counts are set, and they name a single profile. Choose another Latest support mode to allocate across observed profiles instead."
    : !latestNeighbourSupportEnabled
      ? "Turn on Latest support to use the observed profile distribution."
      : null;

  const generationPreflight = useMemo(() => {
    const baseCounts = rwr45Enabled
      ? monthlyConstructiveEnabled && monthlyConstraintPayload ? monthlyConstraintPayload.constraints : zeroMonthlyFrequencyConstraints()
      : maxMonthlyFrequencyConstraints(monthlyConstraintPayload?.constraints, acceptanceNeedsEnabled ? effectiveMianCounts : null);
    const counts = maxMonthlyFrequencyConstraints(baseCounts, monthlyOriginCounts);
    const buckets = monthlyOriginEnabled ? monthlyOriginProfile.currentBuckets : monthlyConstraintPayload?.buckets ?? monthlyBucketSetsAlways ?? null;
    const mianBuckets = monthlyBucketSetsAlways ?? monthlyConstraintPayload?.buckets ?? null;
    const mianExclusions = acceptanceNeedsEnabled && acceptanceNeedsHardExclude && mianBuckets
      ? MONTHLY_FREQUENCY_KEYS.flatMap((key) => effectiveMianCounts[key] === 0 ? [...mianBuckets[key]] : []) : [];
    const bypassedRules = [
      terminalShapeQuotaEnabled ? "Terminal shape quotas" : null,
      terminalRunRuleEnabled ? "Terminal run rules" : null,
      exactConstraintRows.some((row) => row.enabled) ? "Ending-digit count checks (derived hard exclusions still apply)" : null,
      lastDrawOverlapRuleMode !== "off" || repeatUnionEnabled ? "Latest-draw overlap / newest-draw pool" : null,
      latestNeighbourSupportEnabled && !latestNeighbourExactCounts ? latestNeighbourSupportTraceLabel(latestNeighbourSupportMode) : null,
      strictDroughtQuotaEffectiveMin > 0 || empiricalDroughtQuotaEffectiveMin > 0 ? "Drought quotas" : null,
      enableOGAForecastBias ? "OGA acceptance bias" : null,
    ].filter((label): label is string => !!label);
    return analyzeGenerationPreflight({
      mode: rwr45Enabled ? "rwr45" : "standard", requested: oddEvenQuotaRequested,
      forcedNumbers: generationForcedNumbers, excludedNumbers: [...allExclusions, ...mianExclusions,
        ...(monthlyOriginEnabled && monthlyConstructiveEnabled && monthlyConstraintPayload?.boostPenalize && buckets ? [...buckets.undrawn] : [])],
      excludeUnselected: autoExcludeUnselected, userSelectedNumbers,
      ratios: useTrickyRule ? [] : selectedRatios, ratioOptions, shapes: terminalShapeQuotaOptions, runs: terminalRunRuleOptions,
      endingDigits: [mainDigitGenerationOptions.main0, mainDigitGenerationOptions.main1, mainDigitGenerationOptions.main2,
        mainDigitGenerationOptions.main3, mainDigitGenerationOptions.main4, mainDigitGenerationOptions.main5,
        mainDigitGenerationOptions.main6, mainDigitGenerationOptions.main7, mainDigitGenerationOptions.main8, mainDigitGenerationOptions.main9],
      repeatedFamilies: repeatedTerminalFamiliesRule,
      monthly: { counts, buckets }, bypassedRules,
      selectedTerminalRule: selectedTerminalTemplate.rule,
      selectedTerminalError: selectedTerminalTemplate.error,
      monthlyOriginError,
      latestNeighbourExactCountError: latestNeighbourExactPreview?.error,
      ogaForecast: ogaForecastBiasOptions,
      requirements: [
        ...(previousNeighbourLatestDraw && (minRecentMatches > 0 || maxLastDrawMatchesEnabled) ? [{ label: "Last-draw overlap", numbers: [...previousNeighbourLatestDraw.main, ...previousNeighbourLatestDraw.supp],
          min: minRecentMatches, max: maxLastDrawMatchesEnabled ? maxLastDrawMatchesValue : 8, target: "overlap" as const }] : []),
        ...(repeatUnionEnabled ? [{ label: "Newest-draw pool", numbers: [...repeatUnionNumbers], min: minFromRecentUnionM, target: "overlap" as const }] : []),
        ...(strictDroughtQuotaEffectiveMin > 0 ? [{ label: "Strict drought quota", numbers: strictDroughtQuotaEligibleNumbers, min: strictDroughtQuotaEffectiveMin, target: "droughtGovernor" as const }] : []),
        ...(empiricalDroughtQuotaEffectiveMin > 0 ? [{ label: "Empirical drought quota", numbers: empiricalDroughtQuotaEligibleNumbers, min: empiricalDroughtQuotaEffectiveMin, target: "droughtGovernor" as const }] : []),
      ],
    });
  }, [rwr45Enabled, oddEvenQuotaRequested, useTrickyRule, selectedTerminalTemplate, monthlyOriginCounts, monthlyOriginProfile, monthlyOriginEnabled, monthlyOriginError, monthlyConstructiveEnabled, monthlyConstraintPayload, acceptanceNeedsEnabled, acceptanceNeedsHardExclude,
    effectiveMianCounts, monthlyBucketSetsAlways, generationForcedNumbers, allExclusions, autoExcludeUnselected, userSelectedNumbers,
    selectedRatios, ratioOptions, terminalShapeQuotaOptions, terminalRunRuleOptions, mainDigitGenerationOptions, repeatedTerminalFamiliesRule,
    minRecentMatches, maxLastDrawMatchesEnabled, maxLastDrawMatchesValue, previousNeighbourLatestDraw, repeatUnionEnabled, repeatUnionNumbers,
    minFromRecentUnionM, strictDroughtQuotaEffectiveMin, strictDroughtQuotaEligibleNumbers, empiricalDroughtQuotaEffectiveMin, empiricalDroughtQuotaEligibleNumbers,
    terminalShapeQuotaEnabled, terminalRunRuleEnabled, exactConstraintRows, lastDrawOverlapRuleMode, latestNeighbourSupportEnabled, latestNeighbourSupportMode, latestNeighbourExactCounts, latestNeighbourExactPreview, enableOGAForecastBias, ogaForecastBiasOptions]);

  // A red quota warning from an earlier run outlives the settings that produced it. Once the
  // pre-flight blocks, Generate is disabled, so handleGenerate can never run to replace or clear
  // the warning, and the stale text sits on screen next to a live conflict summary describing a
  // different cause. Clearing it leaves the conflict summary as the single explanation.
  const hasPreflightBlockers = generationPreflight.blockers.length > 0;
  useEffect(() => {
    if (hasPreflightBlockers) setQuotaWarning(undefined);
  }, [hasPreflightBlockers]);


  function buildGenerationCompatibilityAuditTraceLines(label: string, mode: "standard" | "rwr45" | "batch" = "standard"): string[] {
    if (mode === "rwr45") return [`[TRACE] ${label} compatibility audit · RwR45 selected-number terminal template, active odd/even quotas, hard inclusions/exclusions and enabled constructive Acceptance Needs checked jointly; standard evidence and separate terminal quotas bypassed; ${generationPreflight.blockers.length ? `blockers: ${generationPreflight.blockers.map((issue) => issue.message).join(" | ")}` : "no known conflict detected"}. Readiness/session post-filters can still reduce final rows.`];
    const activeHardGates: string[] = [];
    const blockers: string[] = [];
    const cautions: string[] = [];
    let ratioFeasibilityLine = "";
    let oddEvenRowCeiling: number | null = null;
    const mianExclusions = getMianHardExclusions();
    const excludedForAudit = Array.from(new Set([...allExclusions, ...mianExclusions])).sort((a, b) => a - b);
    const excludedSet = new Set(excludedForAudit);
    const forcedBlocked = generationForcedNumbers.filter((number) => excludedSet.has(number));

    if (generationForcedNumbers.length > 8) {
      blockers.push(`forced numbers ${generationForcedNumbers.length}/8`);
    } else if (generationForcedNumbers.length > 0) {
      activeHardGates.push(`forced ${generationForcedNumbers.length}/8`);
    }
    if (forcedBlocked.length > 0) {
      blockers.push(`forced numbers also excluded [${formatTraceNumberPreview(forcedBlocked)}]`);
    }
    if (excludedForAudit.length > 0) {
      activeHardGates.push(`exclusions ${excludedForAudit.length}`);
    }
    if (selectedRatios.length > 0 && !useTrickyRule) {
      activeHardGates.push(`odd/even quotas ${selectedRatios.join(", ")}`);
      // Counted against the pool that exclusions actually leave behind. A ratio needing more
      // odd numbers than remain can never be filled, however high the attempt multiplier goes,
      // so it is named here rather than reported afterwards as a shortfall that reads as bad luck.
      const ratioPool = Array.from({ length: 45 }, (_unused, index) => index + 1)
        .filter((number) => !excludedSet.has(number));
      const ratioPoolRequest = Math.max(0, Math.floor(numCandidates * overgenFactor));
      const ratioFeasibility = buildOddEvenRatioFeasibility(ratioPool, selectedRatios, {
        candidateSize: 8,
        supplementarySlots: 2,
        requestedPool: ratioPoolRequest || null,
        allocation: ratioPoolRequest > 0
          ? buildOddEvenRatioQuotas(ratioPoolRequest, selectedRatios, ratioOptions)
          : null,
      });
      ratioFeasibilityLine = describeOddEvenRatioFeasibility(ratioFeasibility);
      oddEvenRowCeiling = ratioFeasibility.rowCeiling;
      for (const row of ratioFeasibility.rows) {
        if (row.reachable) continue;
        const needs = [row.needs?.odd ? `${row.needs.odd} more odd` : "", row.needs?.even ? `${row.needs.even} more even` : ""]
          .filter(Boolean).join(" and ");
        blockers.push(`odd/even ${row.ratio} unreachable from the ${ratioFeasibility.poolSize} eligible numbers (${ratioFeasibility.poolOdd} odd / ${ratioFeasibility.poolEven} even); needs ${needs}, so its whole ${row.allocated ?? 0}-row share stays empty`);
      }
      // Reachable but too narrow to carry the share it was given. Reported as its own caution:
      // the figure is what the odd/even arithmetic alone accounts for, and other active quotas
      // can push the real shortfall higher, never lower.
      const narrow = ratioFeasibility.rows.filter((row) => row.reachable && (row.unfillable ?? 0) > 0);
      if (narrow.length > 0) {
        cautions.push(`odd/even quotas narrower than their share ${narrow.map((row) => `${row.ratio} holds ${row.sets} set${row.sets === 1 ? "" : "s"} (${row.sets * 28} rows) against ${row.allocated}, short ${row.unfillable}`).join("; ")}`);
      }
      if (ratioFeasibility.poolShortfall > 0) {
        cautions.push(`pool of ${ratioFeasibility.requestedPool} exceeds the ${ratioFeasibility.rowCeiling} distinct rows the odd/even quotas can supply, so ${ratioFeasibility.poolShortfall} of it cannot be built at any multiplier`);
      }
    }
    if (terminalShapeQuotaEnabled) activeHardGates.push(`terminal shape quotas ${selectedTerminalShapes.join(", ") || "none selected"}`);
    if (terminalRunRuleEnabled) activeHardGates.push(`exact maximal terminal runs ${terminalRunMode}: ${selectedTerminalRuns.join(", ") || "none selected"}`);
    if (useTrickyRule) {
      activeHardGates.push("Tricky Rule excludes 0:8 and 8:0");
    }
    if (lastDrawOverlapRuleMode !== "off") {
      activeHardGates.push(`last-draw ${lastDrawOverlapRuleSummary}`);
    }
    if (minRecentMatches > 0 && maxLastDrawMatchesEnabled && minRecentMatches > maxLastDrawMatchesValue) {
      blockers.push(`last-draw min ${minRecentMatches} exceeds max ${maxLastDrawMatchesValue}`);
    }
    if (repeatUnionEnabled) {
      activeHardGates.push(`newest-draw pool M ${minFromRecentUnionM}`);
      if (minFromRecentUnionM > repeatUnionCandidateMax) {
        blockers.push(`newest-draw pool minimum ${minFromRecentUnionM} exceeds feasible max ${repeatUnionCandidateMax}`);
      }
    }
    if (latestNeighbourSupportEnabled) {
      activeHardGates.push(latestNeighbourExactCounts ? latestNeighbourRuleLabel : `${latestNeighbourRuleLabel} minimum 1`);
      if (latestNeighbourExactPreview?.error) blockers.push(latestNeighbourExactPreview.error);
    }
    if (strictDroughtQuotaEffectiveMin > 0) {
      activeHardGates.push(`strict drought minimum ${strictDroughtQuotaEffectiveMin}`);
      if (strictDroughtQuotaEffectiveMin > strictDroughtQuotaEligibleNumbers.length) blockers.push(`strict minimum ${strictDroughtQuotaEffectiveMin} exceeds ${strictDroughtQuotaEligibleNumbers.length} eligible numbers`);
    }
    if (empiricalDroughtQuotaEffectiveMin > 0) {
      activeHardGates.push(`empirical drought minimum ${empiricalDroughtQuotaEffectiveMin}`);
      if (empiricalDroughtQuotaEffectiveMin > empiricalDroughtQuotaEligibleNumbers.length) blockers.push(`empirical minimum ${empiricalDroughtQuotaEffectiveMin} exceeds ${empiricalDroughtQuotaEligibleNumbers.length} eligible numbers`);
    }

    const strictSet = new Set(strictDroughtQuotaEligibleNumbers);
    const empiricalSet = new Set(empiricalDroughtQuotaEligibleNumbers);
    const forcedStrictHits = generationForcedNumbers.filter((number) => strictSet.has(number)).length;
    const forcedEmpiricalHits = generationForcedNumbers.filter((number) => empiricalSet.has(number)).length;
    const remainingStrictNeed = Math.max(0, strictDroughtQuotaEffectiveMin - forcedStrictHits);
    const remainingEmpiricalNeed = Math.max(0, empiricalDroughtQuotaEffectiveMin - forcedEmpiricalHits);
    if (remainingStrictNeed > 0 || remainingEmpiricalNeed > 0) {
      const forcedSet = new Set(generationForcedNumbers);
      const overlapAvailable = droughtQuotaOverlapNumbers
        .filter((number) => !forcedSet.has(number) && !excludedSet.has(number))
        .length;
      const minimumAdditionalSlots = Math.max(
        remainingStrictNeed,
        remainingEmpiricalNeed,
        remainingStrictNeed + remainingEmpiricalNeed - overlapAvailable,
      );
      const remainingSlots = Math.max(0, 8 - Math.min(8, generationForcedNumbers.length));
      if (minimumAdditionalSlots > remainingSlots) {
        blockers.push(`drought quotas need at least ${minimumAdditionalSlots} extra slot${minimumAdditionalSlots === 1 ? "" : "s"} but only ${remainingSlots} remain`);
      }
    }

    const activeMonthlyCounts = maxMonthlyFrequencyConstraints(
      monthlyConstraintPayload?.constraints,
      acceptanceNeedsEnabled ? effectiveMianCounts : null,
      monthlyOriginCounts,
    );
    const activeMonthlyTotal = MONTHLY_FREQUENCY_KEYS.reduce((sum, key) => sum + Math.max(0, activeMonthlyCounts[key] ?? 0), 0);
    const activeMonthlyParts = MONTHLY_FREQUENCY_KEYS
      .map((key) => ({ key, required: Math.max(0, activeMonthlyCounts[key] ?? 0) }))
      .filter(({ required }) => required > 0);
    if (activeMonthlyTotal > 0) {
      activeHardGates.push(`monthly buckets ${formatMonthlyConstraintCountsForTrace(activeMonthlyCounts)}`);
      if (activeMonthlyTotal > 8) {
        blockers.push(`monthly bucket minimums total ${activeMonthlyTotal}/8`);
      }
      const buckets = monthlyOriginEnabled ? monthlyOriginProfile.currentBuckets : monthlyConstraintPayload?.buckets ?? monthlyBucketSetsAlways ?? null;
      if (!buckets) {
        cautions.push("monthly bucket counts are active but bucket state is unavailable");
      } else {
        const bucketShortages = activeMonthlyParts
          .filter(({ key, required }) => buckets[key].size < required)
          .map(({ key, required }) => `${MONTHLY_FREQUENCY_SHORT_LABELS[key]} needs ${required}, has ${buckets[key].size}`);
        if (bucketShortages.length > 0) {
          blockers.push(`bucket shortages ${bucketShortages.join("; ")}`);
        }
      }
    }
    if (bucketCoveragePlannerEnabled) {
      const bucketPlanModeLabel = `${bucketCoveragePlannerPreview.label.toLowerCase()}${bucketCoveragePlannerIgnoreUndrawn ? ", 0x random" : ""}`;
      if (bucketCoveragePlannerPreview.canGenerate) {
        activeHardGates.push(`bucket coverage planner ${bucketPlanModeLabel} (${formatBucketCoveragePlannerTrace(bucketCoveragePlannerPreview).split("|")[0].trim()})`);
      } else {
        cautions.push(`bucket coverage planner blocked: ${bucketCoveragePlannerPreview.reasons.join(" ")}`);
      }
    }

    if (readinessHardFiltersActive) activeHardGates.push(`Rdy component floors ${readinessHardFilterSummary}`);
    if (sumFilter.enabled) activeHardGates.push(`sum ${sumFilter.min}-${sumFilter.max}${sumFilter.includeSupp ? "+supp" : ""}`);
    if (digitWidthConstraintTargets.enabled) activeHardGates.push(`digit width ${digitWidthConstraintTargets.singleDigitCount}/${digitWidthConstraintTargets.twoDigitCount}`);
    if (repeatedTerminalFamiliesRule) activeHardGates.push(`repeated terminal families ${repeatedTerminalFamiliesSummary}`);

    // The most pool rows this selection can produce, so an over-large overgeneration request is
    // named before it spends the whole attempt budget finding out. The generation loop runs until
    // the pool target is met or the budget is gone, so a target above this ceiling always burns
    // the budget in full. Each figure is one constraint counted on its own: the true joint
    // ceiling can be lower, never higher, so the tightest of them is an upper bound.
    const poolCeilings: { label: string; rows: number }[] = [];
    if (oddEvenRowCeiling !== null && oddEvenRowCeiling > 0) {
      poolCeilings.push({ label: "odd/even quotas", rows: oddEvenRowCeiling });
    }
    if (latestNeighbourProfilePlan && latestNeighbourProfilePlan.totalCapacity > 0) {
      poolCeilings.push({ label: "±1/±2 profile quotas", rows: latestNeighbourProfilePlan.totalCapacity });
    }
    if (poolCeilings.length > 0) {
      const tightest = poolCeilings.reduce((lowest, row) => (row.rows < lowest.rows ? row : lowest));
      const poolRequest = Math.max(0, Math.floor(numCandidates * overgenFactor));
      if (poolRequest > tightest.rows) {
        const usableOvergen = Math.max(1, Math.floor(tightest.rows / Math.max(1, numCandidates)));
        cautions.push(`pool of ${poolRequest} exceeds the ${tightest.rows} rows the ${tightest.label} can supply on their own, so the run will spend its whole attempt budget; about ${usableOvergen}x overgeneration is the most this selection can use, and other active quotas can lower that further`);
      }
    }
    const hardGateText = activeHardGates.length ? activeHardGates.join(" · ") : "none beyond uniqueness";
    const blockerText = blockers.length ? blockers.join(" · ") : "none detected";
    const cautionText = cautions.length ? ` · cautions ${cautions.join(" · ")}` : "";
    return [
      `[TRACE] ${label} compatibility audit · active hard gates: ${hardGateText} · blockers: ${blockerText}${cautionText}`,
      ...(ratioFeasibilityLine ? [`[TRACE] ${label} odd/even reachability · ${ratioFeasibilityLine}`] : []),
    ];
  }

  function buildGenerationActiveSetupTraceLines(options: {
    label: string;
    mode: "standard" | "rwr45" | "batch";
    requested: number;
    poolSize?: number;
    overgen?: number;
    attemptBudget?: number;
    emitFullSnapshot?: boolean;
  }): string[] {
    const modeLabel = options.mode === "rwr45"
      ? "RwR45 / PNUaRW45"
      : options.mode === "batch"
        ? "batch"
        : "standard";
    const requestParts = [
      `mode ${modeLabel}`,
      `requested ${options.requested}`,
      options.poolSize !== undefined ? `pool ${options.poolSize}` : null,
      options.overgen !== undefined ? `overgen ${options.overgen}x` : null,
      options.attemptBudget !== undefined ? `budget ${options.attemptBudget}` : null,
    ].filter(Boolean).join(" · ");
    const ratioSharesForTrace = buildOddEvenRatioActiveShares(selectedRatios, ratioOptions);
    const ratioQuotasForTrace = buildOddEvenRatioQuotas(options.requested, selectedRatios, ratioOptions);
    const ratioSummaryForTrace = selectedRatios.length
      ? selectedRatios.map((ratio) => {
        const option = ratioOptions.find((row) => row.ratio === ratio);
        const source = option ? `${option.count} draws/${option.percent}% source` : "no source row";
        const active = ratioSharesForTrace[ratio] ?? 0;
        const target = ratioQuotasForTrace[ratio] ?? 0;
        return `${ratio} ${source} -> ${active.toFixed(1)}% active, target ${target}/${options.requested}`;
      }).join(", ")
      : "off";
    const survivorSignalsForTrace = [
      knobs.enableOGA && rankingWeights.oga > 0 ? `OGA ${rankingWeights.oga}` : null,
      rankingWeights.selHitsEnabled && rankingWeights.sel > 0 ? `SelHits ${rankingWeights.sel}` : null,
      rankingWeights.recentHitsEnabled && rankingWeights.recent > 0 ? `RecentHits ${rankingWeights.recent}` : null,
      monthEndCarryOverBiasEnabled ? `carry-over ${monthEndCarryOverStrengthSettings.label}` : null,
      activeScoringGenerationProfile ? `Numbers diagnostic ${formatScoringInfluenceLabel(scoringGenerationInfluence)}` : null,
      ...survivorRankingBoostDescriptions(getSurvivorSelectionState().boosts),
    ].filter(Boolean).join(", ") || "none";
    const hardFilterSummaryForTrace = [
      entropyEnabled ? `Entropy>=${entropyThreshold}` : null,
      hammingEnabled ? `Hamming>=${hammingThreshold}` : null,
      jaccardEnabled ? `Jaccard<=${Math.round(jaccardThreshold * 100)}%` : null,
      readinessHardFiltersActive ? `Rdy ${readinessHardFilterSummary}` : null,
      sumFilter.enabled ? `Sum ${sumFilter.min}-${sumFilter.max}${sumFilter.includeSupp ? "+supp" : ""}` : null,
      lastDrawOverlapRuleMode !== "off" ? `last-draw ${lastDrawOverlapRuleSummary}` : null,
      repeatUnionEnabled ? `repeat pool ${repeatUnionSummary}` : null,
      activeMainDigitRuleSummary ? `ending rules ${activeMainDigitRuleSummary}` : null,
      repeatedTerminalFamiliesRule ? `repeated terminal families ${repeatedTerminalFamiliesSummary}` : null,
    ].filter(Boolean).join(", ") || "none";
    const weightingSummaryForTrace = [
      lambdaEnabled ? `lambda ${lambda.toFixed(2)}` : "lambda off",
      gpwfEnabled ? "GPWF on" : "GPWF off",
      selectedBoostEnabled ? `selected boost x${selectedBoostFactor}` : "selected boost off",
      recentMatchBias > 0 ? `last-draw bias ${recentMatchBias}` : "last-draw bias off",
      activeDroughtEvidenceGovernorProfile ? `drought governor ${activeDroughtEvidenceGovernorProfile.summaryLabel}` : "drought governor off",
      activeMonthlyBucketTransitionGovernorProfile ? `monthly transition ${activeMonthlyBucketTransitionGovernorProfile.summaryLabel}` : "monthly transition off",
      d1TerminalMomentumSgiEnabled ? `D1 SGI ${formatD1TerminalMomentumStrength(d1TerminalMomentumGenerationProfile.internalStrength)}` : "D1 SGI off",
      drawBucketPatternInfluenceEnabled ? "Draw Bucket Patterns boost on" : "Draw Bucket Patterns boost off",
      activeMainDigitBoostSummary ? `ending boosts ${activeMainDigitBoostSummary}` : null,
      `manual ending boost ${terminalDigitBoost.enabled ? "on" : "off"} [${terminalDigitBoost.digits.join(", ") || "none"}]`,
      activeMainDecadeBiasSummary ? `decade bias ${activeMainDecadeBiasSummary}` : null,
      digitWidthConstraintTargets.enabled ? `digit-width ${digitWidthConstraintTargets.singleDigitPercent}/${digitWidthConstraintTargets.twoDigitPercent}` : null,
      enableOGAForecastBias ? `OGA KDE ${ogaPreferredBand}@${ogaBaselineMode}` : null,
      mrbEnabled ? "MRB on" : null,
    ].filter(Boolean).join(" · ");
    const monthlySummaryForTrace = [
      monthlyConstraintPayload ? `Stage-Match ON` : "Stage-Match off",
      monthlyConstructiveEnabled ? "constructive fill ON" : "constructive fill off",
      acceptanceNeedsEnabled ? `MiAN ON ${formatMonthlyConstraintCountsForTrace(effectiveMianCounts)}${acceptanceNeedsHardExclude ? " hard-exclude" : ""}` : "MiAN off",
      bucketCoveragePlannerEnabled ? `bucket coverage ${bucketCoveragePlannerPreview.label}${bucketCoveragePlannerIgnoreUndrawn ? " (0x random)" : ""}` : "bucket coverage off",
    ].join(" · ");
    const forcedAndExcludedSummary = [
      `forced ${generationForcedNumbers.length} [${formatTraceNumberPreview(generationForcedNumbers)}]`,
      `excluded ${allExclusions.length} [${formatTraceNumberPreview(allExclusions)}]`,
      knobs.enableSDE1 ? `SDE1 ${sde1Exclusions.length}` : "SDE1 off",
      knobs.enableHC3 ? `HC3 ${hc3Exclusions.length}` : "HC3 off",
      autoExcludeUnselected ? `exclude-unselected ON (${autoExcludedFromSelection.length})` : "exclude-unselected off",
    ].join(" · ");

    const lines = [
      `[TRACE] ${options.label} active setup · ${requestParts} · WFMQYH real ${realFilteredHistory.length}/${filteredHistory.length} · all real ${realHistory.length} · latest ${mostRecentDrawDateLabel}`,
      `[TRACE] ${options.label} active filters · hard ${hardFilterSummaryForTrace} · odd/even ${useTrickyRule ? "Tricky ON; ratio choices ignored" : ratioSummaryForTrace} · trend ${allowedTrendRatios.length ? allowedTrendRatios.join(", ") : "off"}`,
      `[TRACE] ${options.label} terminal shape quotas ${terminalShapeQuotaEnabled ? `ON · selection ${terminalShapeLinkEvidence ? "Linked to runs" : terminalShapeSelectionModeLabel(terminalShapeSelectionMode)} · shares ${terminalShapeQuotaOptions.allocationBasis === "equal" ? "manual equal (not historical support)" : "historical counts"} · ${terminalShapeLinkEvidence ? "matching run" : "WFMQYH"} valid eight-number draws ${terminalShapeOptions.reduce((sum, item) => sum + item.count, 0)} · requested targets ${Object.entries(buildTerminalShapeQuotas(options.requested, terminalShapeQuotaOptions)).map(([shape, count]) => `${shape}=${count}`).join(", ") || "none; selection needs attention"} · joint odd/even allocation${options.mode === "rwr45" ? " · bypassed by RwR45/PNUaRW45" : ""}` : "OFF"}`,
      `[TRACE] ${options.label} terminal run rules ${terminalRunRuleEnabled ? `${terminalRunMode} · ${terminalRunUseAllObserved ? "all observed runs" : "manual selection"} · ${terminalRunHistoryEvidence.draws} valid real WFMQYH draws · selected ${selectedTerminalRuns.join(", ") || "none"} · ${terminalRunMode === "allocation" ? `${terminalRunAllocationBasis === "equal" ? "equal user allocation, not historical support" : "real WFMQYH count shares"} · assigned targets ${Object.entries(buildTerminalRunQuotas(options.requested, terminalRunRuleOptions)).map(([run, count]) => `${run}=${count}`).join(", ") || "none; selection needs attention"}` : "every selected run required"} · exact maximal circular runs; no sub-run credit${options.mode === "rwr45" ? " · bypassed by RwR45/PNUaRW45" : ""}` : "OFF"}`,
      `[TRACE] ${options.label} selected-number terminal template: ${selectedTerminalTemplate.error ?? selectedTerminalRuleSummary(selectedTerminalTemplate.rule)}; requested shape ${useSelectedTerminalShape ? "ON" : "OFF"}, runs ${useSelectedTerminalRuns ? "ON" : "OFF"}.`,
      `[TRACE] Monthly Bucket Origin Profile ${monthlyOriginEnabled ? `ON experimental ${monthlyOriginProfile.version}; target mode ${monthlyOriginTargetMode}; profile target ${monthlyOriginRecord.target.targetDrawDate} D${monthlyOriginRecord.target.targetDrawOrdinal}/${monthlyOriginRecord.target.targetMonthExpectedDrawCount}; calendar target ${monthlyOriginPlanning.calendarTarget.targetDrawDate}; profile-only target choice, other panel targets unchanged; evidence ${monthlyOriginEvidenceLabel}, ${monthlyOriginRecord.trials} completed months; means [${monthlyOriginRecord.originMean?.map(value => value.toFixed(3)).join(", ") ?? "none"}]; exact whole mix ${monthlyOriginRecord.wholeMix ? formatOriginMix(monthlyOriginRecord.wholeMix) : "unavailable"}; observed ${monthlyOriginRecord.wholeMixOccurrences}/${monthlyOriginRecord.trials}; nearest observed joint mix, not independent rounding; ${monthlyOriginTargetMode === "afterHistory" ? "configuration experiment, known-result tuning is retrospective; " : ""}${monthlyOriginError ?? "no validated predictive advantage claimed"}` : "OFF; inspection only; no generation effect"}.`,
      `[TRACE] Terminal run / shape link ${terminalShapeLinkEvidence ? `ON · ${terminalShapeLinkEvidence.modelVersion} · ${terminalRunMode === "requireAll" ? "all" : "any"} selected exact runs · ${terminalShapeLinkEvidence.matchingDraws}/${terminalShapeLinkEvidence.sourceDraws} matching valid real WFMQYH draws · counted once per draw · ${terminalShapeLinkEvidence.error ?? terminalShapeOptions.filter((row) => row.count > 0).map((row) => `${row.shape}: ${row.count} draws/${row.percent.toFixed(1)}%`).join(", ")}${options.mode === "rwr45" ? " · bypassed by RwR45/PNUaRW45" : ""}` : terminalRunShapeLinkEnabled ? "paused; run rules off; independent shape settings active" : "OFF; independent shape settings"}`,
      `[TRACE] ${options.label} active recency · ${latestNeighbourRuleLabel} ${latestNeighbourSupportEnabled ? "ON" : "off"} · latest ±1/±2 forced ${previousNeighbourConstraintNumbers.length ? previousNeighbourConstraintNumbers.join(", ") : "off"} · drought quotas ${droughtQuotaSummary}`,
      previousNeighbourAtlasEvidence
        ? `[TRACE] Neighbour Atlas reference (observe-only): ${previousNeighbourAtlasEvidence.historySourceLabel}; scope ${previousNeighbourAtlasEvidence.scope === "mains" ? "mains only" : "mains + supps"}; lookback ${previousNeighbourAtlasEvidence.lookbackDraws}; target D${previousNeighbourAtlasEvidence.targetDrawOrdinal ?? "?"}${previousNeighbourAtlasEvidence.targetMonthExpectedDrawCount ? `/${previousNeighbourAtlasEvidence.targetMonthExpectedDrawCount}` : ""}; cloud ${previousNeighbourAtlasEvidence.currentCloud?.targetCount ?? 0}; ${previousNeighbourAtlasEvidence.ordinalEvidence ? `${previousNeighbourAtlasEvidence.ordinalEvidence.sampleQuality.toLowerCase()} ${previousNeighbourAtlasEvidence.ordinalEvidence.trials} trials` : "no ordinal sample"}; no generation, filter, or rank effect. Please do not count this again as an independent signal.`
        : "[TRACE] Neighbour Atlas reference (observe-only): unavailable; no generation, filter, or rank effect.",
      `[TRACE] ${options.label} active weighting · ${weightingSummaryForTrace} · survivor ranking ${survivorSignalsForTrace}`,
      `[TRACE] ${options.label} active monthly/provenance · ${monthlySummaryForTrace} · ${forcedAndExcludedSummary}`,
    ];

		    if (options.emitFullSnapshot) {
		      lines.push(`[TRACE] ${options.label} active setup detail · user selected ${userSelectedNumbers.length} [${formatTraceNumberPreview(userSelectedNumbers)}] · manual exclusions ${excludedNumbers.length} [${formatTraceNumberPreview(excludedNumbers)}] · hot/cold exclusions ${hotColdExcludedNumbers.length} [${formatTraceNumberPreview(hotColdExcludedNumbers)}] · signal confluence forced ${signalConfluenceForcedNumbers.length} [${formatTraceNumberPreview(signalConfluenceForcedNumbers)}]`);
		    }
	    if (options.mode !== "rwr45" && repeatUnionMonthlyCompatibilityTrace) {
	      lines.push(`[TRACE] ${repeatUnionMonthlyCompatibilityTrace}`);
	    }
      lines.push(...buildGenerationCompatibilityAuditTraceLines(options.label, options.mode));
      lines.push(...effectiveSettingsTrace(effectiveSettingsLedger));
      if (options.mode === "rwr45") lines.push("[TRACE] Effective Settings above describe configured standard generation. RwR45 honors selected-number terminal templates, active odd/even quotas and constructive monthly minimums; evidence weights and separate terminal quotas are bypassed as reported separately.");

	    return lines;
	  }

  function buildNeighbourAtlasCoverageTraceLine(label: string, rows: readonly CandidateSet[]): string {
    if (!previousNeighbourAtlasEvidence?.currentCloud) {
      return `[TRACE] ${label} Neighbour Atlas display audit: unavailable current cloud; no generation, filter, or rank effect.`;
    }
    if (!rows.length) {
      return `[TRACE] ${label} Neighbour Atlas display audit: 0 displayed candidates; no generation, filter, or rank effect.`;
    }
    const counts = rows.map((candidate) => matchNumbersToPreviousNeighbourAtlas(
      [...candidate.main, ...candidate.supp],
      previousNeighbourAtlasEvidence,
    ).matchedNumbers.length);
    const rowsWithAny = counts.filter((count) => count > 0).length;
    const average = counts.reduce((sum, count) => sum + count, 0) / counts.length;
    return `[TRACE] ${label} Neighbour Atlas display audit: ${rowsWithAny}/${rows.length} rows cover at least one current Atlas target; unique matches min ${Math.min(...counts)}, avg ${average.toFixed(2)}, max ${Math.max(...counts)}. Post-generation observation only; Atlas did not influence construction, filtering, or survivor ranking.`;
  }

  useEffect(() => {
    setCandidates(prev => {
      // Clear stale cached OGA values so recomputeCompositeRanking recomputes them
      const cleared = prev.map(c => ({ ...c, ogaScore: undefined, ogaPercentile: undefined }));
      return recomputeCompositeRanking(cleared);
    });
  }, [rankingWeights, userSelectedNumbers, realFilteredHistory, stableOGAScores, ogaSpokeCount, monthEndCarryOverBiasEnabled, monthEndCarryOverWeightsForGeneration, monthEndCarryOverStrengthSettings.rankingWeight, selectedWindowPatterns, patternConstraintMode, patternBoostFactor, patternSumTolerance, activeScoringGenerationProfile]);

  function withinSumRange(candidate: CandidateSet): boolean {
    // Hook for sum filter if you enable it later
    return true;
  }

  const captureGenerationSessionCandidates = useCallback((nextCandidates: CandidateSet[]): CandidateSet[] => {
    if (!generationSessionActive) return nextCandidates;

    const existingKeys = buildGenerationSessionMainKeySet(generationSessionRows);
    const sessionResult = filterCandidatesForGenerationSession(nextCandidates, existingKeys);
    const capturedRows: KeptGeneratedCandidateRow[] = [];

    sessionResult.candidates.forEach((candidate, index) => {
      generationSessionSequenceRef.current += 1;
      const row = buildKeptGeneratedCandidateRow(
        candidate,
        generationSessionRows.length + index,
        `generation-session-${Date.now()}-${generationSessionSequenceRef.current}`,
      );
      if (row) capturedRows.push(row);
    });

    if (capturedRows.length > 0) {
      setGenerationSessionRows((current) => [...current, ...capturedRows]);
    }

    setTraceMaybe((traceLines) => [
      ...traceLines,
      `[TRACE] Generation session active: captured ${capturedRows.length} mains-unique candidate${capturedRows.length === 1 ? "" : "s"}; rejected duplicates ${sessionResult.duplicateRejects}; rejected invalid rows ${sessionResult.invalidRejects}; ledger now ${generationSessionRows.length + capturedRows.length}.`,
    ]);

    return sessionResult.candidates;
  }, [
    buildKeptGeneratedCandidateRow,
    generationSessionActive,
    generationSessionRows,
    setTraceMaybe,
  ]);

  const buildAutoExcludeUnselectedTraceLine = useCallback((label: string): string | null => {
    if (!autoExcludeUnselected) return null;
    const eligible = normalizedUserSelectedNumbersForGeneration;
    const insufficient = eligible.length < FULL_GENERATED_CANDIDATE_NUMBER_COUNT
      ? ` Warning: ${USER_SELECTION_GENERATION_BLOCK_MESSAGE}`
      : "";
    return `[TRACE] ${label}: Exclude unselected ON - eligible selected numbers=${eligible.length}${eligible.length ? ` [${eligible.join(", ")}]` : ""}; auto-excluded ${autoExcludedFromSelection.length} unselected numbers.${insufficient}`;
  }, [autoExcludeUnselected, autoExcludedFromSelection.length, normalizedUserSelectedNumbersForGeneration]);

  const buildAutoExcludeUnselectedBlockMessage = useCallback((): string | null => {
    if (!autoExcludeUnselected) return null;
    return normalizedUserSelectedNumbersForGeneration.length < FULL_GENERATED_CANDIDATE_NUMBER_COUNT
      ? USER_SELECTION_GENERATION_BLOCK_MESSAGE
      : null;
  }, [autoExcludeUnselected, normalizedUserSelectedNumbersForGeneration.length]);

  /**
   * Builds the generateCandidates argument bundle from the current settings. Both the main
   * Generate button and the Bucket Mix batch go through here so a batch run cannot silently
   * drift from what a manual run would produce; only the listed per-run values differ.
   */
  /** Knobs as the generator should see them, with the UI toggles folded in. Shared by every generation path. */
  const effectiveGenerationKnobs: Knobs = useMemo(() => ({
    ...knobs,
    enableEntropy: entropyEnabled,
    enableHamming: hammingEnabled,
    enableJaccard: jaccardEnabled,
    enableGPWF: gpwfEnabled,
    lambda: lambdaEnabled ? lambda : 0.0,
  }), [entropyEnabled, gpwfEnabled, hammingEnabled, jaccardEnabled, knobs, lambda, lambdaEnabled]);
  const effectiveGenerationThresholds = useMemo(() => ({
    entropyThreshold: entropyEnabled ? entropyThreshold : 0,
    hammingThreshold: hammingEnabled ? hammingThreshold : 0,
    jaccardThreshold: jaccardEnabled ? jaccardThreshold : 1,
  }), [entropyEnabled, entropyThreshold, hammingEnabled, hammingThreshold, jaccardEnabled, jaccardThreshold]);

  const buildGenerationWorkerArgs = (params: {
    num: number;
    knobs: Knobs;
    excludedNumbers: number[];
    entropyThreshold: number;
    hammingThreshold: number;
    jaccardThreshold: number;
    monthlyBucketOptions: Parameters<typeof serializeMonthlyBuckets>[0];
    monthEndCarryOverWeights: Record<number, number> | undefined;
    terminalShapeQuotaOptions: typeof terminalShapeQuotaOptions;
    terminalRunRuleOptions: typeof terminalRunRuleOptions;
  }): GenerateWorkerArgs => ({
    num: params.num,
    history: realFilteredHistory,
    knobs: params.knobs,
    excludedNumbers: params.excludedNumbers,
    selectedOddEvenRatios: selectedRatios,
    useTrickyRule,
    minOGAPercentile: 0,
    pastOGAScores: stableOGAScores as any,
    forcedNumbers: generationForcedNumbers,
    selectedNumbersForBoost: userSelectedNumbers,
    selectedBoostOptions: { enabled: selectedBoostEnabled, factor: selectedBoostFactor },
    entropyThreshold: params.entropyThreshold,
    hammingThreshold: params.hammingThreshold,
    jaccardThreshold: params.jaccardThreshold,
    lambda: lambdaEnabled ? lambda : 0.0,
    ratioOptions,
    minRecentMatches,
    recentMatchBias,
    repeatWindowSizeW,
    minFromRecentUnionM,
    trendMapEntries: allowedTrendRatios.length ? serializeTrendMap(activeTrendMap) : undefined,
    allowedTrendRatios: allowedTrendRatios.length ? allowedTrendRatios : undefined,
    sumFilter,
    patternOptions: {
      constraints: selectedWindowPatterns,
      mode: patternConstraintMode,
      boostFactor: patternBoostFactor,
      sumTolerance: patternSumTolerance,
    },
    ogaBiasOptions: ogaForecastBiasOptions,
    mainZeroOptions: mainDigitGenerationOptions.main0,
    mainFiveOptions: mainDigitGenerationOptions.main5,
    mainOneOptions: mainDigitGenerationOptions.main1,
    mainTwoOptions: mainDigitGenerationOptions.main2,
    mainThreeOptions: mainDigitGenerationOptions.main3,
    mainFourOptions: mainDigitGenerationOptions.main4,
    mainSixOptions: mainDigitGenerationOptions.main6,
    mainSevenOptions: mainDigitGenerationOptions.main7,
    mainEightOptions: mainDigitGenerationOptions.main8,
    mainNineOptions: mainDigitGenerationOptions.main9,
    mainDecadeBiases: mainDecadeGenerationBiases,
    mainGroupBiases: mainGroupGenerationBiases,
    digitWidthConstraint: {
      enabled: digitWidthConstraintTargets.enabled,
      singleDigitPercent: digitWidthConstraintTargets.singleDigitPercent,
      scope: digitWidthConstraintTargets.scope,
    },
    monthlyBucketOptions: serializeMonthlyBuckets(params.monthlyBucketOptions),
    attemptMultiplier,
    ogaSpokeCount,
    maxLastDrawMatches: maxLastDrawMatchesEnabled ? maxLastDrawMatchesValue : undefined,
    monthlyRepeatBiasWeights: monthlyRepeatBiasResult?.weights,
    monthEndCarryOverWeights: params.monthEndCarryOverWeights,
    scoringGenerationProfile: activeScoringGenerationProfile,
    d1TerminalMomentumProfile: d1TerminalMomentumGenerationProfile,
    latestNeighbourSupportOptions: {
      enabled: latestNeighbourSupportEnabled,
      exactCounts: latestNeighbourExactCounts,
      supportBoostFactor: latestNeighbourBoostEnabled && !latestNeighbourExactCounts ? 3 : 1,
      planningLastDrawOverride: planningDrawContext.isPlanningLastDraw,
      mode: latestNeighbourSupportMode,
      countScope: latestNeighbourProfileScope ?? "mains",
      profileQuotas: { enabled: latestNeighbourProfileQuotasActive },
    },
    strictDroughtQuotaOptions: strictDroughtQuotaGenerationOptions,
    empiricalDroughtQuotaOptions: empiricalDroughtQuotaGenerationOptions,
    droughtEvidenceGovernorProfile: activeDroughtEvidenceGovernorProfile,
    monthlyBucketTransitionGovernorProfile: activeMonthlyBucketTransitionGovernorProfile,
    repeatedTerminalDigitFamiliesOptions: repeatedTerminalFamiliesRule
      ? {
        enabled: true,
        mode: repeatedTerminalFamiliesRule.mode,
        count: repeatedTerminalFamiliesRule.count,
        scope: repeatedTerminalFamiliesRule.scope,
      }
      : undefined,
    terminalShapeQuotaOptions: params.terminalShapeQuotaOptions,
    terminalRunRuleOptions: params.terminalRunRuleOptions,
    selectedTerminalRule: selectedTerminalTemplate.rule,
    terminalDigitBoost,
    suppExcludedNumbers,
  });

  const handleGenerate = () => {
    generationStopRequestedRef.current = false;
    setIsGenerating(true);
    setTrace([]);

    const autoExcludeBlockMessage = buildAutoExcludeUnselectedBlockMessage();
    if (autoExcludeBlockMessage) {
      const autoExcludeTrace = buildAutoExcludeUnselectedTraceLine("Generation pre-flight");
      setCandidates([]);
      setRatioSummary(summarizeOddEvenRatios([], rwr45Enabled ? RWR45_CANDIDATE_COUNT : numCandidates, 0));
      setQuotaWarning(autoExcludeBlockMessage);
      setSelectedCandidateIdx(0);
      setTrace([
        ...buildGenerationActiveSetupTraceLines({
          label: "Generation pre-flight",
          mode: rwr45Enabled ? "rwr45" : "standard",
          requested: rwr45Enabled ? RWR45_CANDIDATE_COUNT : numCandidates,
          emitFullSnapshot: true,
        }),
        `[TRACE] ${autoExcludeBlockMessage}`,
        ...(autoExcludeTrace ? [autoExcludeTrace] : []),
      ]);
      generationStopRequestedRef.current = false;
      setIsGenerating(false);
      return;
    }

    if (generationPreflight.blockers.length > 0) {
      setCandidates([]);
      setQuotaWarning(generationPreflight.blockers.map((issue) => issue.message).join(" "));
      setRatioSummary(summarizeOddEvenRatios([], rwr45Enabled ? RWR45_CANDIDATE_COUNT : numCandidates, 0));
      setTrace(generationPreflightTrace(generationPreflight));
      setIsGenerating(false);
      return;
    }
    setTrace(generationPreflightTrace(generationPreflight));
    const generationSetup = buildSnapshot({ includePanelFavorites: true, includeDerivedPredictionEvidence: true });

    if (rwr45Enabled) {
      const t0 = performance.now();
      const rwr45MianExcl = getMianHardExclusions();
      const rwr45ExcludedNumbers = Array.from(new Set([...allExclusions, ...rwr45MianExcl])).sort((a, b) => a - b);
      setTraceMaybe((t) => [
        ...t,
        ...buildGenerationActiveSetupTraceLines({
          label: "Generation pre-flight",
          mode: "rwr45",
          requested: RWR45_CANDIDATE_COUNT,
          emitFullSnapshot: true,
        }),
      ]);
      const autoExcludeTrace = buildAutoExcludeUnselectedTraceLine("RwR45 / PNUaRW45");
      if (autoExcludeTrace) {
        setTraceMaybe((t) => [...t, autoExcludeTrace]);
      }
      if (rwr45MianExcl.length > 0) {
        setTraceMaybe((t) => [...t, `[TRACE] MiAN hard-exclude applied to RwR45: removed ${rwr45MianExcl.length} numbers from zero-count buckets`]);
      }
      if (generationForcedNumbers.length > 0) {
        setTraceMaybe((t) => [...t,
          `[TRACE] RwR45 forced generation numbers active: ${generationForcedNumbers.join(", ")} (trend selections ${trendSelectedNumbers.length}; latest ±1/±2 targets ${previousNeighbourConstraintNumbers.length}; hot/cold row selections ${hotColdForcedNumbers.length}; drought-break selections ${droughtBreakSelectedNumbers.length}; paste-weighted missing selections ${pasteWeightedForcedNumbers.length}; signal confluence ${signalConfluenceForcedNumbers.length})`
        ]);
      }
      if (latestNeighbourSupportEnabled) {
        setTraceMaybe((t) => [...t, `[TRACE] ${latestNeighbourSupportTraceLabel(latestNeighbourSupportMode)} is ON but RwR45/PNUaRW45 bypasses evidence filters; ${latestNeighbourSupportTraceLabel(latestNeighbourSupportMode)} was not applied to this random-coverage run.`]);
      }
      if (strictDroughtQuotaMode !== "off" || empiricalDroughtQuotaMode !== "off") {
        setTraceMaybe((t) => [...t, "[TRACE] Drought quota is ON but RwR45/PNUaRW45 bypasses evidence quotas; strict/empirical drought quotas were not applied to this random-coverage run."]);
      }
      if (activeDroughtEvidenceGovernorProfile) {
        setTraceMaybe((t) => [...t, `[TRACE] Drought Evidence Governor is ${droughtEvidenceGovernorMode} but RwR45/PNUaRW45 bypasses evidence weighting; drought governor weights were not applied to this random-coverage run.`]);
      }
      if (activeMonthlyBucketTransitionGovernorProfile) {
        setTraceMaybe((t) => [...t, `[TRACE] Monthly Bucket Transition Governor is ${monthlyBucketTransitionGovernorMode} but RwR45/PNUaRW45 bypasses evidence weighting; monthly transition weights were not applied to this random-coverage run.`]);
      }
      if (d1TerminalMomentumSgiEnabled) {
        setTraceMaybe((t) => [...t, "[TRACE] D1 Terminal Momentum SGI is ON but RwR45/PNUaRW45 bypasses evidence weighting; D1 SGI was not applied to this random-coverage run."]);
      }
      if (drawBucketPatternInfluenceEnabled) {
        setTraceMaybe((t) => [...t, "[TRACE] Draw Bucket Patterns influence is ON but RwR45/PNUaRW45 bypasses evidence weighting; leaderboard boost was not applied to this random-coverage run."]);
      }
      if (enableOGAForecastBias) {
        setTraceMaybe((t) => [...t, "[TRACE] OGA acceptance bias is ON but RwR45/PNUaRW45 bypasses this gate; selected OGA score bands were not applied."]);
      }
      if (repeatedTerminalFamiliesRule) {
        setTraceMaybe((t) => [...t, "[TRACE] Repeated Terminal Digit Families is ON but RwR45/PNUaRW45 uses its own random-coverage partition; repeated-family rule was not applied to this random-coverage run."]);
      }
      if (bucketCoveragePlannerEnabled) {
        setTraceMaybe((t) => [...t, "[TRACE] Bucket Coverage Planner is ON but RwR45/PNUaRW45 uses its own random-coverage partition; bucket coverage planning was not applied."]);
      }
      const rwrOptions = {
        terminalDigitBoost,
        forcedNumbers: generationForcedNumbers,
        excludedNumbers: rwr45ExcludedNumbers,
        oddEvenRatios: useTrickyRule ? [] : selectedRatios,
        oddEvenRatioOptions: ratioOptions,
        selectedTerminalRule: selectedTerminalTemplate.rule,
        debug: traceVerbose,
        monthlyAcceptanceNeeds: monthlyOriginEnabled && monthlyOriginProfile.currentBuckets && monthlyOriginCounts
          ? { constraints: maxMonthlyFrequencyConstraints(monthlyOriginCounts, monthlyConstructiveEnabled ? monthlyConstraintPayload?.constraints : null), buckets: monthlyOriginProfile.currentBuckets }
          : monthlyConstructiveEnabled && monthlyConstraintPayload
          ? {
            constraints: monthlyConstraintPayload.constraints,
            buckets: monthlyConstraintPayload.buckets,
          }
          : undefined,
      };
      const result = generateRwR45Candidates(Math.random, rwrOptions);
      let processedCandidates = recomputeCompositeRanking(annotateCandidatesWithPreviousNeighbourShape(
        [...result.candidates],
        previousNeighbourLatestDraw,
        // The cloud still comes from all eight of the previous draw; this counts the played six,
        // which is the line the user actually buys.
        "mains",
      ));
      if (monthlyOriginEnabled) {
        processedCandidates = processedCandidates.filter(candidate => matchesMonthlyOriginMix(monthlyOriginProfile, [...candidate.main, ...candidate.supp]));
        setTraceMaybe(lines => [...lines, `[TRACE] RwR45 Monthly Origin exact-mix check: ${processedCandidates.length}/${result.candidates.length} retained.`]);
      }
      const readinessFilterResult = applyConfiguredReadinessHardFilters(processedCandidates);
      processedCandidates = readinessFilterResult.candidates;
      const dt = Math.round(performance.now() - t0);
      processedCandidates = captureGenerationSessionCandidates(processedCandidates);
      const compositionBuckets = monthlyOriginEnabled ? monthlyOriginProfile.currentBuckets : monthlyConstructiveEnabled && monthlyConstraintPayload
        ? monthlyConstraintPayload.buckets : monthlyBucketSetsAlways ?? monthlyConstraintPayload?.buckets ?? null;
      const composition = captureRwR45Composition(processedCandidates, compositionBuckets,
        `${planningDrawContext.targetMonthLabel} before D${planningDrawContext.targetDrawOrdinal}; latest real draw ${mostRecentDrawDateLabel}`);
      setRwR45Composition(composition);
      recordPredictionCaptureOutput("generated", processedCandidates, attachGenerationExecution(generationSetup, "rwr45", rwrOptions, null));

      setCandidates(processedCandidates);
      const rwrRatioSummary = summarizeOddEvenRatios(
        processedCandidates,
        RWR45_CANDIDATE_COUNT,
        RWR45_CANDIDATE_COUNT,
        result.oddEvenQuotas,
      );
      const rwrRatioShortfalls = Object.entries(result.oddEvenQuotas ?? {})
        .map(([ratio, target]) => ({ ratio, missing: target - (rwrRatioSummary.acceptedRatios[ratio] ?? 0) }))
        .filter(({ missing }) => missing > 0);
      const rwrRatioWarning = result.error ?? (rwrRatioShortfalls.length
        ? `RwR45 odd/even quota shortfall after readiness/session post-filters: ${rwrRatioShortfalls.map(({ ratio, missing }) => `${ratio}:${missing}`).join(", ")}. Selected ratios were not relaxed.`
        : undefined);
      setRatioSummary(rwrRatioSummary);
      setQuotaWarning(rwrRatioWarning);
      setSelectedCandidateIdx(0);
      setTraceMaybe((t) => [
        ...t,
        ...(monthlyOriginEnabled ? ["[TRACE] RwR45 monthly constraint source: Monthly Bucket Origin Profile exact mix, merged with any enabled constructive Acceptance Needs. References to monthly Acceptance Needs below describe this shared bucket mechanism, not an automatic change to the user's Acceptance Needs switch."] : []),
        ...result.traceLines,
        ...generatedCompositionTrace(composition),
        ...(rwrRatioWarning ? [`[TRACE] ${rwrRatioWarning}`] : []),
        ...(result.oddEvenQuotas ? [`[TRACE] PNUaRW45 final odd/even allocation: ${Object.entries(result.oddEvenQuotas).map(([ratio, target]) => `${ratio} ${rwrRatioSummary.acceptedRatios[ratio] ?? 0}/${target}`).join(" · ")} (displayed/target).`] : [selectedTerminalTemplate.rule ? "[TRACE] PNUaRW45 no active odd/even ratios; selected terminal template remains enforced." : "[TRACE] PNUaRW45 no active odd/even ratios: original random-coverage construction used."]),
        ...(readinessHardFiltersActive || totalReadinessHardFilterRejects(readinessFilterResult.rejects) > 0 || readinessFilterResult.skipped.length > 0
          ? [
            `[TRACE] RwR45 / PNUaRW45: Rdy component hard filters ${readinessHardFilterSummary}; rejected IDM:${readinessFilterResult.rejects.idm} Conv:${readinessFilterResult.rejects.conv} OGA:${readinessFilterResult.rejects.oga}`,
            ...readinessFilterResult.skipped.map((message) => `[TRACE] RwR45 / PNUaRW45: ${message}`),
          ]
          : []),
        buildNeighbourAtlasCoverageTraceLine("RwR45 / PNUaRW45", processedCandidates),
        `[TRACE] RwR45 / PNUaRW45 completed: displayed ${processedCandidates.length} candidates in ${dt}ms.`,
        ...(survivorRankingBoostDescriptions(getSurvivorSelectionState().boosts).length
          ? [`[TRACE] RwR45 / PNUaRW45 ranking bonuses order displayed rows only: ${survivorRankingBoostDescriptions(getSurvivorSelectionState().boosts).join("; ")}. Random construction is unchanged; no overgen survivor slice.`] : []),
      ]);
      setIsGenerating(false);
      return;
    }

    const entropyThresholdEff = entropyEnabled ? entropyThreshold : 0;
    const hammingThresholdEff = hammingEnabled ? hammingThreshold : 0;
    const jaccardThresholdEff = jaccardEnabled ? jaccardThreshold : 1;

    const effectiveKnobsForGen: Knobs = effectiveGenerationKnobs;

    const monthEndCarryOverWeights = monthEndCarryOverBiasEnabled ? monthEndCarryOverWeightsForGeneration : undefined;
    const latestNeighbourMonthlyBuckets = monthlyBucketSetsAlways ?? monthlyConstraintPayload?.buckets ?? dgaLiveMonthlyBuckets;
    const activeMonthlyBucketOptions = monthlyCountsGate.open ? {
      // Monthly Origin replays a whole historical eight-number mix, so it fills all eight slots.
      // Everything else describes the six numbers played, with the counts acting as ceilings.
      fillScope: (monthlyOriginEnabled ? "draw" : "entry") as "draw" | "entry",
      constraints: monthlyCountsGate.counts,
      buckets: monthlyCountsGate.buckets,
      // Minimums are enforced; an unmeetable selection is reported by the generator instead.
      allowShortfall: false,
      boostPenalize: monthlyConstructiveEnabled ? monthlyConstraintPayload?.boostPenalize ?? false : false,
      selectedNumbersByBucket: monthlyConstructiveEnabled ? monthlyConstraintPayload?.selectedNumbersByBucket : undefined,
      selectedNumberBiasEnabled: monthlyConstructiveEnabled ? monthlyConstraintPayload?.selectedNumberBiasEnabled : false,
      bucketCoveragePlanner: {
        enabled: bucketCoveragePlannerEnabled,
        ignoredBucketKeys: bucketCoveragePlannerIgnoredBucketKeys,
        maxFullCoverage: BUCKET_COVERAGE_FULL_LIMIT,
        maxSampledCoverage: BUCKET_COVERAGE_SAMPLED_LIMIT,
      },
    } : undefined;
    const monthlyBucketOptions = activeMonthlyBucketOptions ? activeMonthlyBucketOptions : latestNeighbourSupportEnabled ? {
      constraints: zeroMonthlyFrequencyConstraints(),
      buckets: latestNeighbourMonthlyBuckets,
      // Minimums are enforced; an unmeetable selection is reported by the generator instead.
      allowShortfall: false,
      boostPenalize: false,
    } : undefined;

    // Over-generate: request a larger pool so post-generation filters (MiAN, monthly, prize, OGA)
    // have more candidates to work with. Controlled by user-configurable overgenFactor.
    const poolSize = numCandidates * Math.max(1, overgenFactor);
    setTraceMaybe((t) => [
      ...t,
      ...buildGenerationActiveSetupTraceLines({
        label: "Generation pre-flight",
        mode: "standard",
        requested: numCandidates,
        poolSize,
        overgen: overgenFactor,
        attemptBudget: poolSize * attemptMultiplier,
        emitFullSnapshot: true,
      }),
    ]);

    // MiAN hard exclusions: exclude numbers from zero-count MiAN buckets
    const mianExcl = getMianHardExclusions();
    const excludedWithMiAN = mianExcl.length > 0
      ? Array.from(new Set([...generationExcludedNumbers, ...mianExcl]))
      : generationExcludedNumbers;
    if (mianExcl.length > 0) {
      setTraceMaybe((t) => [...t, `[TRACE] MiAN hard-exclude: removed ${mianExcl.length} numbers from zero-count buckets`]);
    }
    if (mainConstraintAutoExclusions.shouldApply && mainConstraintAutoExclusions.excludedNumbers.length > 0) {
      setTraceMaybe((t) => [...t,
        `[TRACE] Generation bucket auto-exclude: enabled maxima sum=${mainConstraintAutoExclusions.totalSelectedMax} (>8); excluded ${mainConstraintAutoExclusions.excludedNumbers.length} numbers from zero/off buckets${mainConstraintAutoExcludedLabel ? ` [${mainConstraintAutoExcludedLabel}]` : ""}`
      ]);
    }
    if (activeMainDigitBoostSummary) {
      setTraceMaybe((t) => [...t, `[TRACE] Ending-digit soft boosts active: ${activeMainDigitBoostSummary} (1-digit/2-digit values are sampling weights only; Max caps are reported under active filters and candidate rules; affects main + supp picks)`]);
    }
    if (drawBucketPatternInfluenceTrace) {
      setTraceMaybe((t) => [...t, drawBucketPatternInfluenceTrace]);
    }
    if (activeMainDecadeBiasSummary) {
      setTraceMaybe((t) => [...t, `[TRACE] Digit decade bias active: ${activeMainDecadeBiasSummary} (positive = boost, negative = punish; affects main + supp picks)`]);
    }
    if (digitWidthConstraintTargets.enabled) {
      setTraceMaybe((t) => [...t,
        `[TRACE] Digit-width share active: ${digitWidthConstraintTargets.singleDigitPercent}% single-digit / ${digitWidthConstraintTargets.twoDigitPercent}% two-digit | ${formatDigitWidthScopeLabel(digitWidthConstraintTargets.scope)} | strict target ${digitWidthConstraintTargets.singleDigitCount} single-digit + ${digitWidthConstraintTargets.twoDigitCount} two-digit`
      ]);
    }
    if (allowedTrendRatios.length > 0) {
      setTraceMaybe((t) => [...t,
        `[TRACE] Trend ratio filter active: ${allowedTrendRatios.join(", ")} (trend-ratio filter active; U/D/F over mains + supps; lookback=${trendLookback}; threshold=${trendThreshold}; historical coverage=${trendRatioCoveragePercent.toFixed(2)}%)`
      ]);
    }
    if (monthEndCarryOverBiasEnabled) {
      setTraceMaybe((t) => [...t,
        `[TRACE] Month-end carry-over bias active: ${monthEndCarryOverStrengthSettings.label} strength; ${monthEndCarryOverWeighting.targetMonthLabel} (${monthEndCarryOverWeighting.drawsSoFarThisMonth} draw${monthEndCarryOverWeighting.drawsSoFarThisMonth === 1 ? "" : "s"} so far) ← ${monthEndCarryOverWeighting.sourceMonthLabel ?? "no previous month"}; sources undrawn=${monthEndCarryOverIncludeMonthEndUndrawn ? "on" : "off"} boundary=${monthEndCarryOverIncludeBoundaryRepeats ? "on" : "off"}; active pool ${monthEndCarryOverWeighting.activeNumbers.length}${monthEndCarryOverPoolBreakdown ? ` (${monthEndCarryOverPoolBreakdown})` : ""}${selectedCarryOverBoostSummary ? ` | selected boost ${selectedCarryOverBoostSummary} ×${selectedCarryOverBoostFactor}` : ""}${monthEndCarryOverTopWeightSummary ? ` | active weights ${monthEndCarryOverTopWeightSummary}` : ""}`
      ]);
    }
    if (generationForcedNumbers.length > 0) {
      setTraceMaybe((t) => [...t,
        `[TRACE] Forced generation numbers active: ${generationForcedNumbers.join(", ")} (trend selections ${trendSelectedNumbers.length}; latest ±1/±2 targets ${previousNeighbourConstraintNumbers.length}; hot/cold row selections ${hotColdForcedNumbers.length}; drought-break selections ${droughtBreakSelectedNumbers.length}; paste-weighted missing selections ${pasteWeightedForcedNumbers.length}; signal confluence ${signalConfluenceForcedNumbers.length})`
      ]);
    }
    const autoExcludeTrace = buildAutoExcludeUnselectedTraceLine("Generation");
    if (autoExcludeTrace) {
      setTraceMaybe((t) => [...t, autoExcludeTrace]);
    }
    const strictDroughtTrace = strictDroughtQuotaTraceLine("Generation");
    if (strictDroughtTrace) {
      setTraceMaybe((t) => [...t, strictDroughtTrace]);
    }
    const empiricalDroughtTrace = empiricalDroughtQuotaTraceLine("Generation");
    if (empiricalDroughtTrace) {
      setTraceMaybe((t) => [...t, empiricalDroughtTrace]);
    }
    const latestNeighbourStageMatchTrace = buildLatestNeighbourStageMatchCompatibilityLine(
      Array.from(new Set([...excludedWithMiAN, ...sde1Exclusions, ...hc3Exclusions])).sort((a, b) => a - b),
    );
    if (latestNeighbourStageMatchTrace) {
      setTraceMaybe((t) => [...t, latestNeighbourStageMatchTrace]);
    }

    const t0 = performance.now();

    // Build worker-serializable args
    const workerArgs: GenerateWorkerArgs = buildGenerationWorkerArgs({
      num: poolSize,
      knobs: effectiveKnobsForGen,
      excludedNumbers: excludedWithMiAN,
      entropyThreshold: entropyThresholdEff,
      hammingThreshold: hammingThresholdEff,
      jaccardThreshold: jaccardThresholdEff,
      monthlyBucketOptions,
      monthEndCarryOverWeights,
      terminalShapeQuotaOptions,
      terminalRunRuleOptions,
    });

    workerArgs.randomSeed = crypto.getRandomValues(new Uint32Array(1))[0];
    const executionSetup = attachGenerationExecution(generationSetup, "standard", workerArgs, workerArgs.randomSeed);

    // Trace callback: appends messages as they arrive from the worker
    const onTrace = (msg: string) => setTraceMaybe((t) => [...t, msg]);

    // MRB trace
    if (mrbEnabled && monthlyRepeatBiasResult) {
      const usedBudget = MRB_BUCKET_KEYS.reduce((s, k) => s + Math.max(0, (mrbBucketBoosts[k] ?? 1) - 1), 0);
      const activeEntries = MRB_BUCKET_KEYS
        .filter((k) => (mrbBucketBoosts[k] ?? 1) > 1 && monthlyRepeatBiasResult.bucketNums[k].length > 0)
        .map((k) => `${MRB_BUCKET_LABELS[k]}(n=${monthlyRepeatBiasResult.bucketNums[k].length})×${mrbBucketBoosts[k].toFixed(1)}`)
        .join(" ");
      setTraceMaybe((t) => [...t,
        `[TRACE] MRB active: budget ${usedBudget.toFixed(1)}/${MRB_BUDGET} | supp:${mrbIncludeSupp ? "ON" : "OFF"} | draws-this-month:${monthlyRepeatBiasResult.drawsSoFarThisMonth} | ${activeEntries || "no active boosts"}`
      ]);
    }

    // Result callback: post-processing on main thread (fast)
    const onResult = (result: import("./generateCandidates").GenerateCandidatesResult) => {
      const stoppedByUser = generationStopRequestedRef.current;
      const monthlyTrace = buildMonthlyTrace();
      setTraceMaybe((t) => [
        ...t,
        `[TRACE] Monthly acceptance toggle: ${monthlyConstraintPayload ? "ON" : "OFF"} (constructive fill: ${monthlyConstructiveEnabled ? "ON" : "OFF"})`,
      ]);
      if (monthlyTrace) {
        setTraceMaybe((t) => [...t, `[TRACE] ${monthlyTrace}`]);
      }

      let processedCandidates = annotateCandidatesWithPreviousNeighbourShape(
        [...result.candidates],
        previousNeighbourLatestDraw,
        // The cloud still comes from all eight of the previous draw; this counts the played six,
        // which is the line the user actually buys.
        "mains",
      );
      let monthlyRejects = 0;
      if (monthlyConstraintPayload || monthlyOriginEnabled) {
        processedCandidates = processedCandidates.filter((c) => {
          const ok = meetsMonthlyConstraints(c);
          if (!ok) monthlyRejects += 1;
          return ok;
        });
      }
      let acceptanceNeedsRejects = 0;
      const mianBuckets = monthlyBucketSetsAlways ?? monthlyConstraintPayload?.buckets ?? null;
      if (acceptanceNeedsEnabled) {
        if (!mianBuckets) {
          setTraceMaybe((t) => [...t, `[TRACE] ⚠️ MiAN enabled but no monthly bucket data available — filter skipped. Open Monthly Draws Summary panel to populate bucket data.`]);
        } else {
          const beforeMiAN = processedCandidates.length;
          processedCandidates = processedCandidates.filter((c) => {
            const ok = meetsAcceptanceNeeds(c);
            if (!ok) acceptanceNeedsRejects += 1;
            return ok;
          });
          const ac = effectiveMianCounts;
          const mianTotal = ac.undrawn + ac.times1 + ac.times2 + ac.times3 + ac.times4 + ac.times5 + ac.times6 + ac.times7 + ac.times8;
          if (mianTotal > 8) {
            setTraceMaybe((t) => [...t, `[TRACE] ⚠️ MiAN impossible: requirements sum to ${mianTotal} but a candidate only has 8 main numbers — reduce counts so they total ≤ 8`]);
          }
          setTraceMaybe((t) => [...t, `[TRACE] MiAN required: 0x≥${ac.undrawn} 1x≥${ac.times1} 2x≥${ac.times2} 3x≥${ac.times3} 4x≥${ac.times4} 5x≥${ac.times5} 6x≥${ac.times6} 7x≥${ac.times7} 8x+≥${ac.times8} | rejected ${acceptanceNeedsRejects} of ${beforeMiAN} candidates${acceptanceNeedsHardExclude ? " (hard-exclude ON)" : ""}`]);
        }
      }
      // Score candidates (OGA, selHits, composite) but WITHOUT prize-based sorting.
      // Prize ranking must not influence which candidates survive the pool slice,
      // otherwise Manual Prize Check numbers would change the final candidate set.
      processedCandidates = recomputeCompositeRanking(processedCandidates);
      const readinessFilterResult = applyConfiguredReadinessHardFilters(processedCandidates);
      processedCandidates = readinessFilterResult.candidates;
      emitReadinessHardFilterTrace("Generation", readinessFilterResult);
      const prizeRejects = 0;
      let capRejects = 0;
      if (knobs.enableOGA && typeof knobs.octagonal_top === "number" && processedCandidates.length > 0) {
        const cap = Math.max(1, Math.floor(knobs.octagonal_top));
        const before = processedCandidates.length;
        processedCandidates = applyOctagonalPostProcess(
          processedCandidates,
          realFilteredHistory.length ? realFilteredHistory : realHistory,
          cap,
          ogaSpokeCount
        );
        capRejects = before - processedCandidates.length;
        processedCandidates = recomputeCompositeRanking(processedCandidates);
      }
      processedCandidates = processedCandidates.filter(withinSumRange);

      // Slice over-generated pool down to the requested count.
      // Sort by composite score ONLY (prize-agnostic) so Manual Prize Check
      // does not influence which candidates are kept.
      const poolBeforeSlice = processedCandidates.length;
      let finalRatioTargets = result.ratioSummary.targetRatios;
      let finalRatioQuotaWarning: string | undefined;
      if (terminalRunRuleEnabled) {
        if (generationSessionActive) processedCandidates = filterCandidatesForGenerationSession(processedCandidates, buildGenerationSessionMainKeySet(generationSessionRows)).candidates;
        processedCandidates.sort(compareFinalSurvivorCandidates);
        const allocation = applyTerminalRunCompositionQuotas(processedCandidates, numCandidates, useTrickyRule ? [] : selectedRatios, ratioOptions, terminalShapeQuotaOptions, terminalRunRuleOptions);
        processedCandidates = allocation.candidates;
        finalRatioTargets = Object.keys(allocation.ratioQuotas).length ? allocation.ratioQuotas : undefined;
        finalRatioQuotaWarning = allocation.warning;
        setTraceMaybe((lines) => [...lines, `[TRACE] Final terminal run composition: ${processedCandidates.length}/${numCandidates}; assigned runs ${Object.entries(allocation.runQuotas).map(([run, count]) => `${run}=${allocation.runCounts[run] ?? 0}/${count}`).join(", ") || "require all"}; odd/even ${JSON.stringify(allocation.ratioCounts)}; shapes ${JSON.stringify(allocation.shapeCounts)}. ${allocation.warning ?? "All selected allocations fulfilled; each candidate counted once."}`]);
      } else if (terminalShapeQuotaEnabled) {
        if (generationSessionActive) {
          processedCandidates = filterCandidatesForGenerationSession(processedCandidates, buildGenerationSessionMainKeySet(generationSessionRows)).candidates;
        }
        processedCandidates.sort(compareFinalSurvivorCandidates);
        const allocation = applyCompositionQuotas(processedCandidates, numCandidates, useTrickyRule ? [] : selectedRatios, ratioOptions, terminalShapeQuotaOptions);
        processedCandidates = allocation.candidates;
        finalRatioTargets = Object.keys(allocation.ratioQuotas).length ? allocation.ratioQuotas : undefined;
        finalRatioQuotaWarning = allocation.warning;
        setTraceMaybe((lines) => [...lines, `[TRACE] Final composition quotas: ${processedCandidates.length}/${numCandidates}; terminal shapes ${Object.entries(allocation.shapeQuotas).map(([shape, count]) => `${shape}=${allocation.shapeCounts[shape] ?? 0}/${count}`).join(", ")}. ${allocation.warning ?? "Both selected allocations fulfilled."}`]);
      } else if (processedCandidates.length > numCandidates) {
        processedCandidates.sort(compareFinalSurvivorCandidates);
        if (selectedRatios.length > 0) {
          const quotaResult = applyOddEvenRatioQuotas(processedCandidates, numCandidates, selectedRatios, ratioOptions);
          processedCandidates = quotaResult.candidates;
          finalRatioTargets = quotaResult.quotas;
          if (Object.keys(quotaResult.shortfalls).length > 0) {
            finalRatioQuotaWarning = `Final odd/even ratio quotas short by ${Object.entries(quotaResult.shortfalls).map(([ratio, missing]) => `${ratio}:${missing}`).join(", ")} after post-filters. Increase over-generation or loosen filters to preserve the selected percentage split.`;
          }
        } else {
          processedCandidates = processedCandidates.slice(0, numCandidates);
        }
      }

      // Now apply final ranking with prize labels for display
      processedCandidates = recomputeCompositeRanking(processedCandidates);
      processedCandidates = captureGenerationSessionCandidates(processedCandidates);
      recordPredictionCaptureOutput("generated", processedCandidates, executionSetup);
      const finalRatioSummary = summarizeOddEvenRatios(
        processedCandidates,
        numCandidates,
        result.ratioSummary.totalAttempts,
        finalRatioTargets
      );
      const finalQuotaWarning = [result.quotaWarning, finalRatioQuotaWarning].filter(Boolean).join(" ");

      setCandidates(processedCandidates);
      setRatioSummary(finalRatioSummary);
      setQuotaWarning(finalQuotaWarning || undefined);
      setSelectedCandidateIdx(0);

      const dt = Math.round(performance.now() - t0);
      const st = result.rejectionStats;
      setTraceMaybe((t) => [
        ...t,
        ...(stoppedByUser
          ? [`[TRACE] ⏹ Generation stopped by user: using latest accepted partial pool (${result.candidates.length}/${poolSize} generated before post-filters; attempts ${st.totalAttempts}).`]
          : []),
        ...formatGenerationTraceLines({
          label: stoppedByUser ? "Stopped generation" : "Generation",
          requested: numCandidates,
          poolSize,
          overgenFactor,
          filteredCount: poolBeforeSlice,
          kept: processedCandidates.length,
          budget: poolSize * attemptMultiplier,
          elapsedMs: dt,
          stats: st,
          monthlyRejects,
          prizeRejects,
          capRejects,
          readinessRejects: totalReadinessHardFilterRejects(readinessFilterResult.rejects),
        }),
        buildSurvivorSelectionTrace(
          stoppedByUser ? "Stopped generation" : "Generation",
          poolBeforeSlice,
          processedCandidates.length,
          numCandidates
        ),
        buildNeighbourAtlasCoverageTraceLine(
          stoppedByUser ? "Stopped generation" : "Generation",
          processedCandidates,
        ),
      ]);

      generationStopRequestedRef.current = false;
      setIsGenerating(false);
    };

    const onError = (err: string) => {
      setTraceMaybe((t) => [...t, `[TRACE] ❌ Generation failed: ${err}`]);
      generationStopRequestedRef.current = false;
      setIsGenerating(false);
    };

    // Dispatch to Web Worker (or fallback to async main-thread)
    runGenerate(workerArgs, onTrace, onResult, onError);
  };

  const handleStopGenerate = () => {
    if (!isGenerating) return;
    generationStopRequestedRef.current = true;
    const stopped = cancelGenerate();
    if (!stopped.cancelled) return;
    if (!stopped.hadPartial) {
      setTraceMaybe((t) => [
        ...t,
        "[TRACE] ⏹ Generation stopped by user before any accepted partial candidates were available.",
      ]);
      generationStopRequestedRef.current = false;
      setIsGenerating(false);
    }
  };

  /**
   * Shared post-generation pipeline for the batch paths: monthly/MiAN/readiness/OGA filters,
   * composition quotas and the trace lines. Used by both the synchronous `runBatch` and the
   * worker-driven bucket mix batch so the two produce identical output for identical input.
   */
  const finishBatchGeneration = (
    result: GenerateCandidatesResult,
    target: number,
    traceLabel: string,
    ctx: {
      monthlyOverride: { constraints: MonthlyFrequencyConstraints; buckets: MonthlyBucketSets } | null;
      overrideMianCounts: MonthlyFrequencyConstraints | null;
      startedAt: number;
    },
  ) => {
      let processed = recomputeCompositeRanking(annotateCandidatesWithPreviousNeighbourShape(
        [...result.candidates],
        previousNeighbourLatestDraw,
        // The cloud still comes from all eight of the previous draw; this counts the played six,
        // which is the line the user actually buys.
        "mains",
      ));
      let monthlyRejects = 0;
      const activeMonthlyOverride = ctx.monthlyOverride;
      if (activeMonthlyOverride) {
        processed = processed.filter((c) => {
          const nums = [...c.main, ...c.supp];
          const ok = meetsMonthlyBucketCounts(nums, activeMonthlyOverride.buckets, activeMonthlyOverride.constraints)
            && (!monthlyOriginEnabled || matchesMonthlyOriginMix(monthlyOriginProfile, nums));
          if (!ok) monthlyRejects += 1;
          return ok;
        });
      } else if (monthlyConstraintPayload || monthlyOriginEnabled) {
        processed = processed.filter((c) => {
          const ok = meetsMonthlyConstraints(c);
          if (!ok) monthlyRejects += 1;
          return ok;
        });
      }
      let acceptanceNeedsRejects2 = 0;
      const mianBuckets2 = activeMonthlyOverride?.buckets ?? monthlyBucketSetsAlways ?? monthlyConstraintPayload?.buckets ?? null;
      if (acceptanceNeedsEnabled) {
        if (!mianBuckets2) {
          setTraceMaybe((t) => [...t, `[TRACE] ⚠️ MiAN enabled but no monthly bucket data available — filter skipped. Open Monthly Draws Summary panel to populate bucket data.`]);
        } else {
          const beforeMiAN2 = processed.length;
          processed = processed.filter((c) => {
            const ok = ctx.overrideMianCounts
              ? meetsMonthlyBucketCounts([...c.main, ...c.supp], mianBuckets2, ctx.overrideMianCounts)
              : meetsAcceptanceNeeds(c);
            if (!ok) acceptanceNeedsRejects2 += 1;
            return ok;
          });
          const ac = ctx.overrideMianCounts ?? effectiveMianCounts;
          const mianTotal2 = ac.undrawn + ac.times1 + ac.times2 + ac.times3 + ac.times4 + ac.times5 + ac.times6 + ac.times7 + ac.times8;
          if (mianTotal2 > 8) {
            setTraceMaybe((t) => [...t, `[TRACE] ⚠️ MiAN impossible: requirements sum to ${mianTotal2} but a candidate only has 8 main numbers — reduce counts so they total ≤ 8`]);
          }
          setTraceMaybe((t) => [...t, `[TRACE] MiAN required: 0x≥${ac.undrawn} 1x≥${ac.times1} 2x≥${ac.times2} 3x≥${ac.times3} 4x≥${ac.times4} 5x≥${ac.times5} 6x≥${ac.times6} 7x≥${ac.times7} 8x+≥${ac.times8} | rejected ${acceptanceNeedsRejects2} of ${beforeMiAN2} candidates${acceptanceNeedsHardExclude ? " (hard-exclude ON)" : ""}`]);
        }
      }
      const readinessFilterResult = applyConfiguredReadinessHardFilters(processed);
      processed = readinessFilterResult.candidates;
      emitReadinessHardFilterTrace(traceLabel, readinessFilterResult);
      processed = processed.filter(withinSumRange);

      const prizeRejects = 0;

      let capRejects = 0;
      if (knobs.enableOGA && typeof knobs.octagonal_top === "number" && processed.length > 0) {
        const cap = Math.max(1, Math.floor(knobs.octagonal_top));
        const before = processed.length;
        processed = applyOctagonalPostProcess(
          processed,
          realFilteredHistory.length ? realFilteredHistory : realHistory,
          cap,
          ogaSpokeCount
        );
        capRejects = before - processed.length;
        processed = recomputeCompositeRanking(processed);
      }
      const poolBeforeSlice = processed.length;
      if (terminalRunRuleEnabled) {
        processed.sort(compareFinalSurvivorCandidates);
        const allocation = applyTerminalRunCompositionQuotas(processed, target, useTrickyRule ? [] : selectedRatios, ratioOptions, terminalShapeQuotaOptions, terminalRunRuleOptions);
        processed = allocation.candidates;
        setTraceMaybe((lines) => [...lines, `[TRACE] ${traceLabel} final terminal run composition: ${processed.length}/${target}; ${Object.entries(allocation.runQuotas).map(([run, count]) => `${run}=${allocation.runCounts[run] ?? 0}/${count}`).join(", ") || "require all"}. ${allocation.warning ?? "All selected allocations fulfilled."}`]);
      } else if (terminalShapeQuotaEnabled) {
        processed.sort(compareFinalSurvivorCandidates);
        const allocation = applyCompositionQuotas(processed, target, useTrickyRule ? [] : selectedRatios, ratioOptions, terminalShapeQuotaOptions);
        processed = allocation.candidates;
        setTraceMaybe((lines) => [...lines, `[TRACE] ${traceLabel} final composition quotas: ${processed.length}/${target}; ${Object.entries(allocation.shapeQuotas).map(([shape, count]) => `${shape}=${allocation.shapeCounts[shape] ?? 0}/${count}`).join(", ")}. ${allocation.warning ?? "Both selected allocations fulfilled."}`]);
      } else if (processed.length > target) {
        processed.sort(compareFinalSurvivorCandidates);
        if (selectedRatios.length > 0) {
          const quotaResult = applyOddEvenRatioQuotas(processed, target, selectedRatios, ratioOptions);
          processed = quotaResult.candidates;
          if (Object.keys(quotaResult.shortfalls).length > 0) {
            setTraceMaybe((t) => [...t, `[TRACE] ${traceLabel}: odd/even quota shortfall after post-filters ${Object.entries(quotaResult.shortfalls).map(([ratio, missing]) => `${ratio}:${missing}`).join(", ")}`]);
          }
        } else {
          processed = processed.slice(0, target);
        }
      }

      const freq = new Map<number, number>();
      processed.forEach((c) => {
        [...c.main, ...c.supp].forEach((n) => freq.set(n, (freq.get(n) || 0) + 1));
      });
      const freqArr: Array<{ n: number; count: number }> = Array.from(freq.entries())
        .sort((a, b) => b[1] - a[1] || a[0] - b[0])
        .slice(0, 8)
        .map(([n, count]) => ({ n, count }));

      const dt = Math.round(performance.now() - ctx.startedAt);
      const st = result.rejectionStats;
      setTraceMaybe((t) => [
        ...t,
        ...formatGenerationTraceLines({
          label: traceLabel,
          requested: target,
          kept: processed.length,
          elapsedMs: dt,
          stats: st,
          monthlyRejects,
          prizeRejects,
          capRejects,
          readinessRejects: totalReadinessHardFilterRejects(readinessFilterResult.rejects),
        }),
        buildSurvivorSelectionTrace(traceLabel, poolBeforeSlice, processed.length, target),
      ]);

      return { processed, prizeRejects, capRejects, freqArr, dt, st };
  };

  const runBatch = (
    target: number,
    traceLabel: string,
    options: {
      emitPreflight?: boolean;
      /**
       * Per-run monthly bucket requirement. Used by the Bucket Mix batch so every mix can run
       * inside one click: React state cannot be re-read between loop iterations, so the mix is
       * passed in explicitly instead of round-tripping through Acceptance Needs.
       */
      monthlyOverride?: { constraints: MonthlyFrequencyConstraints; buckets: MonthlyBucketSets } | null;
      /** Candidates to ask the generator for, when a larger pool is needed to survive post-filters. */
      poolTarget?: number;
    } = {},
  ) => {
    if ((monthlyOriginEnabled || latestNeighbourExactCounts) && generationPreflight.blockers.length) {
      setTraceMaybe(lines => [...lines, ...generationPreflightTrace(generationPreflight)]);
      setQuotaWarning(generationPreflight.blockers.map(issue => issue.message).join(" "));
      throw new Error(latestNeighbourExactCounts ? "Generation blocked by the conflicts listed in Trace." : "Monthly origin experiment blocked by the conflicts listed in Trace.");
    }
    const emitPreflight = options.emitPreflight ?? true;
    const monthlyOverride = options.monthlyOverride ?? null;
    // With MiAN on and constructive fill on, the manual flow mirrors the applied mix into the
    // MiAN counts, so the override must do the same for the batch to match it.
    const overrideMianCounts = monthlyOverride && acceptanceNeedsEnabled && monthlyConstructiveEnabled
      ? monthlyOverride.constraints
      : null;
    const entropyThresholdEff = entropyEnabled ? entropyThreshold : 0;
    const hammingThresholdEff = hammingEnabled ? hammingThreshold : 0;
    const jaccardThresholdEff = jaccardEnabled ? jaccardThreshold : 1;

    const effectiveKnobsForGen: Knobs = effectiveGenerationKnobs;

    const monthEndCarryOverWeights = monthEndCarryOverBiasEnabled ? monthEndCarryOverWeightsForGeneration : undefined;
    const latestNeighbourMonthlyBuckets = monthlyBucketSetsAlways ?? monthlyConstraintPayload?.buckets ?? dgaLiveMonthlyBuckets;
    const overrideMonthlyBucketOptions = monthlyOverride ? {
      fillScope: "entry" as const,
      constraints: monthlyOverride.constraints,
      buckets: monthlyOverride.buckets,
      // Minimums are enforced; an unmeetable selection is reported by the generator instead.
      allowShortfall: false,
      boostPenalize: false,
      bucketCoveragePlanner: {
        enabled: bucketCoveragePlannerEnabled,
        ignoredBucketKeys: bucketCoveragePlannerIgnoredBucketKeys,
        maxFullCoverage: BUCKET_COVERAGE_FULL_LIMIT,
        maxSampledCoverage: BUCKET_COVERAGE_SAMPLED_LIMIT,
      },
    } : null;
    const activeMonthlyBucketOptions = overrideMonthlyBucketOptions ?? (monthlyCountsGate.open ? {
      // Monthly Origin replays a whole historical eight-number mix, so it fills all eight slots.
      // Everything else describes the six numbers played, with the counts acting as ceilings.
      fillScope: (monthlyOriginEnabled ? "draw" : "entry") as "draw" | "entry",
      constraints: monthlyCountsGate.counts,
      buckets: monthlyCountsGate.buckets,
      // Minimums are enforced; an unmeetable selection is reported by the generator instead.
      allowShortfall: false,
      boostPenalize: monthlyConstructiveEnabled ? monthlyConstraintPayload?.boostPenalize ?? false : false,
      selectedNumbersByBucket: monthlyConstructiveEnabled ? monthlyConstraintPayload?.selectedNumbersByBucket : undefined,
      selectedNumberBiasEnabled: monthlyConstructiveEnabled ? monthlyConstraintPayload?.selectedNumberBiasEnabled : false,
      bucketCoveragePlanner: {
        enabled: bucketCoveragePlannerEnabled,
        ignoredBucketKeys: bucketCoveragePlannerIgnoredBucketKeys,
        maxFullCoverage: BUCKET_COVERAGE_FULL_LIMIT,
        maxSampledCoverage: BUCKET_COVERAGE_SAMPLED_LIMIT,
      },
    } : undefined);
    const monthlyBucketOptions = activeMonthlyBucketOptions ? activeMonthlyBucketOptions : latestNeighbourSupportEnabled ? {
      constraints: zeroMonthlyFrequencyConstraints(),
      buckets: latestNeighbourMonthlyBuckets,
      // Minimums are enforced; an unmeetable selection is reported by the generator instead.
      allowShortfall: false,
      boostPenalize: false,
    } : undefined;

    if (emitPreflight) {
      setTraceMaybe((t) => [
        ...t,
        ...buildGenerationActiveSetupTraceLines({
          label: `${traceLabel} pre-flight`,
          mode: "batch",
          requested: target,
          emitFullSnapshot: false,
        }),
      ]);
    }

    // MiAN hard exclusions for batch
    const mianExclBatch = getMianHardExclusions(
      overrideMianCounts ?? undefined,
      monthlyOverride?.buckets,
    );
    const excludedWithMiANBatch = mianExclBatch.length > 0
      ? Array.from(new Set([...generationExcludedNumbers, ...mianExclBatch]))
      : generationExcludedNumbers;
    if (mianExclBatch.length > 0) {
      setTraceMaybe((t) => [...t, `[TRACE] MiAN hard-exclude: removed ${mianExclBatch.length} numbers from zero-count buckets`]);
    }
    if (mainConstraintAutoExclusions.shouldApply && mainConstraintAutoExclusions.excludedNumbers.length > 0) {
      setTraceMaybe((t) => [...t,
        `[TRACE] Generation bucket auto-exclude: enabled maxima sum=${mainConstraintAutoExclusions.totalSelectedMax} (>8); excluded ${mainConstraintAutoExclusions.excludedNumbers.length} numbers from zero/off buckets${mainConstraintAutoExcludedLabel ? ` [${mainConstraintAutoExcludedLabel}]` : ""}`
      ]);
    }
    if (activeMainDigitBoostSummary) {
      setTraceMaybe((t) => [...t, `[TRACE] Ending-digit soft boosts active: ${activeMainDigitBoostSummary} (1-digit/2-digit values are sampling weights only; Max caps are reported under active filters and candidate rules; affects main + supp picks)`]);
    }
    if (activeMainDecadeBiasSummary) {
      setTraceMaybe((t) => [...t, `[TRACE] Digit decade bias active: ${activeMainDecadeBiasSummary} (positive = boost, negative = punish; affects main + supp picks)`]);
    }
    if (digitWidthConstraintTargets.enabled) {
      setTraceMaybe((t) => [...t,
        `[TRACE] Digit-width share active: ${digitWidthConstraintTargets.singleDigitPercent}% single-digit / ${digitWidthConstraintTargets.twoDigitPercent}% two-digit | ${formatDigitWidthScopeLabel(digitWidthConstraintTargets.scope)} | strict target ${digitWidthConstraintTargets.singleDigitCount} single-digit + ${digitWidthConstraintTargets.twoDigitCount} two-digit`
      ]);
    }
    if (allowedTrendRatios.length > 0) {
      setTraceMaybe((t) => [...t,
        `[TRACE] ${traceLabel}: Trend ratio filter active: ${allowedTrendRatios.join(", ")} (trend-ratio filter active; U/D/F over mains + supps; lookback=${trendLookback}; threshold=${trendThreshold}; historical coverage=${trendRatioCoveragePercent.toFixed(2)}%)`
      ]);
    }
    if (monthEndCarryOverBiasEnabled) {
      setTraceMaybe((t) => [...t,
        `[TRACE] Month-end carry-over bias active: ${monthEndCarryOverStrengthSettings.label} strength; ${monthEndCarryOverWeighting.targetMonthLabel} (${monthEndCarryOverWeighting.drawsSoFarThisMonth} draw${monthEndCarryOverWeighting.drawsSoFarThisMonth === 1 ? "" : "s"} so far) ← ${monthEndCarryOverWeighting.sourceMonthLabel ?? "no previous month"}; sources undrawn=${monthEndCarryOverIncludeMonthEndUndrawn ? "on" : "off"} boundary=${monthEndCarryOverIncludeBoundaryRepeats ? "on" : "off"}; active pool ${monthEndCarryOverWeighting.activeNumbers.length}${monthEndCarryOverPoolBreakdown ? ` (${monthEndCarryOverPoolBreakdown})` : ""}${selectedCarryOverBoostSummary ? ` | selected boost ${selectedCarryOverBoostSummary} ×${selectedCarryOverBoostFactor}` : ""}${monthEndCarryOverTopWeightSummary ? ` | active weights ${monthEndCarryOverTopWeightSummary}` : ""}`
      ]);
    }
    if (generationForcedNumbers.length > 0) {
      setTraceMaybe((t) => [...t,
        `[TRACE] ${traceLabel}: forced generation numbers active ${generationForcedNumbers.join(", ")} (trend selections ${trendSelectedNumbers.length}; latest ±1/±2 targets ${previousNeighbourConstraintNumbers.length}; hot/cold row selections ${hotColdForcedNumbers.length}; drought-break selections ${droughtBreakSelectedNumbers.length}; paste-weighted missing selections ${pasteWeightedForcedNumbers.length}; signal confluence ${signalConfluenceForcedNumbers.length})`
      ]);
    }
    const autoExcludeTrace = buildAutoExcludeUnselectedTraceLine(traceLabel);
    if (autoExcludeTrace) {
      setTraceMaybe((t) => [...t, autoExcludeTrace]);
    }
    const strictDroughtTrace = strictDroughtQuotaTraceLine(traceLabel);
    if (strictDroughtTrace) {
      setTraceMaybe((t) => [...t, strictDroughtTrace]);
    }
    const empiricalDroughtTrace = empiricalDroughtQuotaTraceLine(traceLabel);
    if (empiricalDroughtTrace) {
      setTraceMaybe((t) => [...t, empiricalDroughtTrace]);
    }
    const latestNeighbourStageMatchTrace = buildLatestNeighbourStageMatchCompatibilityLine(
      Array.from(new Set([...excludedWithMiANBatch, ...sde1Exclusions, ...hc3Exclusions])).sort((a, b) => a - b),
    );
    if (latestNeighbourStageMatchTrace) {
      setTraceMaybe((t) => [...t, latestNeighbourStageMatchTrace]);
    }

    const t0 = performance.now();
    const result = generateCandidates(
      Math.max(target, options.poolTarget ?? target),
      realFilteredHistory,
      effectiveKnobsForGen,
      (msg: string) => setTraceMaybe((t) => [...t, msg]),
      excludedWithMiANBatch,
      selectedRatios,
      useTrickyRule,
      0,
      stableOGAScores as any,
      generationForcedNumbers,
      userSelectedNumbers,
      { enabled: selectedBoostEnabled, factor: selectedBoostFactor },
      entropyThresholdEff,
      hammingThresholdEff,
      jaccardThresholdEff,
      lambdaEnabled ? lambda : 0.0,
      ratioOptions,
      minRecentMatches,
      recentMatchBias,
      repeatWindowSizeW,
      minFromRecentUnionM,
      allowedTrendRatios.length ? activeTrendMap : undefined,
      allowedTrendRatios.length ? allowedTrendRatios : undefined,
      sumFilter,
      {
        constraints: selectedWindowPatterns,
        mode: patternConstraintMode,
        boostFactor: patternBoostFactor,
        sumTolerance: patternSumTolerance,
      },
      ogaForecastBiasOptions,
      undefined,
      mainDigitGenerationOptions.main0,
      mainDigitGenerationOptions.main5,
      mainDigitGenerationOptions.main1,
      mainDigitGenerationOptions.main2,
      mainDigitGenerationOptions.main3,
      mainDigitGenerationOptions.main4,
      mainDigitGenerationOptions.main6,
      mainDigitGenerationOptions.main7,
      mainDigitGenerationOptions.main8,
      mainDigitGenerationOptions.main9,
      {
        enabled: digitWidthConstraintTargets.enabled,
        singleDigitPercent: digitWidthConstraintTargets.singleDigitPercent,
        scope: digitWidthConstraintTargets.scope,
      },
      monthlyBucketOptions,
      attemptMultiplier,
      ogaSpokeCount,
      maxLastDrawMatchesEnabled ? maxLastDrawMatchesValue : undefined,
      monthlyRepeatBiasResult?.weights,
      mainDecadeGenerationBiases,
      monthEndCarryOverWeights,
      activeScoringGenerationProfile,
      d1TerminalMomentumGenerationProfile,
      undefined,
      {
        enabled: latestNeighbourSupportEnabled,
        exactCounts: latestNeighbourExactCounts,
        supportBoostFactor: latestNeighbourBoostEnabled && !latestNeighbourExactCounts ? 3 : 1,
        planningLastDrawOverride: planningDrawContext.isPlanningLastDraw,
        mode: latestNeighbourSupportMode,
        countScope: latestNeighbourProfileScope ?? "mains",
        profileQuotas: { enabled: latestNeighbourProfileQuotasActive },
      },
      strictDroughtQuotaGenerationOptions,
      empiricalDroughtQuotaGenerationOptions,
      activeDroughtEvidenceGovernorProfile,
      activeMonthlyBucketTransitionGovernorProfile,
      repeatedTerminalFamiliesRule
        ? {
          enabled: true,
          mode: repeatedTerminalFamiliesRule.mode,
          count: repeatedTerminalFamiliesRule.count,
          scope: repeatedTerminalFamiliesRule.scope,
        }
        : undefined,
      undefined,
      { ...terminalShapeQuotaOptions, finalRequested: target },
      { ...terminalRunRuleOptions, finalRequested: target },
      undefined,
      selectedTerminalTemplate.rule,
      terminalDigitBoost,
      suppExcludedNumbers,
    );

    if (monthlyOverride) {
      setTraceMaybe((t) => [
        ...t,
        `[TRACE] ${traceLabel}: bucket mix supplied directly for this run; Acceptance Needs panel state was not used. MiAN post-filter counts: ${overrideMianCounts ? "mix" : acceptanceNeedsEnabled ? "MiAN panel" : "off"}.`,
      ]);
    } else {
      const monthlyTrace = buildMonthlyTrace();
      setTraceMaybe((t) => [
        ...t,
        `[TRACE] Monthly acceptance toggle: ${monthlyConstraintPayload ? "ON" : "OFF"} (constructive fill: ${monthlyConstructiveEnabled ? "ON" : "OFF"})`,
      ]);
      if (monthlyTrace) {
        setTraceMaybe((t) => [...t, `[TRACE] ${monthlyTrace}`]);
      }
    }

    return finishBatchGeneration(result, target, traceLabel, {
      monthlyOverride,
      overrideMianCounts,
      startedAt: t0,
    });
  };

  /**
   * One-click batch for the Bucket Mix Combinatorics Explorer.
   *
   * Runs the Stage-path matching mixes one after another, generating up to `perMixTarget`
   * candidates for each, and appends the result to Portfolio Compression and the Paste-Weighted
   * Candidate Generator through the same receiver the Keep and Export buttons use.
   *
   * Each mix is generated in the Web Worker and the next one starts from the previous result's
   * callback, so the page stays responsive instead of blocking the main thread for the whole run.
   *
   * Behaviour mirrors the choices made for the manual Apply -> Generate loop:
   * - Only rows with at least one matching Stage-Match path are run; the panel decides which.
   * - Main-number sets are de-duplicated WITHIN each mix, not across mixes, so the same mains
   *   may legitimately appear under two different mixes.
   * - A mix that cannot fill its target after filters keeps whatever survived and is reported.
   * - Acceptance Needs selections are NOT changed; each mix is passed straight to the generator.
   */
  const handleBatchGenerateBucketMixes = (request: BucketMixBatchRequest) => {
    if (isGenerating || isBatching || isBatchSessionRunning || isBucketMixBatchRunning) return;
    const perMixTarget = Math.max(1, Math.floor(request.perMixTarget));
    const mixes = request.mixes;
    if (mixes.length === 0) {
      const emptyMessage = formatBucketMixBatchSummary([], request.monthLabel);
      setBucketMixBatchMessage(emptyMessage);
      setTraceMaybe((lines) => [...lines, `[TRACE] Bucket mix batch skipped: ${emptyMessage}`]);
      return;
    }

    setIsBucketMixBatchRunning(true);
    setBucketMixBatchProgress({ completed: 0, total: mixes.length });
    setBucketMixBatchMessage(`Running ${mixes.length} Stage-path mix${mixes.length === 1 ? "" : "es"}...`);
    setTraceMaybe((lines) => [
      ...lines,
      `[TRACE] Bucket mix batch started: ${mixes.length} Stage-path mix${mixes.length === 1 ? "" : "es"} x ${perMixTarget} candidate${perMixTarget === 1 ? "" : "s"} for ${request.monthLabel || "the active month"}. Mains are unique within each mix only; each mix runs in the generation worker.`,
    ]);

    const outcomes: BucketMixBatchOutcome[] = [];
    const collectedRows: KeptGeneratedCandidateRow[] = [];

    const finishAll = () => {
      if (collectedRows.length > 0) {
        recordPredictionCaptureOutput("exported", collectedRows.map((row) => ({ main: row.main, supp: row.supp })));
        setKeptGeneratedCandidateRows((current) => [...current, ...collectedRows]);
      }
      const summary = formatBucketMixBatchSummary(outcomes, request.monthLabel);
      setBucketMixBatchMessage(summary);
      setTraceMaybe((lines) => [...lines, `[TRACE] Bucket mix batch finished: ${summary}`]);
      setIsBucketMixBatchRunning(false);
      setBucketMixBatchProgress(null);
    };

    const recordOutcome = (mix: BucketMixBatchMix, kept: number, duplicatesDropped: number) => {
      outcomes.push({
        label: mix.label,
        requested: perMixTarget,
        kept,
        duplicatesDropped,
        stageMatchSupportCount: mix.stageMatchSupportCount,
      });
    };

    const runMix = (mixIndex: number) => {
      if (mixIndex >= mixes.length) {
        finishAll();
        return;
      }
      const mix = mixes[mixIndex];
      const traceLabel = `BucketMix ${mixIndex + 1}/${mixes.length} [${mix.label}]`;
      setBucketMixBatchProgress({ completed: mixIndex, total: mixes.length });
      setBucketMixBatchMessage(`Mix ${mixIndex + 1} of ${mixes.length} (${mix.label})...`);

      // With MiAN on and constructive fill on, the manual flow mirrors the applied mix into the
      // MiAN counts, so the batch does the same.
      const overrideMianCounts = acceptanceNeedsEnabled && monthlyConstructiveEnabled ? mix.counts : null;
      const monthlyOverride = { constraints: mix.counts, buckets: request.buckets };
      const mianExcl = getMianHardExclusions(overrideMianCounts ?? undefined, request.buckets);
      if (mianExcl.length > 0) {
        setTraceMaybe((lines) => [...lines, `[TRACE] ${traceLabel}: MiAN hard-exclude removed ${mianExcl.length} numbers from zero-count buckets.`]);
      }
      const startedAt = performance.now();
      const args = buildGenerationWorkerArgs({
        // Over-generate so the post-filters have room, the way the main generator does.
        num: perMixTarget * Math.max(1, overgenFactor),
        knobs: effectiveGenerationKnobs,
        excludedNumbers: mianExcl.length > 0
          ? Array.from(new Set([...generationExcludedNumbers, ...mianExcl]))
          : generationExcludedNumbers,
        entropyThreshold: effectiveGenerationThresholds.entropyThreshold,
        hammingThreshold: effectiveGenerationThresholds.hammingThreshold,
        jaccardThreshold: effectiveGenerationThresholds.jaccardThreshold,
        monthlyBucketOptions: {
          fillScope: "entry" as const,
          constraints: mix.counts,
          buckets: request.buckets,
          // Minimums are enforced; an unmeetable selection is reported by the generator instead.
      allowShortfall: false,
          boostPenalize: false,
          bucketCoveragePlanner: {
            enabled: bucketCoveragePlannerEnabled,
            ignoredBucketKeys: bucketCoveragePlannerIgnoredBucketKeys,
            maxFullCoverage: BUCKET_COVERAGE_FULL_LIMIT,
            maxSampledCoverage: BUCKET_COVERAGE_SAMPLED_LIMIT,
          },
        },
        monthEndCarryOverWeights: monthEndCarryOverBiasEnabled ? monthEndCarryOverWeightsForGeneration : undefined,
        terminalShapeQuotaOptions: { ...terminalShapeQuotaOptions, finalRequested: perMixTarget },
        terminalRunRuleOptions: { ...terminalRunRuleOptions, finalRequested: perMixTarget },
      });

      runGenerate(
        args,
        (msg: string) => setTraceMaybe((lines) => [...lines, msg]),
        (result) => {
          const { processed } = finishBatchGeneration(result, perMixTarget, traceLabel, {
            monthlyOverride,
            overrideMianCounts,
            startedAt,
          });

          // Defensive: keep only candidates that actually satisfy the mix before they are stored.
          const satisfying = processed.filter((candidate) => meetsMonthlyBucketCounts(
            [...candidate.main, ...candidate.supp],
            request.buckets,
            mix.counts,
          ));
          if (satisfying.length !== processed.length) {
            setTraceMaybe((lines) => [
              ...lines,
              `[TRACE] ${traceLabel}: dropped ${processed.length - satisfying.length} candidate(s) that did not meet the mix counts.`,
            ]);
          }

          const { kept, duplicatesDropped } = dedupeCandidatesByMains(satisfying, perMixTarget);
          kept.forEach((candidate, index) => {
            bucketMixBatchSequenceRef.current += 1;
            const row = buildKeptGeneratedCandidateRow(
              candidate,
              index,
              `bucket-mix-batch-${Date.now()}-${bucketMixBatchSequenceRef.current}`,
            );
            if (row) collectedRows.push(row);
          });
          recordOutcome(mix, kept.length, duplicatesDropped);
          setTraceMaybe((lines) => [
            ...lines,
            `[TRACE] ${traceLabel}: kept ${kept.length}/${perMixTarget}${duplicatesDropped ? `; dropped ${duplicatesDropped} duplicate main set(s) within this mix` : ""}; Stage-Match paths ${mix.stageMatchSupportCount}${mix.stageMatchLabels.length ? ` (${mix.stageMatchLabels.slice(0, 3).join(", ")}${mix.stageMatchLabels.length > 3 ? ", ..." : ""})` : ""}.`,
          ]);
          runMix(mixIndex + 1);
        },
        (error: string) => {
          recordOutcome(mix, 0, 0);
          setTraceMaybe((lines) => [...lines, `[TRACE] ${traceLabel} failed: ${error}`]);
          runMix(mixIndex + 1);
        },
      );
    };

    runMix(0);
  };

  const handleRunBatchFrequencies = () => {
    if (isBatching) return;
    setIsBatching(true);
    try {
      const target = Math.max(1, Math.min(1_000_000, batchSize));
      const { processed, prizeRejects, capRejects, freqArr, dt, st } = runBatch(target, "BatchFreq");

      setBatchFreq(freqArr.map(({ n, count }) => ({ n, count })));
      setBatchSummary(
        `Batch ${target}: kept ${processed.length} (accepted ${st.accepted}/${st.totalAttempts}) in ${dt}ms; rejects prize:${prizeRejects} cap:${capRejects}`
      );
    } catch (err) {
      setTraceMaybe((t) => [...t, `[TRACE] BatchFreq error: ${err instanceof Error ? err.message : String(err)}`]);
    } finally {
      setIsBatching(false);
    }
   };

   const handleRunBatchSession = () => {
     if (isBatching || isBatchSessionRunning) return;
     const runs = Math.max(1, Math.min(200, batchSessionRuns));
     setIsBatchSessionRunning(true);
     setBatchSessionProgress(0);
     setBatchSessionTopSeries([]);
     setBatchSessionAggregate([]);

	     try {
	       const agg = new Map<number, number>();
	       setTraceMaybe((t) => [
	         ...t,
	         ...buildGenerationActiveSetupTraceLines({
	           label: "BatchSession pre-flight",
	           mode: "batch",
	           requested: Math.max(1, Math.min(1_000_000, batchSize)),
	           emitFullSnapshot: false,
	         }),
	         `[TRACE] BatchSession will run ${runs} batch replay${runs === 1 ? "" : "s"}; per-run setup lines are suppressed to keep Trace readable.`,
	       ]);
	       for (let i = 0; i < runs; i++) {
	         const { freqArr } = runBatch(Math.max(1, Math.min(1_000_000, batchSize)), `BatchSession run ${i + 1}/${runs}`, { emitPreflight: false });
	         const tops = freqArr.slice(0, 8).map(({ n, count }) => ({ n, count }));
         tops.forEach(({ n, count }) => agg.set(n, (agg.get(n) || 0) + count));
         setBatchSessionTopSeries((prev) => [...prev, { run: i + 1, tops }]);
         const aggArr = Array.from(agg.entries()).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 8).map(([n, count]) => ({ n, count }));
         setBatchSessionAggregate(aggArr);
         setBatchSessionProgress(i + 1);
       }
     } catch (err) {
       setTraceMaybe((t) => [...t, `[TRACE] BatchSession error: ${err instanceof Error ? err.message : String(err)}`]);
     } finally {
       setIsBatchSessionRunning(false);
     }
   };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const content = evt.target?.result as string;
        const parsed = parseCSVorJSON(content);
        const validDraws = strictValidateDraws(parsed);
        if (parsed.length !== validDraws.length) {
          setTrace((t) => [...t, `[TRACE] Warning: ${parsed.length - validDraws.length} draws were discarded due to invalid format/range/duplicates.`]);
        }
        const reviewRows = rowsFromDraws(validDraws);
        const review = analyzeDrawHistoryRows(reviewRows);
        const correctedRows = applyAutomaticHistoryCorrections(reviewRows, review);
        const correctedDraws = drawsFromRows(correctedRows);
        if (review.autoDropIndices.length > 0) {
          setTrace((t) => [...t, `[TRACE] Smart review removed ${review.autoDropIndices.length} exact duplicate draw${review.autoDropIndices.length === 1 ? "" : "s"} during import.`]);
        }
        if (review.sameDateConflictIssues.length > 0) {
          setTrace((t) => [...t, `[TRACE] Smart review found ${review.sameDateConflictIssues.length} same-date conflict group${review.sameDateConflictIssues.length === 1 ? "" : "s"}. Use Smart History Review to pick the correct row.`]);
        }
        if (review.sameNumbersDifferentDateIssues.length > 0) {
          setTrace((t) => [...t, `[TRACE] Smart review flagged ${review.sameNumbersDifferentDateIssues.length} repeated number set${review.sameNumbersDifferentDateIssues.length === 1 ? "" : "s"} across different dates.`]);
        }
        if (review.scheduleIssues.length > 0) {
          setTrace((t) => [...t, ...review.scheduleIssues.map((issue) => `[TRACE] History schedule review: ${issue.description}`)]);
        }
        if (correctedDraws.length >= MIN_VALID_DRAWS) {
          const isNewestFirst = new Date(correctedDraws[0].date) > new Date(correctedDraws[correctedDraws.length - 1].date);
          const ordered = isNewestFirst ? correctedDraws.slice().reverse() : correctedDraws.slice();
          commitHistory(ordered);
          setTrace((t) => [...t, `[TRACE] Imported ${correctedDraws.length} valid draws from file.`]);
          if (review.issues.length > 0) {
            showToast("Imported with Smart History Review findings. Open Draw History Manager to review conflicts.");
          }
        } else {
          setTrace((t) => [...t, `[TRACE] Imported file has insufficient valid draws (${correctedDraws.length}).`]);
        }
      } catch (err) {
        setTrace((t) => [...t, "[TRACE] Failed to parse uploaded file."]);
      }
    };
    reader.readAsText(file);
  };

  const handleUseSimulatedStartupHistory = useCallback(() => {
    const demoRows = buildDemoDrawHistory(MIN_VALID_DRAWS, NUM_MAINS, MAIN_MIN, MAIN_MAX, getUniqueRandomNumbers);
    commitHistory(demoRows);
    setTraceMaybe((t) => [...t, `[TRACE] DEMO MODE: user explicitly loaded ${demoRows.length} simulated rows into Draw History Manager because no default real history was available.`]);
    showToast("Loaded simulated demo rows. Replace them with verified CSV history before analysis.");
  }, [commitHistory, setTraceMaybe]);

  const handleRatioToggle = (ratio: string) => {
    setSelectedRatios((prev) => (prev.includes(ratio) ? prev.filter((r) => r !== ratio) : [...prev, ratio]));
    setUseTrickyRule(false);
  };
  const handleSelectAllRatios = useCallback(() => {
    setSelectedRatios(ratioOptionValues);
    setUseTrickyRule(false);
  }, [ratioOptionValues]);

  const [selectedCandidateIdx, setSelectedCandidateIdx] = useState<number>(-1);
  const currentCandidate = candidates[selectedCandidateIdx];

  const previewStats = useMemo(() => {
    const candidate = currentCandidate;
    return {
      hamming: candidate ? minHamming(candidate, realFilteredHistory) : 0,
      entropy: candidate ? entropy(candidate) : 0,
      jaccard: candidate ? maxJaccard(candidate, realFilteredHistory) : 0,
    };
  }, [currentCandidate, realFilteredHistory]);

  const maxGPWFWindow = realFilteredHistory.length > 0 ? realFilteredHistory.length : 45;

  // Candidate simulation: adds synthetic column to DGA only (does not clear manual checkboxes)

  // Legend counts for heatmap (from trendValueSeries)
  const bucketStops = [0.01, 0.08, 0.14, 0.20, 0.31, 0.43, 0.50, 0.70, 0.86, 0.96];
  const bucketLabels = ["prehistoric","frozen","permafrost","cold","cool","temperate","warm","hot","tropical","volcanic"];
  const bucketColors = ["#0b1020","#1b2733","#244963","#2c75a0","#3ca0c7","#66c2a5","#a6d854","#fdd835","#fb8c00","#e53935"];
  function bucketIndex(v: number): number { for (let i = 0; i < bucketStops.length; i++) if (v < bucketStops[i]) return i; return bucketStops.length; }
  const [legendCounts, setLegendCounts] = useState<number[]>(() => Array(bucketLabels.length).fill(0));
  const [legendTotal, setLegendTotal] = useState<number>(0);
  const dgaMonthlyBucketDrawSeries = useMemo(
    () => buildMonthlyBucketDrawSeries(realFilteredHistory),
    [realFilteredHistory],
  );
  const dgaMonthlyBucketHeatmapHistory = useMemo(() => {
    if (!simulatedDraw) return realHistory;
    return [...realHistory, buildSimulatedNextDraw(realHistory, simulatedDraw)];
  }, [realHistory, simulatedDraw]);
  const dgaMonthlyBucketTimelineBase = useMemo(
    () => buildMonthlyBucketTimeline(dgaMonthlyBucketHeatmapHistory),
    [dgaMonthlyBucketHeatmapHistory],
  );
  const dgaEffectiveMonthLabel = useMemo(() => {
    if (monthlyBucketSetsAlways || monthlyConstraintPayload?.buckets || simulatedDraw) {
      return dgaMonthlyBucketTimelineBase[dgaMonthlyBucketTimelineBase.length - 1]?.monthLabel ?? dgaPlanningMonthLabel;
    }
    return dgaPlanningMonthLabel;
  }, [dgaPlanningMonthLabel, dgaMonthlyBucketTimelineBase, monthlyBucketSetsAlways, monthlyConstraintPayload, simulatedDraw]);
  const dgaMonthlyBucketTimeline = useMemo(() => {
    const next = dgaMonthlyBucketTimelineBase.slice();
    const latestTimelineBuckets = simulatedDraw && next.length
      ? next[next.length - 1].bucketSets
      : dgaEffectiveMonthlyBuckets;

    if (next.length === 0) {
      return [{
        monthLabel: dgaEffectiveMonthLabel,
        bucketSets: latestTimelineBuckets,
        drawCount: 0,
        totalDrawCount: 0,
        drawStates: [],
      }];
    }
    const last = next[next.length - 1];
    if (last.monthLabel === dgaEffectiveMonthLabel) {
      next[next.length - 1] = { ...last, bucketSets: latestTimelineBuckets };
      return next;
    }
    return [...next, {
      monthLabel: dgaEffectiveMonthLabel,
      bucketSets: latestTimelineBuckets,
      drawCount: 0,
      totalDrawCount: 0,
      drawStates: [],
    }];
  }, [dgaEffectiveMonthLabel, dgaEffectiveMonthlyBuckets, dgaMonthlyBucketTimelineBase, simulatedDraw]);
  const dgaMonthlyBucketDrawSeriesFull = useMemo(
    () => buildMonthlyBucketDrawSeries(dgaMonthlyBucketHeatmapHistory),
    [dgaMonthlyBucketHeatmapHistory],
  );
  const isMonthlyBucketHeatmapView = dgaHeatmapView === "monthlyBucketState";
  const dgaHeatmapHighlightedColumns = useMemo(() => {
    if (!isMonthlyBucketHeatmapView || !simulatedDraw || dgaMonthlyBucketHeatmapHistory.length <= realHistory.length) {
      return [] as number[];
    }
    return [dgaMonthlyBucketHeatmapHistory.length - 1];
  }, [dgaMonthlyBucketHeatmapHistory.length, realHistory.length, isMonthlyBucketHeatmapView, simulatedDraw]);
  const dgaHeatmapActiveWindow = useMemo(() => {
    if (!realHistory.length || !realFilteredHistory.length) return null;

    const start = Math.max(0, realHistory.length - realFilteredHistory.length);
    if (start === 0) return null;
    return { start, end: realHistory.length - 1 };
  }, [realHistory.length, realFilteredHistory.length]);
  const dgaHeatmapBucketLabels = isMonthlyBucketHeatmapView ? [...MONTHLY_BUCKET_HEATMAP_LABELS] : bucketLabels;
  const dgaHeatmapBucketColors = isMonthlyBucketHeatmapView ? [...MONTHLY_BUCKET_HEATMAP_COLORS] : bucketColors;
  const dgaHeatmapBucketLetters = isMonthlyBucketHeatmapView
    ? [...MONTHLY_BUCKET_HEATMAP_LETTERS]
    : ["pR","F","pF","<C","C>","tT","W","H","tR","V"];
  const dgaHeatmapLegendCounts = isMonthlyBucketHeatmapView
    ? dgaMonthlyBucketDrawSeries.bucketCounts
    : legendCounts;
  const dgaHeatmapLegendTotal = isMonthlyBucketHeatmapView
    ? dgaMonthlyBucketDrawSeries.totalCells
    : legendTotal;
  const normalizedHiddenDgaTemperatureBuckets = useMemo(
    () => normalizeHeatmapLegendHiddenIndexes(hiddenDgaTemperatureBuckets, bucketLabels.length),
    [hiddenDgaTemperatureBuckets, bucketLabels.length],
  );
  const activeDgaHeatmapHiddenBucketIndexes = isMonthlyBucketHeatmapView
    ? [] as number[]
    : normalizedHiddenDgaTemperatureBuckets;
  const handleDgaTemperatureLegendToggle = useCallback((bucketIndexToToggle: number) => {
    setHiddenDgaTemperatureBuckets((prev) => toggleHeatmapLegendHiddenIndex(
      prev,
      bucketIndexToToggle,
      bucketLabels.length,
    ));
  }, [bucketLabels.length]);
  useEffect(() => {
    setHiddenDgaTemperatureBuckets((prev) => {
      const normalized = normalizeHeatmapLegendHiddenIndexes(prev, bucketLabels.length);
      if (normalized.length === prev.length && normalized.every((value, index) => value === prev[index])) return prev;
      return normalized;
    });
  }, [bucketLabels.length]);
  const dgaHeatmapBucketIndexSeries = isMonthlyBucketHeatmapView
    ? dgaMonthlyBucketDrawSeriesFull.bucketIndexSeries
    : undefined;
  const activeHeatmapTemperatureMetric = isMonthlyBucketHeatmapView && monthlyBucketTemperatureOverlayMode !== "off"
    ? monthlyBucketTemperatureMetric
    : tempMetric;
  const monthlyBucketTemperatureOverlaySummary = monthlyBucketTemperatureOverlayMode === "compact"
    ? ` Temperature badges show compact H/W/N/C from ${formatTemperatureMetricLabel(monthlyBucketTemperatureMetric)}.`
    : monthlyBucketTemperatureOverlayMode === "detailed"
      ? ` Temperature badges show detailed temperature letters from ${formatTemperatureMetricLabel(monthlyBucketTemperatureMetric)}.`
      : "";
  const dgaHeatmapTitle = isMonthlyBucketHeatmapView
    ? "Monthly Bucket State Heatmap"
    : "Temperature Heatmap";
  const dgaHeatmapSubtitle = isMonthlyBucketHeatmapView
    ? dgaHeatmapActiveWindow
      ? `${simulatedDraw ? "Appends the simulated next draw on the right and " : ""}shows each number’s running calendar-month bucket after every draw across all history. Columns outside the active WFMQYH window are dimmed; legend and drought summaries stay scoped to the active window.${monthlyBucketTemperatureOverlaySummary}`
      : `${simulatedDraw ? "Appends the simulated next draw on the right. " : ""}Shows each number’s running calendar-month bucket after every draw (Undrawn → 8x+).${monthlyBucketTemperatureOverlaySummary}`
    : dgaHeatmapActiveWindow
      ? "Shows each number’s temperature bucket across all history using the selected metric, with a blank Next column for DGA strip mockups. Columns outside the active WFMQYH window are dimmed; legend and drought summaries stay scoped to the active window."
      : "Shows the temperature bucket of each number through time using the selected metric, with a blank Next column for DGA strip mockups.";
  useEffect(() => {
    const values: number[] = [];
    for (let n = 0; n < trendValueSeries.length; n++) {
      const series = trendValueSeries[n] || [];
      for (let t = 0; t < series.length; t++) {
        const v = series[t];
        if (typeof v === "number" && isFinite(v) && v >= 0 && v <= 1) values.push(v);
      }
    }
    const counts = Array(bucketLabels.length).fill(0);
    for (const v of values) counts[bucketIndex(v)]++;
    setLegendCounts(counts);
    setLegendTotal(values.length);
  }, [trendValueSeries]);

  const readinessHardFilterSummary = formatReadinessHardFilterSummary(readinessHardFilters);
  const readinessHardFiltersActive = readinessHardFilterSummary !== "off";

  const endDigitSetSummary = [
    `0=${mainZeroSetEnabled ? `${formatMainDigitCountModeLabel(mainZeroSetMode)} ${maxMainZeroSetCount}` : "off"}`,
    `1=${mainOneSetEnabled ? `${formatMainDigitCountModeLabel(mainOneSetMode)} ${maxMainOneSetCount}` : "off"}`,
    `2=${mainTwoSetEnabled ? `${formatMainDigitCountModeLabel(mainTwoSetMode)} ${maxMainTwoSetCount}` : "off"}`,
    `3=${mainThreeSetEnabled ? `${formatMainDigitCountModeLabel(mainThreeSetMode)} ${maxMainThreeSetCount}` : "off"}`,
    `4=${mainFourSetEnabled ? `${formatMainDigitCountModeLabel(mainFourSetMode)} ${maxMainFourSetCount}` : "off"}`,
    `5=${mainFiveSetEnabled ? `${formatMainDigitCountModeLabel(mainFiveSetMode)} ${maxMainFiveSetCount}` : "off"}`,
    `6=${mainSixSetEnabled ? `${formatMainDigitCountModeLabel(mainSixSetMode)} ${maxMainSixSetCount}` : "off"}`,
    `7=${mainSevenSetEnabled ? `${formatMainDigitCountModeLabel(mainSevenSetMode)} ${maxMainSevenSetCount}` : "off"}`,
    `8=${mainEightSetEnabled ? `${formatMainDigitCountModeLabel(mainEightSetMode)} ${maxMainEightSetCount}` : "off"}`,
    `9=${mainNineSetEnabled ? `${formatMainDigitCountModeLabel(mainNineSetMode)} ${maxMainNineSetCount}` : "off"}`,
  ].join(" · ");
  const activeSetupProvenanceGroups: Array<{
    title: string;
    target: ActiveSetupProvenanceTarget;
    targetLabel: string;
    items: Array<{ label: string; value: string | number }>;
  }> = [
    {
      title: "History & Source",
      target: "historySource",
      targetLabel: "Go to Windowed Draw Filtering",
      items: [
        { label: "Real window", value: `${realFilteredHistory.length}/${filteredHistory.length} loaded` },
        { label: "Ratios", value: selectedRatios.length ? selectedRatios.join(" ") : "none" },
        { label: "Tricky", value: useTrickyRule ? "on" : "off" },
      ],
    },
    {
      title: "Filters & Distance",
      target: "filtersDistance",
      targetLabel: "Go to Hard Filters",
      items: [
        { label: "Entropy", value: entropyEnabled ? entropyThreshold : "off" },
        { label: "Hamming", value: hammingEnabled ? hammingThreshold : "off" },
        { label: "Jaccard", value: jaccardEnabled ? jaccardThreshold : "off" },
        { label: "Rdy hard filters", value: readinessHardFilterSummary },
        { label: "Sum", value: sumFilter.enabled ? `${sumFilter.min}-${sumFilter.max}${sumFilter.includeSupp ? "+supp" : ""}` : "off" },
      ],
    },
    {
      title: "Recency & Latest Draw",
      target: "recencyLatestDraw",
      targetLabel: "Go to Recency & Latest Draw Rules",
      items: [
        { label: "Last draw", value: lastDrawOverlapRuleSummary },
        { label: "RecBias", value: recentMatchBias },
        { label: latestNeighbourRuleLabel, value: latestNeighbourSupportEnabled ? "on" : "off" },
        { label: "Drought governor", value: droughtEvidenceGovernorProfile.summaryLabel },
        { label: "Drought quotas", value: droughtQuotaSummary },
        { label: "Prev ±1/±2", value: previousNeighbourConstraintNumbers.length ? previousNeighbourConstraintNumbers.join(", ") : "off" },
        {
          label: "Neighbour Atlas",
          value: previousNeighbourAtlasEvidence
            ? `${previousNeighbourAtlasEvidence.historySourceLabel} · ${previousNeighbourAtlasEvidence.scope === "mains" ? "mains" : "mains + supps"} · lookback ${previousNeighbourAtlasEvidence.lookbackDraws} · D${previousNeighbourAtlasEvidence.targetDrawOrdinal ?? "?"}${previousNeighbourAtlasEvidence.targetMonthExpectedDrawCount ? `/${previousNeighbourAtlasEvidence.targetMonthExpectedDrawCount}` : ""} · cloud ${previousNeighbourAtlasEvidence.currentCloud?.targetCount ?? 0} · ${previousNeighbourAtlasEvidence.ordinalEvidence ? `${previousNeighbourAtlasEvidence.ordinalEvidence.sampleQuality.toLowerCase()} ${previousNeighbourAtlasEvidence.ordinalEvidence.trials} trials` : "no ordinal sample"} · observe-only`
            : "unavailable · observe-only",
        },
        { label: "Drought-break", value: droughtBreakSelectedNumbers.length ? droughtBreakSelectedNumbers.join(", ") : "off" },
        { label: "Signal Confluence", value: signalConfluenceForcedNumbers.length ? signalConfluenceForcedNumbers.join(", ") : "off" },
        { label: "Repeat", value: repeatUnionSummary },
        { label: "GPWF", value: gpwfEnabled ? "on" : "off" },
        { label: "Lambda", value: lambdaEnabled ? lambda.toFixed(2) : "off" },
      ],
    },
    {
      title: "Geometry & Pattern",
      target: "geometryPattern",
      targetLabel: "Go to Engine & Ranking",
      items: [
        { label: "Pattern", value: `${patternConstraintMode} · tol ${patternSumTolerance} · boost ${patternBoostFactor}` },
        { label: "OGA bias", value: enableOGAForecastBias ? `${ogaPreferredBand} @ ${ogaBaselineMode}` : "off" },
      ],
    },
    {
      title: "Ending Digits & Buckets",
      target: "endingBuckets",
      targetLabel: "Go to Shape & Bucket Quotas",
      items: [
        { label: "Terminal shape quotas", value: terminalShapeQuotaEnabled ? `${terminalShapeLinkEvidence ? "Linked to runs" : terminalShapeSelectionModeLabel(terminalShapeSelectionMode)}; ${terminalShapeQuotaOptions.allocationBasis === "equal" ? "Equal manual shares; " : "Historical shares; "}${selectedTerminalShapes.join(", ") || "ON; none selected"}` : "off" },
        { label: "Exact terminal runs", value: terminalRunRuleEnabled ? `${terminalRunUseAllObserved ? "all observed" : "manual"} · ${terminalRunMode}${terminalRunMode === "allocation" ? ` (${terminalRunAllocationBasis === "equal" ? "equal user allocation" : "WFMQYH count shares"})` : ""}: ${selectedTerminalRuns.join(", ") || "none selected"}` : "off" },
        { label: "End limits", value: endDigitSetSummary },
        { label: "Repeated families", value: repeatedTerminalFamiliesSummary },
        { label: "Digit width", value: digitWidthConstraintTargets.enabled ? `${digitWidthConstraintTargets.singleDigitPercent}/${digitWidthConstraintTargets.twoDigitPercent} ${formatDigitWidthScopeLabel(digitWidthConstraintTargets.scope)} => ${digitWidthConstraintTargets.singleDigitCount}/${digitWidthConstraintTargets.twoDigitCount}` : "off" },
        { label: "End boosts", value: activeMainDigitBoostSummary || "none" },
        { label: "Selected ending boost", value: `${terminalDigitBoost.enabled ? "On" : "Off"} · ${terminalDigitBoost.digits.join(", ") || "none selected"}` },
        { label: "Decade bias", value: activeMainDecadeBiasSummary || "none" },
        { label: `Group bias (${GROUP_MODE_LABELS[groupBiasMode].toLowerCase()})`, value: activeMainGroupBiasSummary || "none" },
      ],
    },
    {
      title: "Monthly & Carry-over",
      target: "monthlyCarryOver",
      targetLabel: "Go to Monthly Timing Bias",
      items: [
        { label: "MRB", value: mrbEnabled ? `on · budget ${MRB_BUCKET_KEYS.reduce((s, k) => s + Math.max(0, (mrbBucketBoosts[k] ?? 1) - 1), 0).toFixed(1)}/${MRB_BUDGET}` : "off" },
        {
          label: "Carry-over",
          value: monthEndCarryOverBiasEnabled
            ? `${monthEndCarryOverStrengthSettings.label} · ${monthEndCarryOverWeighting.targetMonthLabel} · active ${monthEndCarryOverWeighting.activeNumbers.length}${monthEndCarryOverPoolBreakdown ? ` (${monthEndCarryOverPoolBreakdown})` : ""} · undrawn ${monthEndCarryOverIncludeMonthEndUndrawn ? "on" : "off"} · boundary ${monthEndCarryOverIncludeBoundaryRepeats ? "on" : "off"}${selectedCarryOverBoostSummary ? ` · selected ${selectedCarryOverBoostSummary} x${selectedCarryOverBoostFactor}` : ""}`
            : `off · early-month Auto ${monthEndCarryOverAutoEnabled ? "enabled, no signal" : "off"}`,
        },
        { label: "Monthly transition", value: monthlyTransitionDisplaySummary },
      ],
    },
  ];

  const generationSetupSummaryItems: Array<{
    key: string;
    text: string;
    target: GenerationSetupSummaryTarget;
    targetLabel: string;
  }> = [
    { key: "forced", text: `Forced ${generationForcedNumbers.length}`, target: "forcedExcluded", targetLabel: "Show forced-number provenance" },
    { key: "excluded", text: `Excluded ${allExclusions.length}`, target: "forcedExcluded", targetLabel: "Show exclusion provenance" },
    { key: "ratios", text: `Ratios ${selectedRatios.length ? selectedRatios.join(" ") : "off"}`, target: "ratios", targetLabel: "Go to odd/even ratio controls" },
    { key: "terminal-shapes", text: `Terminal shapes ${terminalShapeQuotaEnabled ? `${selectedTerminalShapes.length} ${terminalShapeLinkEvidence ? "linked" : "selected"}` : "off"}`, target: "terminalShapes", targetLabel: "Go to Terminal Repetition Shapes" },
    { key: "terminal-runs", text: `Terminal runs ${terminalRunRuleEnabled ? `${terminalRunMode} ${selectedTerminalRuns.length} selected` : "off"}`, target: "terminalRuns", targetLabel: "Go to Terminal Run Quotas" },
    { key: "selected-terminal", text: `Selected terminal template ${selectedTerminalTemplate.rule ? "active" : selectedTerminalTemplate.error ? "needs 8 numbers" : "off"}`, target: "selectedTerminal", targetLabel: "Go to selected-number terminal rules" },
    { key: "numbers", text: `Numbers diagnostic ${formatScoringInfluenceLabel(scoringGenerationInfluence)}`, target: "numbersDiagnostic", targetLabel: "Go to Numbers diagnostic influence" },
    { key: "drought", text: `Drought governor ${droughtEvidenceGovernorProfile.summaryLabel}`, target: "droughtGovernor", targetLabel: "Go to Drought Evidence Governor" },
    { key: "monthly-transition", text: `Monthly transition ${monthlyTransitionDisplaySummary}`, target: "monthlyTransition", targetLabel: "Go to Monthly Bucket Transition Governor" },
    { key: "d1-sgi", text: `D1 SGI ${d1TerminalMomentumSgiEnabled ? formatD1TerminalMomentumStrength(d1TerminalMomentumGenerationProfile.internalStrength) : "off"}`, target: "d1Sgi", targetLabel: "Go to D1 terminal momentum SGI" },
    { key: "latest-neighbour", text: `${latestNeighbourRuleLabel} ${latestNeighbourSupportEnabled ? `on, profiles ${latestNeighbourProfileQuotasEnabled ? "on" : "off"}` : "off"}`, target: "latestNeighbour", targetLabel: "Go to Latest Draw neighbour support" },
    { key: "readiness", text: `Rdy filters ${readinessHardFilterSummary}`, target: "readinessFilters", targetLabel: "Go to Readiness hard filters" },
    { key: "carry-over", text: `Carry-over ${monthEndCarryOverBiasEnabled ? monthEndCarryOverStrengthSettings.label : "off"}`, target: "carryOver", targetLabel: "Go to month-end carry-over controls" },
    { key: "stage-idm", text: `Stage IDM ${stageExpectedDrawCount === "none" ? "off" : stageIdealDrawState ? `${stageIdealDrawState.comparableMonthCount} comps` : "unavailable"}`, target: "stageIdm", targetLabel: "Go to Stage IDM in Monthly Draws Summary" },
    { key: "bucket-plan", text: `Bucket plan ${bucketCoveragePlannerEnabled ? `${bucketCoveragePlannerPreview.label}${bucketCoveragePlannerIgnoreUndrawn ? " · 0x random" : ""}` : "off"}`, target: "bucketPlan", targetLabel: "Go to Bucket Coverage Planner" },
    { key: "monthly-origin", text: `Origin profile ${monthlyOriginEnabled ? monthlyOriginError ? "needs attention" : "on" : "off"}`, target: "monthlyOrigin", targetLabel: "Go to Monthly Bucket Origin Profile" },
  ];

  const effectiveSettingsLedger: EffectiveSettingsLedger = withRestoredSettingSources({
    version: SETTINGS_MODEL_VERSION,
    rows: [
      { id: "generation-mode", label: "Generation mode", requested: rwr45Enabled ? "RwR45" : "Standard", applied: rwr45Enabled ? "Random coverage; active odd/even quotas and constructive monthly counts honored; evidence weights and terminal quotas bypassed" : `Count ${numCandidates}; overgen ${overgenFactor}x; attempts ${attemptMultiplier} per pool row`, source: "Control", effect: "Generation path", scope: "Main generator", reason: "The rows below describe standard-mode configuration; RwR45 bypasses evidence settings. Trace reports each run's actual path." },
      { id: "selected-terminal", label: "Selected-number terminal rules", requested: `Shape ${useSelectedTerminalShape ? "On" : "Off"}; runs ${useSelectedTerminalRuns ? "On" : "Off"}`, applied: selectedTerminalStatus, source: "Control", effect: "Hard composition filter", scope: "All 8 numbers; standard, batch and RwR45", reason: selectedTerminalRuleSummary(selectedTerminalTemplate.rule) },
      { id: "monthly-origin", label: "Monthly Bucket Origin Profile", requested: monthlyOriginEnabled ? `On (experimental); ${monthlyOriginTargetMode}` : "Off", applied: monthlyOriginEnabled ? monthlyOriginError ?? (monthlyOriginRecord.wholeMix ? formatOriginMix(monthlyOriginRecord.wholeMix) : "No mix") : "Inspection only", source: "Control", effect: "Exact eight-number origin mix", scope: `${monthlyOriginEvidenceLabel} completed months; ${monthlyOriginRecord.target.targetDrawDate} D${monthlyOriginRecord.target.targetDrawOrdinal}; standard, batch, RwR45`, reason: `Nearest observed joint mix to unrounded means; ${monthlyOriginRecord.trials} months. Calendar target ${monthlyOriginPlanning.calendarTarget.targetDrawDate}; profile-only target choice. No predictive advantage established. Other rules and panel targets are not changed.` },
      { id: "oga-acceptance", label: "OGA acceptance bias", requested: enableOGAForecastBias ? "On" : "Off", applied: rwr45Enabled && enableOGAForecastBias ? "Bypassed by RwR45" : ogaForecastBiasSummary(ogaForecastBiasOptions), source: "Control", effect: "Candidate acceptance gate", scope: `${ogaForecastStats.n} active real draws; reference ${ogaForecastBiasOptions.baselineLabel}`, reason: "Selected deciles are authoritative; weights control algorithm acceptance, not quotas or winning probabilities. Low/Mid/High applies only with no detailed selections. Cutoff ties go to the lower interval." },
      { id: "numbers", label: "Numbers diagnostic influence", requested: scoringGenerationInfluence, applied: activeScoringGenerationProfile ? activeScoringGenerationProfile.traceLabel : "Off", source: "Control", effect: "Sampling and survivor ranking", scope: historyWindowName, reason: "Number ranks use Light 0.9-1.2x, Normal 0.75-1.55x, Strong 0.55-2.2x; tied scores are neutral. Diagnostic support, not win probability." },
      { id: "selected", label: "Selected-number boost", requested: selectedBoostEnabled ? `${selectedBoostFactor}x` : "Off", applied: selectedBoostEnabled ? `${selectedBoostFactor}x for [${userSelectedNumbers.join(", ") || "none"}]` : "Off", source: "Control", effect: "Sampling", scope: "User selection", reason: "Selection alone does not enable this boost. Forced inclusion is a separate constraint." },
      { id: "forced", label: "Forced / excluded numbers", requested: `Forced [${generationForcedNumbers.join(", ") || "none"}]; exclusions [${allExclusions.join(", ") || "none"}]`, applied: `MiAN exclusions [${getMianHardExclusions().join(", ") || "none"}]; SDE1 ${knobs.enableSDE1 ? "On" : "Off"}; HC3 ${knobs.enableHC3 ? "On" : "Off"}; exclude-unselected ${autoExcludeUnselected ? "On" : "Off"}`, source: "Control", effect: "Hard inclusion / exclusion", scope: "Main generator", reason: "Current derived lists reflect the enabled rules. Compatibility checks flag conflicts; runtime Trace also records row-specific pool changes." },
      { id: "monthly-counts", label: "Monthly construction", requested: `Constructive ${monthlyConstructiveEnabled ? "On" : "Off"}; MiAN ${acceptanceNeedsEnabled ? "On" : "Off"}`, applied: describeMonthlyCountsGate(monthlyCountsGate), source: "Control", effect: "Construction and hard minimums", scope: planningDrawContext.targetMonthLabel, reason: `Coverage ${bucketCoveragePlannerEnabled ? bucketCoveragePlannerPreview.label : "Off"}; ignored undrawn coverage ${bucketCoveragePlannerIgnoreUndrawn ? "On" : "Off"}.` },
      { id: "survivors", label: "Survivor ranking", requested: `OGA ${knobs.enableOGA ? rankingWeights.oga : 0}; SelHits ${rankingWeights.selHitsEnabled ? rankingWeights.sel : 0}; RecentHits ${rankingWeights.recentHitsEnabled ? rankingWeights.recent : 0}`, applied: `Numbers ${activeScoringGenerationProfile ? scoringGenerationInfluence : "Off"}; carry-over ${monthEndCarryOverBiasEnabled ? monthEndCarryOverStrength : "Off"}`, source: "Control", effect: "Final pool selection", scope: "Main generator", reason: "These signals operate after hard filters. Odd/even quotas remain enforced; a construction boost does not guarantee survival into the displayed rows." },
      { id: "sel-bonus", label: "SelHits threshold bonus", requested: `+${rankingWeights.selBonusWeight} at >=${rankingWeights.selBonusThreshold}`, applied: getSurvivorSelectionState().boosts.selectedActive ? `+${getSurvivorSelectionState().boosts.selectedBonus} at >=${getSurvivorSelectionState().boosts.selectedThreshold}` : "Off", source: "Control", effect: "Final survivor ranking", scope: "User selection", reason: "Added after weight normalization. Requires SelHits On, user-selected numbers and a positive bonus; ordinary SelHits weight may be 0. Never bypasses hard filters." },
      { id: "pattern-bonus", label: "Window Stats pattern bonus", requested: `${patternConstraintMode}; +${patternBoostFactor} per match; ${selectedWindowPatterns.length} patterns`, applied: getSurvivorSelectionState().boosts.patternActive ? `+${getSurvivorSelectionState().boosts.patternBonusPerMatch} per distinct match; sum tolerance +/-${patternSumTolerance}` : patternConstraintMode === "restrict" && selectedWindowPatterns.length > 0 ? "Restrict (no ranking bonus)" : "Off", source: "Control", effect: "Final survivor ranking; Restrict is a hard gate", scope: "Captured six-main or eight-number patterns", reason: "Bonus is additive after normalization; 0 is neutral. Pattern counts preserve captured scope. No sampling-weight change or quota bypass." },
      { id: "window", label: "WFMQYH", requested: windowMode === "Custom" ? `Custom ${customDrawCount}` : historyWindowName, applied: `${realFilteredHistory.length} real draws`, source: "Control", effect: "Evidence scope", scope: historyWindowName, reason: "Manual counts are retained when history changes; only available draws are used." },
      { id: "repeat", label: "Newest-draw pool", requested: `${repeatWindowSizeW} draws, minimum ${minFromRecentUnionM}`, applied: `${effectiveRepeatWindowSizeW} draws, ${repeatUnionUniqueCount} unique; ${minFromRecentUnionM > repeatUnionCandidateMax ? "BLOCKED" : `minimum ${minFromRecentUnionM}`}`, source: repeatWindowAuto ? "Automatic" : "Control", effect: "Hard minimum", scope: historyWindowName, reason: repeatWindowAuto ? "Current-month default is enabled." : "Manual window preserved; impossible minimums block generation." },
      { id: "recency", label: "Last-draw bias", requested: String(recentMatchBias), applied: `${lastDrawBiasMultiplier(recentMatchBias, minRecentMatches).toFixed(3)}x latest-draw numbers`, source: "Control", effect: "Sampling only", scope: "Latest active real draw", reason: "Positive minimum: boost 1+bias. Otherwise penalty 1/(1+bias). Never rejects by itself." },
      { id: "neighbour", label: "Neighbour support", requested: latestNeighbourSupportEnabled ? `${latestNeighbourRuleLabel}; boost ${latestNeighbourBoostEnabled && !latestNeighbourExactCounts ? "On" : "Off"}` : "Off", applied: latestNeighbourExactCounts ? latestNeighbourExactPreview?.error ? "Blocked" : formatLatestNeighbourExactCounts(latestNeighbourExactCounts) : latestNeighbourSupportEnabled ? `minimum 1; ${latestNeighbourBoostEnabled ? 3 : 1}x weight` : "Off", source: "Control", effect: "Quota; optional sampling", scope: "Latest active draw; current month", reason: "Fixed eligibility screens: streak >7/10 and drought >6 with undrawn terminal clustering." },
      ...([ ["Strict", strictDroughtQuotaMode, strictDroughtQuotaManualMin, strictDroughtQuotaEffectiveMin, strictDroughtQuotaEligibleNumbers], ["Empirical", empiricalDroughtQuotaMode, empiricalDroughtQuotaManualMin, empiricalDroughtQuotaEffectiveMin, empiricalDroughtQuotaEligibleNumbers] ] as const).map(([name, mode, requested, minimum, numbers]) => ({ id: name, label: `${name} drought quota`, requested: mode === "manual" ? `Manual minimum ${requested}` : mode, applied: minimum > numbers.length ? `BLOCKED: ${numbers.length} eligible` : `minimum ${minimum}; ${numbers.length} eligible`, source: mode === "advised" ? "Automatic" as const : "Control" as const, effect: "Hard minimum", scope: "Current shortlist", reason: `Numbers: ${numbers.join(", ") || "none"}. Rank weighting ${droughtQuotaBoostEnabled && minimum > 0 ? "On: 2x first down to 1+1/list-size last" : "Off: neutral 1x"}.` })),
      { id: "carry", label: "Month-end carry-over", requested: monthEndCarryOverAutoEnabled ? "Early-month Auto" : monthEndCarryOverManualEnabled ? "Manual On" : "Off", applied: monthEndCarryOverBiasEnabled ? monthEndCarryOverStrength : "Off", source: monthEndCarryOverAutoEnabled ? "Automatic" : "Control", effect: "Sampling and survivor ranking", scope: monthEndCarryOverWeighting.targetMonthLabel, reason: monthEndCarryOverDefaultLabel },
      { id: "drought-governor", label: "Drought Evidence Governor", requested: droughtEvidenceGovernorMode, applied: droughtEvidenceGovernorProfile.summaryLabel, source: droughtEvidenceGovernorMode === "auto" ? "Automatic" : "Control", effect: "Sampling", scope: droughtEvidenceGovernorProfile.contextLabel, reason: droughtEvidenceGovernorProfile.traceLabel },
      { id: "month-governor", label: "Monthly Transition Governor", requested: monthlyBucketTransitionGovernorMode, applied: monthlyTransitionDisplaySummary, source: monthlyBucketTransitionGovernorMode === "auto" ? "Automatic" : "Control", effect: "Sampling", scope: planningDrawContext.targetMonthLabel, reason: "Fixed stage rules; manual mode bypasses the evidence gate, not hard filters. RwR45/PNUaRW45 bypasses these weights." },
      { id: "d1", label: "D1 terminal momentum", requested: d1TerminalMomentumSgiEnabled ? "Auto On" : "Off", applied: d1TerminalMomentumGenerationProfile.internalStrength, source: "Automatic", effect: "Sampling", scope: planningDrawContext.targetMonthLabel, reason: d1TerminalMomentumGenerationProfile.traceLabel },
      ...activeSetupProvenanceGroups.flatMap(group => group.items.map(item => ({ id: `${group.title}:${item.label}`, label: `${group.title}: ${item.label}`, requested: String(item.value), applied: String(item.value), source: "Control" as const, effect: "Configured rule / weight", scope: historyWindowName, reason: "Current setup, including restored choices. Off values are inactive. Runtime conflicts and combined weights appear in Trace." }))),
      { id: "temperature", label: "Temperature recipe", requested: tempMetric, applied: "alpha 0.25; hybrid 0.6; 10 buckets", source: "Fixed model", effect: "Diagnostic classification", scope: "Panel-labelled history", reason: "Classification, not a calibrated prediction; no automatic forced selections." },
      { id: "baseline-policy", label: "Opening-month baseline policy", requested: "opening-month-schedule-v2", applied: baselineHistoryScopeLabel, source: "Fixed model", effect: "Baseline scope only", scope: "Loaded real history", reason: "Exclude the earliest month only when its first recorded draw is later than its first scheduled Mon/Wed/Fri draw. Internal gaps and completed-month requirements are separate checks. Literal all real history is retained." },
    ],
  }, restoredSettingsLedgerRef.current);

  const handleNewPredictionDraft = (inputMode?: "playedGames") => {
    predictionJournalDraftIdRef.current += 1;
    setPredictionJournalDraftRequest({
      id: predictionJournalDraftIdRef.current,
      setupSnapshot: buildSnapshot({ includePanelFavorites: true, includeDerivedPredictionEvidence: true }),
      inputMode,
    });
    setPredictionJournalOpen(true);
    if (typeof window !== "undefined") {
      window.requestAnimationFrame(() => {
        document.getElementById("panel-prediction-journal")?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  };

  const handleUseNextDrawEvidenceNumbers = (numbers: number[]) => {
    const available = removeUserExcludedNumbers(numbers, selectionUnavailableNumbers);
    setUserSelectedNumbers(available);
    showToast(
      available.length === numbers.length
        ? "Evidence forecast mirrored to User Selected Numbers."
        : `Evidence forecast mirrored with ${numbers.length - available.length} active exclusion${numbers.length - available.length === 1 ? "" : "s"} kept out.`,
    );
  };

  const handleViewEvidencePortfolio = () => {
    const panel = document.getElementById("panel-evidence-portfolio");
    if (!(panel instanceof HTMLDetailsElement)) return;
    if (!panel.open) (panel.querySelector("summary") as HTMLElement | null)?.click();
    window.requestAnimationFrame(() => {
      panel.scrollIntoView({ behavior: "smooth", block: "start" });
      panel.focus({ preventScroll: true });
    });
  };

  const [supplementaryRoleAuditRequest, setSupplementaryRoleAuditRequest] = useState(0);
  const handleViewSupplementaryRoleAudit = () => {
    setSupplementaryRoleAuditRequest(request => request + 1);
    const panel = document.getElementById("panel-supplementary-appearance-rankings");
    if (!(panel instanceof HTMLDetailsElement)) return;
    if (!panel.open) (panel.querySelector("summary") as HTMLElement | null)?.click();
  };

  const handleSaveEvidencePortfolio = (snapshot: EvidencePortfolioSnapshot, reviewed: boolean) => {
    const prepared = preparePortfolioHistory(realHistory).draws;
    if (portfolioHistoryFingerprint(prepared) !== snapshot.historyFingerprint || snapshot.targetDate !== planningDrawContext.targetDrawDate) {
      throw new Error("History or the target changed. Build a fresh portfolio before saving.");
    }
    const entries = loadPredictionJournalEntries();
    if (entries.some(entry => entry.evidencePortfolio?.id === snapshot.id)) return;
    const entry = buildPredictionJournalEntry({
      id: snapshot.id,
      latestDraw: snapshot.cutoffDraw,
      targetKind: "nextDraw",
      reviewStatus: reviewed ? "reviewedByUser" : "notReviewed",
      setupSnapshot: snapshot.settingsSnapshot,
      evidencePortfolio: snapshot,
      inputs: {
        selectionReason: { version: 1, key: "evidencePortfolio", label: PREDICTION_JOURNAL_SELECTION_REASON_LABELS.evidencePortfolio },
        notes: `Evidence Portfolio ${snapshot.modelVersion}: four frozen 6+2 hypotheses for ${snapshot.targetDate}. Seed ${snapshot.seed}; cutoff ${snapshot.cutoffDate}. Unplayed shadow baseline and leave-one-group-out alternatives saved. Purchase status is not inferred.`,
      },
    });
    savePredictionJournalEntries([entry, ...entries]);
    setTraceMaybe(lines => [...lines, `[TRACE] Evidence Portfolio ${snapshot.modelVersion} saved: target ${snapshot.targetDate} D${snapshot.targetOrdinal}/${snapshot.monthLength}; seed ${snapshot.seed}; four rows, four unplayed controls; groups ${snapshot.groups.filter(group => group.active).map(group => group.id).join(", ")}; forced [${snapshot.appliedConstraints.forced.join(", ") || "none"}]; excluded [${snapshot.appliedConstraints.excluded.join(", ") || "none"}]; journal ${entry.id}.`]);
  };

  const handleSaveWindfallPredictor = (snapshot: WindfallPredictorSnapshot, reviewed: boolean) => {
    if (portfolioHistoryFingerprint(preparePortfolioHistory(realHistory).draws) !== snapshot.historyFingerprint
      || snapshot.targetDate !== planningDrawContext.targetDrawDate
      || predictorConstraintKey(generationForcedNumbers, allExclusions) !== predictorConstraintKey(snapshot.constraints.forced, snapshot.constraints.excluded)) {
      throw new Error("History, target or number constraints changed. Create a new Predictor batch before saving.");
    }
    if (snapshot.composition && JSON.stringify(freezePredictorComposition(predictorCompositionInput)) !== JSON.stringify(snapshot.composition.settings)) {
      throw new Error("Composition settings or their source changed. Review a new Predictor batch before saving.");
    }
    const entries = loadPredictionJournalEntries();
    if (entries.some(entry => entry.windfallPredictor?.id === snapshot.id)) return;
    const entry = createWindfallPredictorEntry(snapshot, reviewed);
    savePredictionJournalEntries([entry, ...entries]);
    setTraceMaybe(lines => [...lines, `[TRACE] Windfall Predictor ${snapshot.version} saved: target ${snapshot.targetDate} D${snapshot.ordinal}/${snapshot.monthLength}; ${snapshot.liveDates.length} current-month live draws; ${snapshot.trainingMonths.length} completed training months; seed ${snapshot.seed}; ${snapshot.games.length} games + ${snapshot.controls.length} unplayed controls; composition ${snapshot.composition ? `ON; ${snapshot.composition.countChoice}; targets ${JSON.stringify(snapshot.composition.targets)}; source ${snapshot.composition.settings.sourceFingerprint}` : "OFF"}; gated families ${snapshot.audits.filter(audit => audit.cleared).map(audit => audit.family).join(", ") || "none (neutral)"}; forced [${snapshot.constraints.forced.join(", ") || "none"}]; excluded [${snapshot.constraints.excluded.join(", ") || "none"}]; journal ${entry.id}. Entertainment only.`]);
  };

  const handleNextDrawEvidenceJournalDraft = (result: NextDrawEvidenceResult) => {
    const orderedNumbers = [...result.main, ...result.supp];
    const oddCount = orderedNumbers.filter((number) => number % 2 !== 0).length;
    const terminalDigits = Array.from(new Set(orderedNumbers.map((number) => number % 10))).sort((a, b) => a - b);
    const validation = result.validation;
    const notes = [
      `Raw Next-Draw Evidence Ensemble forecast ${result.modelVersion}.`,
      `Cutoff: ${result.cutoffDate ?? "unknown"}. Target: ${result.targetDate ?? "next unrecorded draw"}.`,
      `Raw mains: ${result.main.join(", ")}. Raw supps: ${result.supp.join(", ")}.`,
      `Walk-forward verdict: ${validation.statusLabel}`,
      `Replay: ${validation.drawsEvaluated} targets; model ${validation.model.meanHits.toFixed(2)} mean top-eight hits; all-history frequency ${validation.fullFrequency.meanHits.toFixed(2)}; recent-13 frequency ${validation.recent13Frequency.meanHits.toFixed(2)}; random expectation ${validation.randomExpectedHits.toFixed(2)}.`,
      "Observe-only provenance: these are fixed model estimates, not calibrated lottery probabilities or a guarantee.",
    ].join("\n");

    predictionJournalDraftIdRef.current += 1;
    setPredictionJournalDraftRequest({
      id: predictionJournalDraftIdRef.current,
      setupSnapshot: buildSnapshot({ includePanelFavorites: true, includeDerivedPredictionEvidence: true }),
      inputOverrides: {
        numbers: orderedNumbers,
        oddEvenRatio: `${oddCount}:${orderedNumbers.length - oddCount}`,
        terminalDigits,
        selectionReason: {
          version: 1,
          key: "nextDrawEvidenceEnsemble",
          label: PREDICTION_JOURNAL_SELECTION_REASON_LABELS.nextDrawEvidenceEnsemble,
        },
        notes,
      },
      sourceLabel: "Next-Draw Evidence Ensemble draft",
    });
    setPredictionJournalOpen(true);
    if (typeof window !== "undefined") {
      window.requestAnimationFrame(() => {
        document.getElementById("panel-prediction-journal")?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  };

  const handleViewPredictionEntries = () => {
    predictionJournalEntriesRequestIdRef.current += 1;
    setPredictionJournalEntriesRequestId(predictionJournalEntriesRequestIdRef.current);
    setPredictionJournalOpen(true);
    if (typeof window !== "undefined") {
      window.requestAnimationFrame(() => {
        document.getElementById("panel-prediction-journal")?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  };

  const guidedConstraintFragments = useMemo(() => {
    const fragments: string[] = [];
    if (selectedRatios.length) fragments.push(`odd/even ${selectedRatios.join(" ")}`);
    if (useTrickyRule) fragments.push("tricky rule");
    if (monthlyConstructiveEnabled && monthlyConstraintPayload) fragments.push("Stage-Match constructive");
    else if (monthlyConstraintPayload) fragments.push("Stage-Match playbook");
    if (acceptanceNeedsEnabled) fragments.push(`MiAN ${acceptanceNeedsHardExclude ? "hard" : "counts"}`);
    if (bucketCoveragePlannerEnabled) fragments.push(`bucket coverage ${bucketCoveragePlannerPreview.label}${bucketCoveragePlannerIgnoreUndrawn ? " (0x random)" : ""}`);
    if (latestNeighbourSupportEnabled) fragments.push(latestNeighbourRuleLabel);
    if (previousNeighbourConstraintNumbers.length) fragments.push(`latest ±1/±2 ${previousNeighbourConstraintNumbers.length}`);
    if (signalConfluenceForcedNumbers.length) fragments.push(`Signal Confluence forced ${signalConfluenceForcedNumbers.length}`);
    if (strictDroughtQuotaMode !== "off") fragments.push(`strict drought ${strictDroughtQuotaEffectiveMin}`);
    if (empiricalDroughtQuotaMode !== "off") fragments.push(`empirical drought ${empiricalDroughtQuotaEffectiveMin}`);
    if (repeatUnionEnabled) fragments.push(`newest-draw pool ${repeatUnionSummary}`);
    if (lastDrawOverlapRuleMode !== "off") fragments.push(`last-draw ${lastDrawOverlapRuleSummary}`);
    if (entropyEnabled || hammingEnabled || jaccardEnabled) fragments.push("distance filters");
    if (readinessHardFiltersActive) fragments.push(`Rdy hard ${readinessHardFilterSummary}`);
    if (sumFilter.enabled) fragments.push(`sum ${sumFilter.min}-${sumFilter.max}`);
    if (digitWidthConstraintTargets.enabled) fragments.push("single/double digit quota");
    if (repeatedTerminalFamiliesRule) fragments.push(`repeated terminal families ${repeatedTerminalFamiliesSummary}`);
    if (activeMainDigitBoostSummary) fragments.push("ending boosts");
    if (activeMainDecadeBiasSummary) fragments.push("decade bias");
    if (activeMainGroupBiasSummary) fragments.push("group bias");
    if (activeScoringGenerationProfile) fragments.push(`Numbers diagnostic ${formatScoringInfluenceLabel(scoringGenerationInfluence)}`);
    if (activeDroughtEvidenceGovernorProfile) fragments.push(`Drought governor ${activeDroughtEvidenceGovernorProfile.summaryLabel}`);
    if (activeMonthlyBucketTransitionGovernorProfile) fragments.push(`Monthly transition ${activeMonthlyBucketTransitionGovernorProfile.summaryLabel}`);
    if (d1TerminalMomentumSgiEnabled) fragments.push(`D1 SGI ${formatD1TerminalMomentumStrength(d1TerminalMomentumGenerationProfile.internalStrength)}`);
    if (monthEndCarryOverBiasEnabled) fragments.push(`carry-over ${monthEndCarryOverStrengthSettings.label}`);
    if (lambdaEnabled) fragments.push(`lambda ${lambda.toFixed(2)}`);
    if (gpwfEnabled) fragments.push("GPWF");
    if (enableOGAForecastBias) fragments.push(`OGA KDE ${ogaPreferredBand}`);
    return fragments;
  }, [
    acceptanceNeedsEnabled,
    acceptanceNeedsHardExclude,
    activeMainDecadeBiasSummary,
    activeMainGroupBiasSummary,
    activeMainDigitBoostSummary,
    activeDroughtEvidenceGovernorProfile,
    activeMonthlyBucketTransitionGovernorProfile,
    activeScoringGenerationProfile,
    bucketCoveragePlannerEnabled,
    bucketCoveragePlannerIgnoreUndrawn,
    bucketCoveragePlannerPreview.label,
    d1TerminalMomentumGenerationProfile.internalStrength,
    d1TerminalMomentumSgiEnabled,
    digitWidthConstraintTargets.enabled,
    empiricalDroughtQuotaEffectiveMin,
    empiricalDroughtQuotaMode,
    enableOGAForecastBias,
    entropyEnabled,
    gpwfEnabled,
    hammingEnabled,
    jaccardEnabled,
    lambda,
    lambdaEnabled,
    latestNeighbourSupportEnabled,
    latestNeighbourRuleLabel,
    lastDrawOverlapRuleMode,
    lastDrawOverlapRuleSummary,
    monthEndCarryOverBiasEnabled,
    monthEndCarryOverStrengthSettings.label,
    monthlyConstraintPayload,
    monthlyConstructiveEnabled,
    ogaPreferredBand,
    previousNeighbourConstraintNumbers.length,
    readinessHardFilterSummary,
    readinessHardFiltersActive,
    repeatedTerminalFamiliesRule,
    repeatedTerminalFamiliesSummary,
    repeatUnionEnabled,
    repeatUnionSummary,
    scoringGenerationInfluence,
    selectedRatios,
    signalConfluenceForcedNumbers.length,
    strictDroughtQuotaEffectiveMin,
    strictDroughtQuotaMode,
    sumFilter.enabled,
    sumFilter.max,
    sumFilter.min,
    useTrickyRule,
  ]);

  const guidedConstraintSummary = guidedConstraintFragments.length
    ? `${guidedConstraintFragments.slice(0, 5).join(" · ")}${guidedConstraintFragments.length > 5 ? ` · +${guidedConstraintFragments.length - 5} more` : ""}`
    : "No explicit generation constraints are active yet.";

  const guidedSelectionSummary = [
    userSelectedNumbers.length ? `${userSelectedNumbers.length} user selected` : null,
    generationForcedNumbers.length ? `${generationForcedNumbers.length} forced` : null,
    allExclusions.length ? `${allExclusions.length} excluded` : null,
    autoExcludeUnselected ? `exclude-unselected ${autoExcludedFromSelection.length}` : null,
  ].filter(Boolean).join(" · ") || "No user-selected, forced, or excluded numbers currently active.";

  const guidedSetupSummary = [
    realHistory.length ? `${realHistory.length} real draws` : "No real history",
    realFilteredHistory.length ? `${historyWindowName}: ${realFilteredHistory.length} real` : "No active real window",
    candidates.length ? `${candidates.length} generated rows` : "No generated rows",
  ].join(" · ");

  const guidedPreDrawSteps = useMemo<GuidedWorkflowStep[]>(() => {
    const guidedWindowDateRangeLabel = customWindowDateRangeLabel.replace(/^Custom date range:/, "Date range:");
    const activeWindowDetail = realFilteredHistory.length
      ? `${historyWindowName}: ${realFilteredHistory.length} real draw${realFilteredHistory.length === 1 ? "" : "s"}${guidedWindowDateRangeLabel ? ` · ${guidedWindowDateRangeLabel}` : ""}.`
      : "Choose a real draw-history window before trusting evidence panels or generator weights.";
    const generationRowCount = candidates.length + pasteWeightedPortfolioCandidates.length + keptGeneratedCandidateRows.length;

    return [
      {
        id: "history",
        title: "Confirm draw history",
        detail: realHistory.length
          ? `${realHistory.length} real draw${realHistory.length === 1 ? "" : "s"} loaded; latest ${mostRecentDrawDateLabel}.`
          : "Load a real CSV history before using evidence panels or generation weights.",
        status: realHistory.length ? "Ready" : "Review",
        tone: realHistory.length ? "ready" : "review",
        href: "#panel-draw-history-manager",
        actionLabel: "Open history",
      },
      {
        id: "window",
        title: "Set WFMQYH",
        detail: activeWindowDetail,
        status: realFilteredHistory.length ? "Ready" : "Review",
        tone: realFilteredHistory.length ? "ready" : "review",
        href: "#panel-windowed-draw-filtering",
        actionLabel: "Open WFMQYH",
      },
      {
        id: "signals",
        title: "Review evidence panels",
        detail: "Inspect Signals and Validation before treating any number or constraint as useful evidence.",
        status: realFilteredHistory.length ? "Review" : "Needs history",
        tone: realFilteredHistory.length ? "review" : "optional",
        href: "#workflow-signals",
        actionLabel: "Open signals",
      },
      {
        id: "selection",
        title: "Choose numbers to include or exclude",
        detail: guidedSelectionSummary,
        status: generationForcedNumbers.length || allExclusions.length || userSelectedNumbers.length || autoExcludeUnselected ? "Set" : "Optional",
        tone: generationForcedNumbers.length || allExclusions.length || userSelectedNumbers.length || autoExcludeUnselected ? "ready" : "optional",
        href: "#panel-user-selected-numbers",
        actionLabel: "Open selections",
      },
      {
        id: "constraints",
        title: "Review generation constraints",
        detail: guidedConstraintSummary,
        status: guidedConstraintFragments.length ? "Active" : "Review",
        tone: guidedConstraintFragments.length ? "ready" : "review",
        href: "#panel-candidate-generation-influences",
        actionLabel: "Open setup",
      },
      {
        id: "generate",
        title: "Generate and inspect candidates",
        detail: generationRowCount
          ? `${generationRowCount} candidate row${generationRowCount === 1 ? "" : "s"} available across generated, paste-weighted, or kept rows.`
          : "Generate candidates only after the active setup summary matches what you intended.",
        status: generationRowCount ? "Rows ready" : "Next",
        tone: generationRowCount ? "ready" : "review",
        href: "#panel-generated-candidates",
        actionLabel: "Open generator",
      },
      {
        id: "journal",
        title: "Save a prediction before the draw",
        detail: "Use Prediction Journal to capture the setup and hypothesis before real results arrive.",
        status: "Recommended",
        tone: "review",
        href: "#panel-prediction-journal",
        actionLabel: "Open journal",
      },
    ];
  }, [
    allExclusions.length,
    autoExcludeUnselected,
    forceUserSelectedNumbers,
    candidates.length,
    customWindowDateRangeLabel,
    generationForcedNumbers.length,
    guidedConstraintFragments.length,
    guidedConstraintSummary,
    guidedSelectionSummary,
    historyWindowName,
    keptGeneratedCandidateRows.length,
    mostRecentDrawDateLabel,
    pasteWeightedPortfolioCandidates.length,
    realFilteredHistory.length,
    realHistory.length,
    userSelectedNumbers.length,
  ]);

  const guidedPostDrawSteps = useMemo<GuidedWorkflowStep[]>(() => [
    {
      id: "post-history",
      title: "Enter the actual draw",
      detail: "Add the official result to Draw History Manager, then let real-history panels refresh from the saved CSV.",
      status: "After draw",
      tone: "after",
      href: "#panel-draw-history-manager",
      actionLabel: "Open history",
    },
    {
      id: "post-prize",
      title: "Prize check candidate rows",
      detail: "Use Manual Prize Check in Generated Candidates after the result is known; prize checking is not part of pre-draw setup.",
      status: "After draw",
      tone: "after",
      href: "#panel-generated-candidates",
      actionLabel: "Open prize check",
    },
    {
      id: "post-score",
      title: "Score saved predictions",
      detail: "Use Compare active entries to latest draw and journal scorecards to record hit, partial, miss, and replay-prize evidence.",
      status: "After draw",
      tone: "after",
      href: "#panel-prediction-journal",
      actionLabel: "Open scorecard",
    },
    {
      id: "post-diary",
      title: "Record lessons learned",
      detail: "Add diary notes for recurring draw-context observations such as draw ordinal, weekday, SDE1/HC3, drought, or DGA patterns.",
      status: "After draw",
      tone: "after",
      href: "#panel-research-diary",
      actionLabel: "Open diary",
    },
  ], []);

  return (
    <PanelFavoritesProvider favoritePanelIds={favoritePanelIds} onToggleFavorite={toggleFavoritePanel}>
    <div className="windfall-app-shell">
      <ToastContainer position="top-right" duration={1600} />
      <header className="windfall-app-header">
        <div>
          <h1 className="windfall-app-title">Weekday Windfall</h1>
          <div className="windfall-app-subtitle">Set Generator · for entertainment use only</div>
        </div>
        <div className="windfall-app-actions">
          <HigButton
            className="windfall-trace-toggle"
            variant={traceVerbose ? "primary" : "secondary"}
            aria-label="Verbose trace"
            aria-pressed={traceVerbose}
            onClick={() => setTraceVerbose(current => !current)}
          >
            Trace verbose: {traceVerbose ? "On" : "Off"}
          </HigButton>
        <a
          href="/user-manual.html"
          target="_blank"
          rel="noopener noreferrer"
          className="windfall-primary-button"
          aria-label="Open user manual in a new tab"
        >
          Manual
        </a>
        </div>
      </header>

      <div
        data-testid="draw-history-provenance"
        role="status"
        className={`windfall-provenance-strip ${drawHistoryProvenance.analysisReady ? "windfall-provenance-strip--ready" : "windfall-provenance-strip--warning"}`}
      >
        <b>Data provenance:</b> {drawHistoryProvenance.headline}. {drawHistoryProvenance.detail}{" "}
        Active window: {activeWindowProvenance.realDraws} real / {activeWindowProvenance.totalDraws} loaded.
        {drawHistoryProvenance.warning ? <> <b>Warning:</b> {drawHistoryProvenance.warning}</> : null}
      </div>

      <div role="status" data-testid="csv-target-startup-status" style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8, margin: "8px 0", color: "#526070", fontSize: 12 }}>
        <span style={{ minWidth: 0, flex: "1 1 240px", overflowWrap: "anywhere" }}><strong>CSV target:</strong> {csvHistoryTarget.message}</span>
        {csvHistoryTarget.target ? <HigButton size="compact" onClick={() => void csvHistoryTarget.reload()}>
          {csvHistoryTarget.needsReconnect ? "Reconnect CSV" : "Reload CSV target"}
        </HigButton> : null}
      </div>

      <GuidedWorkflowPanel
        setupSummary={guidedSetupSummary}
        preDrawSteps={guidedPreDrawSteps}
        postDrawSteps={guidedPostDrawSteps}
      />

      {history.length === 0 && startupHistoryChoice?.source === "none" && (
        <section
          data-testid="startup-history-choice"
          role="alert"
          style={{
            display: "grid",
            gap: 10,
            margin: "12px 0",
            padding: 14,
            border: "1px solid #f0c36d",
            borderRadius: 8,
            background: "#fff8e6",
            color: "#4a3410",
          }}
        >
          <div>
            <div style={{ fontWeight: 800, fontSize: 15 }}>No draw history loaded</div>
            <div style={{ marginTop: 3, fontSize: 13, lineHeight: 1.45 }}>
              The default history file <code>src/windfall_history_lottolyzer.csv</code> could not be loaded with valid real draws. {startupHistoryChoice.reason}
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              style={{ minHeight: 34, padding: "7px 12px", fontWeight: 700 }}
            >
              Use another CSV/JSON file
            </button>
            <button
              type="button"
              onClick={handleUseSimulatedStartupHistory}
              style={{ minHeight: 34, padding: "7px 12px" }}
            >
              Load simulated demo rows
            </button>
          </div>
          <div style={{ fontSize: 12, lineHeight: 1.45, color: "#6f531e" }}>
            Simulated rows are marked as simulated and are not treated as real historical evidence by the app’s real-history diagnostics.
          </div>
        </section>
      )}

      <AppWorkflowNav />
      <PanelSearchBox />

      <PanelFavoritesStrip
        favoritePanelIds={favoritePanelIds}
        onClearFavorites={() => setFavoritePanelIds([])}
      />

      <WorkflowAnchor
        id="workflow-history"
        title="History & Window"
        summary="Load, validate, and choose the active draw window before interpreting any downstream signal."
      />

      <CollapsibleSection key="draw-history-manager" panelId="draw-history-manager" title={<b>Draw History Manager ({history.length} draws • latest {mostRecentDrawDateLabel}{isHistoryRefreshPending ? " • refreshing analyses" : ""})</b>} defaultOpen={false} deferContentWhileCollapsed>
        {/* In-app CSV updater */}
        <DrawHistoryManager
          csvTarget={csvHistoryTarget.target}
          onCsvTargetSelected={csvHistoryTarget.remember}
          onForgetCsvTarget={csvHistoryTarget.forget}
          csvPathHint="Bundled fallback: src/windfall_history_lottolyzer.csv"
          currentRows={rowsFromDraws(history)}
          mainCount={6}
          suppCount={2}
          minNumber={1}
          maxNumber={45}
          onDrawsUpdated={(rows, summaryMessage) => {
            const ordered = drawsFromRows(rows);
            commitHistory(ordered);
            setTrace(t => [...t, `[TRACE] ${summaryMessage ?? "Added/updated draw via CSV panel."} History now ${ordered.length} draws.`]);
          }}
        />
        <DrawHistoryIntegrityPanel
          rows={rowsFromDraws(history)}
          onApplyRows={(rows, summaryMessage) => {
            const ordered = drawsFromRows(rows);
            commitHistory(ordered);
            setTrace((t) => [...t, `[TRACE] ${summaryMessage} History now ${ordered.length} draws.`]);
          }}
          mainCount={6}
          suppCount={2}
          minNumber={1}
          maxNumber={45}
        />
        <DrawHistoryTable draws={filteredHistory} ogaHistory={realFilteredHistory} ogaScores={pastOGAScores} />
        <div style={{ marginTop: 8 }}>
          <button onClick={() => fileInputRef.current?.click()} style={{ marginRight: 8, marginBottom: 5 }}>
            Import Draws (CSV/JSON)
          </button>
          <button
            onClick={() =>
              fetchDraws({
                apiUrl: API_URL,
                minValidDraws: MIN_VALID_DRAWS,
                numMains: NUM_MAINS,
                mainMin: MAIN_MIN,
                mainMax: MAIN_MAX,
                setHistory: commitHistory,
                setTrace: setTraceMaybe,
                setHighlights,
                rng: getUniqueRandomNumbers,
                strictValidateDraws,
                currentHistory: history,
              })
            }
            style={{ marginRight: 8, marginBottom: 5 }}
          >
            Re-fetch Draws
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.json"
            style={{ display: "none" }}
            onChange={handleFileUpload}
          />
        </div>
      </CollapsibleSection>

      <CollapsibleSection
        key="windowed-draw-filtering"
        panelId="windowed-draw-filtering"
        title={<b>Windowed Draw Filtering (WFMQYH)</b>}
        defaultOpen={false}
        deferContentWhileCollapsed
        headerActions={<HigButton size="compact" variant="secondary" onClick={handleViewEvidencePortfolio}>Evidence Portfolio</HigButton>}
      >
        {(() => (
          <>
            <div
              style={{
                marginBottom: 12,
                border: "1px solid #eee",
                padding: 14,
                borderRadius: 7,
                background: "#f4f9ff",
                display: "flex",
                flexWrap: "wrap",
                gap: 16,
                alignItems: "center",
              }}
            >
              {/* NEW MODE TOGGLE */}
              <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                <label>
                  <input type="radio" checked={drawWindowMode === "lastN"} onChange={() => setDrawWindowMode("lastN")} />
                  Last N draws
                </label>
                <label>
                  <input type="radio" checked={drawWindowMode === "range"} onChange={() => setDrawWindowMode("range")} />
                  Range (x to y)
                </label>
                {drawWindowMode === "range" && (
                  <>
                    <span>From</span>
                    <input type="number" min={1} max={history.length} value={rangeFrom} onChange={e => setRangeFrom(Number(e.target.value))} style={{ width: 60 }} />
                    <span>to</span>
                    <input type="number" min={1} max={history.length} value={rangeTo} onChange={e => setRangeTo(Number(e.target.value))} style={{ width: 60 }} />
                    <span>(inclusive)</span>
                  </>
                )}
              </div>

              {drawWindowMode === "lastN" && (
                <>
                  <label style={{ fontWeight: "bold", marginRight: 16 }}>
                    <input type="checkbox" checked={windowEnabled} onChange={(e) => setWindowEnabled(e.target.checked)} style={{ marginRight: 7 }} />
                    Enable windowed filtering
                  </label>
                  <span>
                    {WINDOW_OPTIONS.map((opt) => (
                      <label key={opt.key} style={{ marginRight: 14 }}>
                        <input
                          type="radio"
                          name="windowMode"
                          value={opt.key}
                          checked={windowMode === opt.key}
                          disabled={!windowEnabled}
                          onChange={(e) => setWindowMode(e.target.value as any)}
                        />
                        {opt.label}
                      </label>
                    ))}
                  </span>
                  {windowMode === "Custom" && (
                    <span style={{ display: "inline-flex", flexDirection: "column", gap: 3, verticalAlign: "top" }}>
                      <input
                        type="number"
                        aria-label="Custom WFMQYH draw count"
                        min={1}
                        max={Math.max(1, history.length, customDrawCount)}
                        value={customDrawCount}
                        disabled={!windowEnabled}
                        onChange={(e) => setCustomDrawCount(Number(e.target.value))}
                        style={{ width: 70 }}
                        placeholder="Draw count"
                      />
                      <span
                        aria-live="polite"
                        style={{
                          color: "#526070",
                          fontSize: 12,
                          lineHeight: 1.35,
                          maxWidth: 260,
                        }}
                      >
                        {windowEnabled ? customWindowDateRangeLabel : "Custom date range: windowed filtering is off"}
                      </span>
                    </span>
                  )}
                </>
              )}

              <div style={{ marginBottom: 8, fontSize: 15, color: "#1976d2" }}>
                {drawWindowMode === "lastN"
                  ? <>Using last <b>{filteredHistory.length}</b> draws ({history.length - filteredHistory.length + 1} to {history.length})</>
                  : <>Using draws <b>{rangeFrom}</b> to <b>{rangeTo}</b> ({filteredHistory.length} draws)</>
                }
              </div>

              {/* Unified toggles */}
              <span style={{ marginLeft: 12 }}>
                <label style={{ marginRight: 12, display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <input type="checkbox" checked={knobs.enableSDE1} onChange={(e) => setKnobs((prev) => ({ ...prev, enableSDE1: e.target.checked }))} />
                  <span>
                    SDE1
                    <span style={{ fontSize: 11, color: "#555", marginLeft: 6 }}>
                      {sde1Exclusions.length
                        ? `excl ${sde1Exclusions.length}: ${sde1Exclusions.slice().sort((a, b) => a - b).join(", ")}`
                        : "no excl"}
                    </span>
                  </span>
                </label>
                <label style={{ marginRight: 12, display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <input type="checkbox" checked={knobs.enableHC3} onChange={(e) => setKnobs((prev) => ({ ...prev, enableHC3: e.target.checked }))} />
                  <span>
                    HC3
                    <span style={{ fontSize: 11, color: "#555", marginLeft: 6 }}>
                      {hc3Exclusions.length
                        ? `excl ${hc3Exclusions.length}: ${hc3Exclusions.slice().sort((a, b) => a - b).join(", ")}`
                        : "no excl"}
                    </span>
                  </span>
                </label>
                <label>
                  <input type="checkbox" checked={knobs.enableOGA} onChange={(e) => setKnobs((prev) => ({ ...prev, enableOGA: e.target.checked }))} style={{ marginRight: 6 }} />
                  OGA
                </label>
              </span>
            </div>

            {/* Status badges */}
            <div style={{ marginBottom: 8, fontSize: 15, color: "#1976d2", display: "flex", gap: 12, flexWrap: "wrap" }}>
              <span>
                {drawWindowMode === "lastN"
                  ? <>Using last <b>{activeWindowSize}</b> draws</>
                  : <>Using draws <b>{rangeFrom}</b> to <b>{rangeTo}</b> ({activeWindowSize} draws)</>
                }
              </span>
              <span>{knobs.enableSDE1 ? (<span style={{ background: "#ffe6cc", color: "#a04c00", padding: "1px 6px", borderRadius: 4 }}>SDE1 Active</span>) : (<span style={{ background: "#f2f2f2", color: "#555", padding: "1px 6px", borderRadius: 4 }}>SDE1 Off</span>)}</span>
              <span>{knobs.enableHC3 ? (<span style={{ background: "#e8f5e9", color: "#2e7d32", padding: "1px 6px", borderRadius: 4 }}>HC3 Active</span>) : (<span style={{ background: "#f2f2f2", color: "#555", padding: "1px 6px", borderRadius: 4 }}>HC3 Off</span>)}</span>
              <span>{knobs.enableOGA ? (<span style={{ background: "#e8eefc", color: "#1a4fa3", padding: "1px 6px", borderRadius: 4 }}>OGA On</span>) : (<span style={{ background: "#f2f2f2", color: "#555", padding: "1px 6px", borderRadius: 4 }}>OGA Off</span>)}</span>
            </div>

            {windowEnabled && activeWindowSize < 10 && (
              <div style={{ color: "#d32f2f", fontWeight: "bold", fontSize: 14 }}>
                Warning: Too few draws selected. Increase window for reliability.
              </div>
            )}

            {/* User Exclusions */}
            <div style={{ marginTop: 8 }}>
              <b>User Exclusions:</b>
              <div style={{ marginTop: 6, display: "flex", gap: 8, flexWrap: "wrap", fontSize: 11, color: "#555" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 6px", borderRadius: 999, border: "1px solid #90caf9", background: "#e8f0fe", color: "#1565c0" }}>
                  <span style={{ fontWeight: 700 }}>M</span>
                  Manual
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 6px", borderRadius: 999, border: "1px dashed #f9a825", background: "#fff8e1", color: "#8d6e00" }}>
                  <span style={{ fontWeight: 700 }}>B</span>
                  Main bucket derived
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 6px", borderRadius: 999, border: "1px solid #f9a8d4", background: "#fdf2f8", color: "#9d174d" }}>
                  <span style={{ fontWeight: 700 }}>H</span>
                  Hot/Cold excluded
                </span>
                {autoExcludeUnselected && (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 6px", borderRadius: 999, border: "1px solid #bdbdbd", background: "#f5f5f5", color: "#616161" }}>
                    <span style={{ fontWeight: 700 }}>A</span>
                    Auto from unselected
                  </span>
                )}
                {knobs.enableSDE1 && (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 6px", borderRadius: 999, border: "1px solid #fdba74", background: "#fff7ed", color: "#9a3412" }}>
                    <span style={{ fontWeight: 700 }}>S</span>
                    SDE1
                  </span>
                )}
                {knobs.enableHC3 && (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 6px", borderRadius: 999, border: "1px solid #86efac", background: "#f0fdf4", color: "#166534" }}>
                    <span style={{ fontWeight: 700 }}>C</span>
                    HC3
                  </span>
                )}
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 6px", borderRadius: 999, border: "1px solid #ce93d8", background: "#f3e5f5", color: "#7b1fa2" }}>
                  <span aria-hidden="true">🔒</span>
                  Locked while another exclusion rule is active
                </span>
              </div>
              <div
                style={{
                  display: "flex",
                  gap: 8,
                  overflowX: "auto",
                  whiteSpace: "nowrap",
                  paddingTop: 6,
                  paddingBottom: 4,
                  borderTop: "1px dashed #ddd",
                  marginTop: 6,
                }}
              >
                {Array.from({ length: 45 }, (_, i) => i + 1).map((n) => {
                  const isManualExcluded = manualExcludedSet.has(n);
                  const isHotColdExcluded = hotColdExcludedSet.has(n);
                  const isBucketDerivedExcluded = bucketAutoExcludedSet.has(n);
                  const isAutoSelectionExcluded = autoSelectionExcludedSet.has(n);
                  const isSde1Excluded = sde1ExcludedSet.has(n);
                  const isHc3Excluded = hc3ExcludedSet.has(n);
                  const isLockedByActiveRule = selectionUnavailableSet.has(n) && !isManualExcluded;
                  const checked = selectionUnavailableSet.has(n);
                  const sourceBadges = [
                    isManualExcluded ? { label: "M", title: "Manual exclusion", color: "#1565c0", background: "#e8f0fe", border: "#90caf9" } : null,
                    isHotColdExcluded ? { label: "H", title: "Excluded from Hot/Cold row selection", color: "#9d174d", background: "#fdf2f8", border: "#f9a8d4" } : null,
                    isBucketDerivedExcluded ? { label: "B", title: "Derived from main bucket constraints", color: "#8d6e00", background: "#fff8e1", border: "#f9a825" } : null,
                    isAutoSelectionExcluded ? { label: "A", title: "Auto excluded because unselected numbers are being excluded", color: "#616161", background: "#f5f5f5", border: "#bdbdbd" } : null,
                    isSde1Excluded ? { label: "S", title: "Excluded by active SDE1", color: "#9a3412", background: "#fff7ed", border: "#fdba74" } : null,
                    isHc3Excluded ? { label: "C", title: "Excluded by active HC3", color: "#166534", background: "#f0fdf4", border: "#86efac" } : null,
                  ].filter((badge): badge is { label: string; title: string; color: string; background: string; border: string } => badge !== null);
                  const hasRuleSource = sourceBadges.some((badge) => badge.label !== "M");
                  const cellBorder = isManualExcluded && hasRuleSource
                    ? "1px solid #8e24aa"
                    : isManualExcluded
                      ? "1px solid #90caf9"
                      : isBucketDerivedExcluded
                        ? "1px dashed #f9a825"
                        : isSde1Excluded
                          ? "1px solid #fdba74"
                          : isHc3Excluded
                            ? "1px solid #86efac"
                            : isHotColdExcluded
                              ? "1px solid #f9a8d4"
                        : isAutoSelectionExcluded
                          ? "1px solid #bdbdbd"
                          : "1px solid transparent";
                  const cellBackground = isManualExcluded && hasRuleSource
                    ? "#f3e5f5"
                    : isManualExcluded
                      ? "#e8f0fe"
                      : isBucketDerivedExcluded
                        ? "#fff8e1"
                        : isSde1Excluded
                          ? "#fff7ed"
                          : isHc3Excluded
                            ? "#f0fdf4"
                            : isHotColdExcluded
                              ? "#fdf2f8"
                        : isAutoSelectionExcluded
                          ? "#f5f5f5"
                          : "transparent";
                  const titleParts = [
                    `Exclude ${n}`,
                    isManualExcluded ? "Manual" : null,
                    isHotColdExcluded ? "Hot/Cold excluded" : null,
                    isBucketDerivedExcluded ? "Main bucket derived" : null,
                    isAutoSelectionExcluded ? "Auto from unselected" : null,
                    isSde1Excluded ? "SDE1" : null,
                    isHc3Excluded ? "HC3" : null,
                    isLockedByActiveRule ? "Locked while another active exclusion rule is enforcing this number" : null,
                  ].filter(Boolean);
                  return (
                    <label
                      key={n}
                      style={{
                        display: "inline-flex",
                        flexDirection: "column",
                        alignItems: "center",
                        minWidth: 32,
                        padding: "4px 3px",
                        borderRadius: 6,
                        border: cellBorder,
                        background: cellBackground,
                        cursor: isLockedByActiveRule ? "not-allowed" : "pointer",
                        opacity: isLockedByActiveRule ? 0.9 : 1,
                      }}
                      title={titleParts.join(" • ")}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isLockedByActiveRule}
                        aria-label={isLockedByActiveRule ? `Exclude ${n} (locked by active exclusion rule)` : `Exclude ${n}`}
                        style={{ accentColor: isBucketDerivedExcluded && !isManualExcluded ? "#f9a825" : "#1976d2", cursor: isLockedByActiveRule ? "not-allowed" : "pointer" }}
                        onChange={() => {
                          if (isLockedByActiveRule) return;
                          setExcludedNumbers((prev) =>
                            prev.includes(n) ? prev.filter((x) => x !== n) : [...prev, n]
                          );
                        }}
                      />
                      <span style={{ fontSize: 11, marginTop: 2, display: "inline-flex", alignItems: "center", gap: 3 }}>
                        {n}
                        {isLockedByActiveRule && <span aria-hidden="true" title="Locked by active exclusion rule" style={{ fontSize: 10 }}>🔒</span>}
                      </span>
                      {sourceBadges.length > 0 && (
                        <span style={{ display: "flex", gap: 2, marginTop: 2, flexWrap: "wrap", justifyContent: "center" }}>
                          {sourceBadges.map((badge) => (
                            <span
                              key={`${n}-${badge.label}`}
                              title={badge.title}
                              style={{
                                minWidth: 14,
                                height: 14,
                                padding: "0 3px",
                                borderRadius: 999,
                                fontSize: 9,
                                lineHeight: "14px",
                                textAlign: "center",
                                fontWeight: 700,
                                color: badge.color,
                                background: badge.background,
                                border: `1px solid ${badge.border}`,
                              }}
                            >
                              {badge.label}
                            </span>
                          ))}
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>

              {(knobs.enableSDE1 || knobs.enableHC3) && (
                <div
                  style={{
                    marginTop: 10,
                    fontSize: 12,
                    color: "#333",
                    background: "#f8f9fb",
                    border: "1px solid #eee",
                    borderRadius: 6,
                    padding: 8,
                  }}
                >
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>Auto exclusions</div>
                  <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                    <div>
                      <div style={{ color: knobs.enableSDE1 ? "#a04c00" : "#888" }}>
                        SDE1 {knobs.enableSDE1 ? `(${sde1Exclusions.length})` : "(off)"}
                      </div>

              {mainConstraintAutoExclusions.shouldApply && (
                <div
                  style={{
                    marginTop: 10,
                    fontSize: 12,
                    color: "#333",
                    background: "#f8f9fb",
                    border: "1px solid #eee",
                    borderRadius: 6,
                    padding: 8,
                  }}
                >
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>
                    Main bucket auto exclusions ({mainConstraintAutoExclusions.excludedNumbers.length})
                  </div>
                  <div style={{ color: "#555", marginBottom: 4 }}>
                    Enabled main-bucket maxima sum to {mainConstraintAutoExclusions.totalSelectedMax}, so zero/off buckets are treated as exclusions during generation.
                  </div>
                  <div style={{ maxWidth: 720 }}>
                    {mainConstraintAutoExcludedLabel || "— none —"}
                  </div>
                  <div style={{ maxWidth: 720, marginTop: 4 }}>
                    {mainConstraintAutoExclusions.excludedNumbers.length
                      ? mainConstraintAutoExclusions.excludedNumbers.join(", ")
                      : "— none —"}
                  </div>
                </div>
              )}
                      <div style={{ maxWidth: 360 }}>
                        {sde1Exclusions.length
                          ? sde1Exclusions.slice().sort((a, b) => a - b).join(", ")
                          : "— none —"}
                      </div>
                    </div>
                    <div>
                      <div style={{ color: knobs.enableHC3 ? "#2e7d32" : "#888" }}>
                        HC3 {knobs.enableHC3 ? `(${hc3Exclusions.length})` : "(off)"}
                      </div>
                      <div style={{ maxWidth: 360 }}>
                        {hc3Exclusions.length
                          ? hc3Exclusions.slice().sort((a, b) => a - b).join(", ")
                          : "— none —"}
                      </div>
                    </div>
                  </div>
                  <div style={{ marginTop: 4, color: "#666" }}>
                    These numbers are automatically excluded when the respective toggles are on.
                  </div>
                </div>
              )}
            </div>
          </>
        ))()}
      </CollapsibleSection>

      <CollapsibleSection
        key="departures-trial-log"
        panelId="departures-trial-log"
        title={<b>Departures versus the tool shortlist</b>}
        summaryHint="Pre-registered: do your swaps beat the drought shortlist?"
        defaultOpen={false}
        deferContentWhileCollapsed
      >
        <IntuitionTrialPanel
          history={realHistory}
          targetDrawDate={planningDrawContext.targetDrawDate}
          drawOrdinal={planningDrawContext.targetDrawOrdinal}
          onTrace={(line) => setTraceMaybe((lines) => [...lines, line])}
        />
      </CollapsibleSection>


      <CollapsibleSection key="number-trends" panelId="number-trends" title={<b>Number Trends Table</b>} summaryHint="Click a number to mark for forced inclusion" defaultOpen={false} deferContentWhileCollapsed>
        <NumberTrendsTable
          history={realFilteredHistory}
          allHistory={realHistory}
          strictDroughtNumbers={realHistory.length ? strictDroughtQuotaShortlist.numbers : undefined}
          empiricalDroughtNumbers={realFilteredHistory.length ? empiricalDroughtQuotaShortlist.numbers : undefined}
          onToggle={(n) => {
            if (selectionUnavailableSet.has(n)) return;
            setTrendSelectedNumbers(prev => prev.includes(n) ? prev.filter(x => x !== n) : [...prev, n]);
          }}
          selected={trendSelectedNumbers}
          externalSelectedNumbers={numberTrendExternalSelectedNumbers}
          externalSelectedLabel="other forced selections"
          excludedNumbers={selectionUnavailableNumbers}
          latestNeighbourDraw={previousNeighbourLatestDraw}
        />
        <div style={{ fontSize: 12, color: "#888", marginBottom: 8 }}>
          Colored rows indicate numbers you have selected for forced inclusion.
        </div>
      </CollapsibleSection>

      <WorkflowAnchor
        id="workflow-signals"
        title="Signals"
        summary="Review observed history, diagnostic rankings, and model evidence before using those signals in generation."
      />

      <CollapsibleSection panelId="odd-even-ratio-filters" title={<b>Draw Composition Quotas</b>} summaryHint="Odd/even ratios, repetition shapes and exact terminal runs · real WFMQYH" defaultOpen={false} deferContentWhileCollapsed>
        <div style={{ marginBottom: 8 }}>
          <label style={{ fontWeight: "bold", display: "inline-block", marginRight: 16 }}>
            <input
              type="radio"
              checked={drawWindowMode === "lastN"}
              onChange={() => setDrawWindowMode("lastN")}
            />
            Last N draws
          </label>
          <label style={{ fontWeight: "bold", display: "inline-block", marginRight: 16 }}>
            <input
              type="radio"
              checked={drawWindowMode === "range"}
              onChange={() => setDrawWindowMode("range")}
            />
            Range (x to y)
          </label>
          {drawWindowMode === "range" && (
            <>
              <span>From</span>
              <input type="number" aria-label="Composition history range from draw" min={1} max={history.length} value={rangeFrom} onChange={e => setRangeFrom(Number(e.target.value))} style={{ width: 60 }} />
              <span>to</span>
              <input type="number" aria-label="Composition history range to draw" min={1} max={history.length} value={rangeTo} onChange={e => setRangeTo(Number(e.target.value))} style={{ width: 60 }} />
              <span>(inclusive)</span>
            </>
          )}
        </div>
        <div className="draw-composition-quotas">
        <section aria-labelledby="composition-odd-even-heading">
        <h3 id="composition-odd-even-heading">Odd/Even Ratios</h3>
        <p style={{ fontSize: 12, color: "#475569", lineHeight: 1.45 }}>
          Historical source: {historyWindowName} · {realFilteredHistory.length} real draws, measured over all eight drawn numbers (mains + supps).
          Source shares describe observed history, not winning probabilities. Selecting ratios changes candidate quotas, not the source counts.
        </p>
        {mainsOnlyRatioOptions.length > 0 && (
          <div
            data-testid="odd-even-mains-comparison"
            style={{ fontSize: 12, color: "#475569", lineHeight: 1.5, background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: 10, marginBottom: 10 }}
          >
            <div style={{ fontWeight: 800, color: "#0f172a", marginBottom: 4 }}>
              The same {realFilteredHistory.length} draws measured over the six drawn mains
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {mainsOnlyRatioOptions.map((option) => (
                <span key={option.ratio} style={{ padding: "2px 8px", border: "1px solid #dbe3ec", borderRadius: 999, background: "#fff", fontVariantNumeric: "tabular-nums" }}>
                  <strong>{option.ratio}</strong> {option.percent.toFixed(1)}% ({option.count})
                </span>
              ))}
            </div>
            <div style={{ marginTop: 6 }}>
              A standard entry plays six numbers, so this is the split the line you buy actually has.
              The two measures use different alphabets: 4:4 can describe a draw but never a six-number
              entry. The quotas above still work from the eight-number measure, so a candidate counted
              as 4:4 becomes a 3:3, 4:2 or 2:4 line once its two supplementary slots are set aside.
            </div>
          </div>
        )}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", marginBottom: 10 }}>
          <button
            type="button"
            onClick={handleSelectAllRatios}
            disabled={useTrickyRule || ratioOptionValues.length === 0 || allVisibleRatiosSelected}
            title={useTrickyRule ? "Turn off Tricky Rule before selecting odd/even ratios" : "Select all odd/even ratios currently observed in the active window"}
            style={{
              minHeight: 32,
              padding: "6px 11px",
              border: "1px solid #cbd5e1",
              borderRadius: 8,
              background: useTrickyRule || ratioOptionValues.length === 0 || allVisibleRatiosSelected ? "#f1f5f9" : "#fff",
              color: useTrickyRule || ratioOptionValues.length === 0 || allVisibleRatiosSelected ? "#94a3b8" : "#174ea6",
              fontWeight: 800,
              cursor: useTrickyRule || ratioOptionValues.length === 0 || allVisibleRatiosSelected ? "not-allowed" : "pointer",
            }}
          >
            Select all observed
          </button>
          <span style={{ fontSize: 12, color: "#64748b" }}>
            {selectedRatios.length}/{ratioOptionValues.length} ratios selected
          </span>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          {ratioOptions.map(({ ratio, count }) => {
            const selected = selectedRatios.includes(ratio);
            const activeShare = activeOddEvenRatioShares[ratio] ?? 0;
            const target = activeOddEvenRatioQuotas[ratio] ?? 0;
            return (
              <label
                key={ratio}
                style={{
                  minHeight: 44,
                  padding: "7px 10px",
                  border: `1px solid ${selected ? "#93c5fd" : "#dbe3ec"}`,
                  borderRadius: 7,
                  background: selected ? "#eff6ff" : "#fff",
                  opacity: useTrickyRule ? 0.4 : 1,
                  display: "grid",
                  gridTemplateColumns: "auto 1fr",
                  columnGap: 7,
                  alignItems: "center",
                }}
              >
                <input
                  type="checkbox"
                  checked={selected}
                  onChange={() => handleRatioToggle(ratio)}
                  disabled={useTrickyRule}
                  aria-label={`${ratio} odd/even ratio`}
                  style={{ margin: 0 }}
                />
                <span>
                  <strong>{ratio}</strong>
                  <span style={{ display: "block", fontSize: 11, color: "#64748b" }}>
                    Source: {count} draw{count === 1 ? "" : "s"} · {realFilteredHistory.length ? `${(count / realFilteredHistory.length * 100).toFixed(1)}%` : "share unavailable"}
                  </span>
                  {selected && !useTrickyRule && (
                    <span style={{ display: "block", fontSize: 11, color: "#174ea6", fontWeight: 800 }}>
                      Active: {activeShare.toFixed(1)}% · quota target {target}/{oddEvenQuotaRequested}
                    </span>
                  )}
                </span>
              </label>
            );
          })}
        </div>
        <div aria-live="polite" style={{ fontSize: 12, color: "#475569", marginTop: 10, lineHeight: 1.45 }}>
          {rwr45Enabled
            ? useTrickyRule
              ? "Odd/even selections are paused by Tricky Rule. RwR45 bypasses Tricky Rule and uses its original random coverage. Turn Tricky Rule off to apply your ratios."
              : selectedRatios.length
                ? "RwR45 allocates 7 rows across the selected ratios using rebalanced WFMQYH shares and largest-remainder rounding. Small shares can receive 0 rows. Forced numbers, exclusions and enabled constructive monthly counts still apply; global main reuse is permitted if needed and disclosed in Trace. Later filters can reduce final rows."
              : "RwR45 has no selected odd/even ratios. Original random coverage is used unless a selected-number terminal template is active."
            : selectedRatios.length > 0
              ? "Selected ratios are rebalanced to 100% from their relative WFMQYH draw counts. Deselecting a ratio redistributes its share; it does not reduce the requested candidate count. Integer quota targets use largest-remainder rounding. Later filters can still cause a reported shortfall."
              : "No odd/even quota is active. Select one or more ratios to allocate 100% of the requested candidates across them."}
          {" "}Ratios apply to all 8 numbers. Only ratios observed in the active real WFMQYH window are shown.
        </div>
        </section>
        {rwR45Composition && <div style={{ fontSize: 12, color: "#475569", marginBottom: 10 }} aria-label="Last RwR45 odd/even output">
          <strong>Last RwR45 ratios:</strong>{" "}{Object.entries(rwR45Composition.ratioCounts).map(([ratio, count]) => `${ratio}: ${count}/${rwR45Composition.rows.length} rows`).join("; ") || "None"}.
          {" "}{rwR45Composition.context}. Actual output only; selected quotas unchanged.
        </div>}
        <TerminalCompositionPlanner runs={terminalRunRuleOptions} shapes={terminalShapeQuotaOptions} linked={terminalRunShapeLinkActive}
          bypassed={rwr45Enabled} {...terminalPlannerContext} selectedRatios={selectedRatios} observedRatios={ratioOptionValues}
          preview={terminalPlanPreview} busy={isGenerating || isBatching || isBatchSessionRunning}
          simpleSetup={{ active: terminalSimpleSetup.active, canUndo: terminalSimpleSetup.canUndo, status: terminalSimpleSetup.status,
            onApply: () => terminalSimpleSetup.apply(selectedTerminalRuns), onUndo: terminalSimpleSetup.undo }}
          blockers={generationPreflight.blockers} onEnabledChange={setTerminalRunRuleEnabled}
          onIntentChange={intent => { setTerminalRunMode(intent === "together" ? "requireAll" : "allocation"); setTerminalRunAllocationBasis(intent === "alternatives" ? "equal" : "history"); }}
          onShapeModeChange={mode => {
            setTerminalRunShapeLinkEnabled(mode === "linked");
            if (mode === "linked") setTerminalRunRuleEnabled(true);
            else handleTerminalShapeEnabled(mode === "independent");
          }}
          onRunsChange={setSelectedTerminalRuns} onRatiosChange={setSelectedRatios} />
        <TerminalRunQuotaControls plannerManaged options={terminalRunRuleOptions} sourceDraws={terminalRunHistoryEvidence.draws} requested={numCandidates} bypassed={rwr45Enabled}
          outputSnapshot={rwR45Composition}
          choiceContext={terminalPlannerContext} busy={isGenerating || isBatching || isBatchSessionRunning}
          onAllObservedChange={setTerminalRunUseAllObserved}
          shapeLink={{ enabled: terminalRunShapeLinkEnabled, active: terminalRunShapeLinkActive,
            matchingDraws: terminalShapeLinkEvidence?.matchingDraws ?? 0, shapeCount: terminalShapeLinkEvidence?.selectedShapes.length ?? 0,
            error: terminalShapeLinkEvidence?.error ?? null, onChange: handleTerminalRunShapeLink }}
          onChange={(options) => {
            setTerminalRunRuleEnabled(options.enabled);
            if (!terminalRunUseAllObserved) {
              setTerminalRunMode(options.mode); setSelectedTerminalRuns(options.selectedRuns);
              setTerminalRunAllocationBasis(options.allocationBasis ?? "history");
            }
          }} />
        <TerminalShapeQuotaControls options={terminalShapeQuotaOptions} requested={numCandidates} bypassed={rwr45Enabled}
          outputSnapshot={rwR45Composition}
          onEnabledChange={handleTerminalShapeEnabled} onSelectionChange={handleTerminalShapeSelection}
          onSelectionModeChange={setTerminalShapeSelectionMode}
          onEditIndependently={() => setTerminalRunShapeLinkEnabled(false)}
          busy={isGenerating || isBatching || isBatchSessionRunning}
          compatibleShapes={terminalCompatibleShapes}
          onAllocationBasisChange={setTerminalShapeAllocationBasis}
          linkedEvidence={terminalShapeLinkEvidence ?? undefined} />
        </div>
      </CollapsibleSection>

      <CollapsibleSection panelId="odd-even-ratio-cadence" title={<b>Odd/Even Ratio Cadence</b>} summaryHint="Observed ratio timeline and intervals" defaultOpen={false} deferContentWhileCollapsed>
        <PanelHistoryScope history={realFilteredHistory} allHistory={realHistory} panelLabel="Odd/Even Ratio Cadence">
          {({ draws, sourceLabel }) => <OddEvenRatioCadencePanel draws={draws} historyScopeLabel={sourceLabel} />}
        </PanelHistoryScope>
      </CollapsibleSection>

      <CollapsibleSection panelId="supplementary-appearance-rankings" title={<b>Supplementary Appearance Rankings</b>}
        summaryHint="Supp counts and ranks · All History, WFMQYH and selected month · observe-only" defaultOpen={false} deferContentWhileCollapsed>
        <SupplementaryAppearancePanel history={history} windowHistory={realFilteredHistory} windowLabel={historyWindowName} auditReviewRequest={supplementaryRoleAuditRequest}
          suppExcludedNumbers={suppExcludedNumbers} onToggleSuppExcluded={toggleSuppExcludedNumber} />
      </CollapsibleSection>

      <CollapsibleSection
        panelId="scoring-system-diagnostics"
        title={<b>Scoring System Diagnostics</b>}
        summaryHint={scoringGenerationInfluence === "off"
          ? "observe-only base, full-history, and WFMQYH scores"
          : `generation influence: ${formatScoringInfluenceLabel(scoringGenerationInfluence)}`}
        defaultOpen={false}
        deferContentWhileCollapsed
      >
        <ScoringSystemDiagnosticsPanel
          realHistory={realHistory}
          realFilteredHistory={realFilteredHistory}
          generationInfluence={scoringGenerationInfluence}
        />
      </CollapsibleSection>

      <CollapsibleSection panelId="survival-analyzer" title={<b>Survival Analyzer</b>} defaultOpen={false} deferContentWhileCollapsed>
        <SurvivalAnalyzer
          history={baselineHistory}
          excludedNumbers={allExclusions}
          probabilityHeading="Empirical appearance diagnostics by number:"
          externalWindowSize={baselineHistory.length}
          historyScopeLabel={baselineHistoryScopeLabel}
          enableSDE1Global={knobs.enableSDE1}
          enableHC3Global={knobs.enableHC3}
          hideBiasToggles={true}
          forcedNumbers={generationForcedNumbers}
          selectedCheckNumbers={selectedNumbers}
          focusNumber={focusNumber}
          highlightColor="#3BD759"
          onSelectionChange={setSelectedNumbers}
          patternsSelected={selectedWindowPatterns}
          terminalDigitBoost={terminalDigitBoost}
          onTrace={appendGenerationTrace}
        />
      </CollapsibleSection>

      <CollapsibleSection panelId="temperature-transition" title={<b>Temperature Transition</b>} defaultOpen={false} deferContentWhileCollapsed>
        <TemperatureTransitionPanel
          history={baselineHistory}
          historyScopeLabel={baselineHistoryScopeLabel}
          activeWindowHistory={realFilteredHistory}
          activeWindowScopeLabel={`Current WFMQYH window (${realFilteredHistory.length} real draws)`}
          selectedNumbers={userSelectedNumbers}
          alpha={0.25}
          metric={tempMetric}
          buckets={10}
          bucketStops={[0.05, 0.12, 0.20, 0.30, 0.42, 0.55, 0.68, 0.82, 0.92]}
          hybridWeight={0.6}
          emaNormalize="per-number"
          enforcePeaks={true}
          trendLookback={4}
          trendDelta={0.02}
          trendReversal={true}
        />
      </CollapsibleSection>

      <CollapsibleSection panelId="monte-carlo-analyzer" title={<b>Monte Carlo Analyzer</b>} defaultOpen={false} deferContentWhileCollapsed>
        <MonteCarloPanel
          history={realFilteredHistory}
          historyScopeLabel={`Current WFMQYH window (${realFilteredHistory.length} real draws)`}
          enableSDE1={knobs.enableSDE1}
          excludedNumbers={allExclusions}
          trendWeights={trendWeights}
          defaultWindow={activeWindowSize}
          showSimulation={true}
          forcedNumbers={generationForcedNumbers}
          externalFocusNumber={focusNumber}
          onFocusChange={setFocusNumber}
        />
      </CollapsibleSection>

      <CollapsibleSection
        panelId="drought-break-shortlist"
        title={<b>Drought-break shortlist (mains + supps)</b>}
        summaryHint={`Strict drought support · forced selections ${droughtBreakSelectedNumbers.length}/${MAX_DROUGHT_BREAK_FORCED_NUMBERS}`}
        defaultOpen={false}
        deferContentWhileCollapsed
      >
        <DroughtHazardPanel
          history={realFilteredHistory}
          fullHistory={realHistory}
          baselineHistory={baselineHistory}
          baselineHistoryScopeLabel={baselineHistoryScopeLabel}
          wfmqyhHistoryScopeLabel={`Current WFMQYH window (${realFilteredHistory.length} real draw${realFilteredHistory.length === 1 ? "" : "s"})`}
          top={STRICT_DROUGHT_QUOTA_TOP_K}
          title="Drought-break shortlist (mains + supps)"
          bucketLabels={monthlyBucketLabels}
          targetDrawDate={planningDrawContext.targetDrawDate}
          targetMonthLabel={planningDrawContext.targetMonthLabel}
          targetDrawOrdinal={planningDrawContext.targetDrawOrdinal}
          targetMonthExpectedDrawCount={planningDrawContext.targetMonthExpectedDrawCount}
          forcedNumbers={droughtBreakSelectedNumbers}
          excludedNumbers={selectionUnavailableNumbers}
          maxForcedSelections={MAX_DROUGHT_BREAK_FORCED_NUMBERS}
          onToggleNumber={toggleDroughtBreakSelectedNumber}
          onClearForcedNumbers={() => setDroughtBreakSelectedNumbers([])}
        />
      </CollapsibleSection>

      <CollapsibleSection panelId="most-likely-not-drawn" title={<b>Most Likely NOT Drawn</b>} defaultOpen={false} deferContentWhileCollapsed>
        <MostLikelyNotDrawnPanel history={realFilteredHistory} allHistory={realHistory} title="Most Likely NOT Drawn" />
      </CollapsibleSection>

      <WorkflowAnchor
        id="workflow-validation"
        title="Validation"
        summary="Use backtests and diagnostics to separate promising evidence from pattern noise before trusting a workflow."
      />

      <CollapsibleSection panelId="research-diary" title={<b>Research Diary & Draw Reminders</b>} summaryHint="observe-only recurring draw-context reminders" defaultOpen={false} deferContentWhileCollapsed>
        <ResearchDiaryPanel
          history={realHistory}
          getSetupSnapshot={() => buildSnapshot({ includePanelFavorites: true })}
          sde1Hc3Backtest={sde1Hc3ContextBacktest}
          showTitle={false}
        />
      </CollapsibleSection>

      <CollapsibleSection panelId="backtest-validation" title={<b>Backtest Validation</b>} defaultOpen={false} deferContentWhileCollapsed>
        <BacktestPanel history={baselineHistory} historyScopeLabel={baselineHistoryScopeLabel} />
      </CollapsibleSection>

      <CollapsibleSection
        panelId="batch-prize-null"
        title={<b>Batch Prize Check</b>}
        summaryHint="prizes won beside the prizes chance expects"
        defaultOpen={false}
        deferContentWhileCollapsed
      >
        <BatchPrizeNullPanel history={realHistory} generatedRows={batchPrizeGeneratedRows} />
      </CollapsibleSection>

      <CollapsibleSection
        panelId="strict-drought-shortlist-replay"
        title={<b>Strict Drought Shortlist Replay</b>}
        summaryHint="no-lookahead drought-break validation"
        defaultOpen={false}
        deferContentWhileCollapsed
      >
        <DroughtBacktestPanel history={baselineHistory} historyScopeLabel={baselineHistoryScopeLabel} />
      </CollapsibleSection>

      <CollapsibleSection
        panelId="settings-sensitivity-replay"
        title={<b>Settings Sensitivity Replay</b>}
        summaryHint="Retrospective target-draw scoring without changing generation"
        defaultOpen={false}
        deferContentWhileCollapsed
      >
        <SettingsSensitivityReplayPanel
          history={realHistory}
          activeHistory={realFilteredHistory}
          generatedCandidates={candidates}
          pasteWeightedCandidates={pasteWeightedPortfolioCandidates}
          historyScopeLabel={`Current WFMQYH window (${realFilteredHistory.length} real draw${realFilteredHistory.length === 1 ? "" : "s"})`}
        />
      </CollapsibleSection>

      <CollapsibleSection panelId="previous-neighbour-backtest" title={<b>Previous ±1/±2 Neighbour Diagnostics</b>} summaryHint="observe-only adjacent-neighbour diagnostics" defaultOpen={false} deferContentWhileCollapsed>
        <PreviousNeighbourBacktestPanel
          draws={realFilteredHistory}
          fullHistory={history}
          auditDraws={baselineHistory}
          auditHistoryScopeLabel={baselineHistoryScopeLabel}
          atlasAnalysis={previousNeighbourAtlasAnalysis}
          scope={previousNeighbourAtlasScope}
          onScopeChange={setPreviousNeighbourAtlasScope}
          rulesEnabled={neighbourRulesEnabled}
          onRulesEnabledChange={handleNeighbourRulesEnabled}
          atlasHistorySource={previousNeighbourAtlasHistorySource}
          onAtlasHistorySourceChange={setPreviousNeighbourAtlasHistorySource}
          planningTargetDate={planningDrawContext.targetDrawDate}
          planningTargetDrawOrdinal={planningDrawContext.targetDrawOrdinal}
          planningTargetMonthExpectedDrawCount={planningDrawContext.targetMonthExpectedDrawCount}
          liveNeighbourMode={latestNeighbourSupportMode}
          liveNeighbourEnabled={latestNeighbourSupportEnabled}
          liveExactCountsLabel={latestNeighbourExactCounts && formatLatestNeighbourExactCounts(latestNeighbourExactCounts)}
          userSelectedNumbers={userSelectedNumbers}
          excludedNumbers={selectionUnavailableNumbers}
          onToggleUserSelectedNumber={toggleSharedUserSelectedNumber}
        />
      </CollapsibleSection>

      <CollapsibleSection
        panelId="consecutive-run-monthly-watch"
        title={<b>Consecutive Run Monthly Watch</b>}
        summaryHint="observe-only mains + supps first-occurrence evidence"
        defaultOpen={false}
        deferContentWhileCollapsed
      >
        <ConsecutiveRunMonthlyWatchPanel analysis={consecutiveRunMonthlyWatch} />
      </CollapsibleSection>

      <CollapsibleSection panelId="trend-ratio-history" title={<b>Trend Ratio Diagnostics (Up / Down / Flat, mains + supps)</b>} defaultOpen={false} deferContentWhileCollapsed>
        <TrendRatioHistoryPanel
          stats={historicalTrendRatioStats}
          allowedTrendRatios={allowedTrendRatios}
          toggleTrendRatio={toggleTrendRatio}
          lookback={trendLookback}
          threshold={trendThreshold}
          drawsConsidered={trendRatioEligibleDraws}
          windowDraws={realFilteredHistory.length}
        />
      </CollapsibleSection>

      <CollapsibleSection panelId="group-pattern-analyzer" title={<b>Group Pattern Analyzer</b>} defaultOpen={false} deferContentWhileCollapsed>
        <GroupPatternPanel key={zpaReloadKey} history={realFilteredHistory} groups={custom} />
        <GlobalZoneWeighting />
      </CollapsibleSection>

      <CollapsibleSection panelId="pattern-stats" title={<b>Historical Draw Composition</b>} summaryHint="Observe-only local history comparison" defaultOpen={false} deferContentWhileCollapsed>
        <PanelHistoryScope history={realFilteredHistory} allHistory={realHistory} panelLabel="Historical Draw Composition">
          {({ draws, sourceLabel }) => <PatternStatsPanel draws={draws} historyScopeLabel={sourceLabel} selectedNumbers={userSelectedNumbers} />}
        </PanelHistoryScope>
      </CollapsibleSection>

      <CollapsibleSection panelId="number-group-frequency-audit" title={<b>Number-Group Frequency Audit</b>} summaryHint="observe-only group-frequency replay, mains + supps" defaultOpen={false} deferContentWhileCollapsed>
        <NumberGroupFrequencyAuditPanel history={history} today={planningDrawContext.todayIso} />
      </CollapsibleSection>

      <CollapsibleSection panelId="number-frequency" title={<b>Number Frequency</b>} summaryHint="compact, collapsed" defaultOpen={false} deferContentWhileCollapsed>
        <PanelHistoryScope history={realFilteredHistory} allHistory={realHistory} panelLabel="Number Frequency">
          {({ draws, allDraws, sourceLabel }) => <div style={{ overflowX: "auto", fontSize: 12, marginTop: 8 }}>
            <NumberFrequencyPanel draws={draws} allDraws={allDraws} historyScopeLabel={sourceLabel} />
          </div>}
        </PanelHistoryScope>
      </CollapsibleSection>

      <CollapsibleSection panelId="draw-bucket-patterns" title={<b>Draw Bucket Patterns</b>} summaryHint="terminal digits, main+supp" defaultOpen={false}>
        <div style={{ marginTop: 8 }}>
          <DrawBucketPatternPanel
            draws={realFilteredHistory}
            allDraws={realHistory}
            planningMonthLabel={planningDrawContext.targetMonthLabel}
            planningMonthExpectedDrawCount={planningDrawContext.targetMonthExpectedDrawCount}
            planningMonthIsReset={planningDrawContext.isPlanningReset}
            generationInfluenceEnabled={drawBucketPatternInfluenceEnabled}
            onGenerationInfluenceEnabledChange={setDrawBucketPatternInfluenceEnabled}
            onGenerationInfluenceRowsChange={setDrawBucketPatternInfluenceRows}
          />
        </div>
      </CollapsibleSection>

      <CollapsibleSection panelId="ending-digit-sequences" title={<b>Ending Digit Sequences</b>} summaryHint="within-draw motifs and cross-draw terminal transitions" defaultOpen={false} deferContentWhileCollapsed>
        <div style={{ marginTop: 8 }}>
          <EndingDigitSequencePanel
            draws={realFilteredHistory}
            allDraws={realHistory}
            currentMonthKey={planningDrawContext.todayMonthLabel}
            stageIdealDrawState={stageIdealDrawState}
            terminalDigitBoost={{ value: terminalDigitBoost, onChange: changeTerminalDigitBoost }}
          />
        </div>
      </CollapsibleSection>

      <CollapsibleSection panelId="adjacent-combos" title={<b>Adjacent Combos (Pairs / Triples)</b>} summaryHint="Runs, gaps, recent streaks" defaultOpen={false} deferContentWhileCollapsed>
        <AdjacentCombosPanel history={realFilteredHistory} allHistory={realHistory} />
      </CollapsibleSection>

      <CollapsibleSection panelId="window-stats" title={<b>Window Stats (Low/Mid/High, Odd/Even, Sum)</b>} summaryHint="Local history · shared sum and pattern controls" defaultOpen={false} deferContentWhileCollapsed>
        <PanelHistoryScope history={realFilteredHistory} allHistory={realHistory} panelLabel="Window Stats">
          {({ draws }) => <div style={{ marginTop: 8 }}>
          <WindowStatsPanel
            draws={draws}
            sumMin={sumFilter.min}
            sumMax={sumFilter.max}
            includeSupp={sumFilter.includeSupp}
            sumFilterEnabled={sumFilter.enabled}
            onSumFilterEnabledChange={(enabled) => setSumFilter((current) => ({ ...current, enabled }))}
            onSumFilterChange={(range) => setSumFilter({ ...range, enabled: true })}
            patternsSelected={selectedWindowPatterns}
            constraintMode={patternConstraintMode}
            patternBoostFactor={patternBoostFactor}
            onConstraintModeChange={setPatternConstraintModeode}
            onPatternBoostFactorChange={setPatternBoostFactor}
            onSumToleranceChange={setPatternSumTolerance}
            sumTolerance={patternSumTolerance}
            onTogglePattern={(p) => {
              setSelectedWindowPatterns(prev => {
                const exists = prev.some(x => (
                  x.low === p.low && x.high === p.high &&
                  x.odd === p.odd && x.even === p.even && x.sum === p.sum
                ));
                return exists
                  ? prev.filter(x => !(
                    x.low === p.low && x.high === p.high &&
                    x.odd === p.odd && x.even === p.even && x.sum === p.sum
                  ))
                  : [...prev, p];
              });
            }}
          />
          </div>}
        </PanelHistoryScope>
      </CollapsibleSection>

      <CollapsibleSection panelId="target-set-quick-stats" title={<b>Target Set Quick Stats</b>} defaultOpen={false} deferContentWhileCollapsed>
        <TargetSetQuickStatsPanel forcedNumbers={generationForcedNumbers} selectedNumbers={userSelectedNumbers} />
      </CollapsibleSection>

      <CollapsibleSection panelId="survival-churn-diagnostic-models" title={<b>Advanced Survival &amp; State Diagnostics</b>} summaryHint="descriptive state and recurrent-gap evidence" defaultOpen={false} deferContentWhileCollapsed>
        <div style={{ marginTop: 12 }}>
          <div style={{ borderLeft: "3px solid #73777f", background: "#f5f5f7", padding: "10px 12px", color: "#3a3a3c", fontSize: 12, lineHeight: 1.5 }}>
            <b>Truthfulness repair:</b> the former churn classifier, return predictor, Cox top-picks, and cross-model consensus have been removed from the active app. They did not have comparable temporally labelled out-of-sample evidence, so their scores could not honestly be combined or described as next-draw predictions. The remaining tables are descriptive diagnostics only.
          </div>

          <UserExclusionsStrip
            title="User Exclusions"
            excludedNumbers={excludedNumbers}
            setExcludedNumbers={setExcludedNumbers}
            orientation="horizontal"
            labelPosition="bottom"
            showClearButton={true}
            monthlyBuckets={monthlyBucketSetsAlways ?? monthlyConstraintPayload?.buckets}
          />

          <PanelHistoryScope history={realFilteredHistory} allHistory={realHistory} panelLabel="Advanced Survival & State Diagnostics">
            {({ draws }) => <>
              <MultiStateChurnPanel history={draws} excludedNumbers={allExclusions} churnThreshold={15} />
              <SurvivalFrailtyPanel history={draws} excludedNumbers={allExclusions} />
            </>}
          </PanelHistoryScope>
        </div>
      </CollapsibleSection>

      <CollapsibleSection panelId="state-presets" title={<b>State Presets</b>} summaryHint="Save and recall all current options" defaultOpen={false} deferContentWhileCollapsed>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", background: "#f7fafe", border: "1px solid #e3f2fd", padding: 10, borderRadius: 6, marginTop: 8 }}>
          <label>
            Preset:
            <select value={selectedPresetId} onChange={(e) => setSelectedPresetId(e.target.value)} style={{ marginLeft: 6, minWidth: 220 }}>
              <option value="">— select —</option>
              {presets.map(p => (<option key={p.id} value={p.id}>{p.name}</option>))}
            </select>
          </label>
          <button onClick={() => { if (!selectedPresetId) return; const p = getPreset(selectedPresetId); if (!p) return; applySnapshot(p.state); }} disabled={!selectedPresetId}>Load</button>
          <button onClick={() => { if (!selectedPresetId) return; const snap = buildSnapshot({ includePanelFavorites: includePanelFavoritesInPreset }); updatePreset(selectedPresetId, snap); setPresets(listPresets()); }} disabled={!selectedPresetId}>Update from current</button>
          <button onClick={() => { if (!selectedPresetId) return; deletePresetLS(selectedPresetId); setPresets(listPresets()); setSelectedPresetId(""); }} disabled={!selectedPresetId}>Delete</button>
          <button onClick={async () => { if (!selectedPresetId) return; const json = exportPresetJSON(selectedPresetId); if (!json) return; const blob = new Blob([json], { type: "application/json" }); const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = "windfall-preset.json"; a.click(); URL.revokeObjectURL(url); }} disabled={!selectedPresetId}>Export</button>
          <span style={{ marginLeft: 12 }}>
            <label>
              New name:
              <input type="text" value={newPresetName} onChange={(e) => setNewPresetName(e.target.value)} placeholder="e.g., Quarter+ZPA-G7" style={{ marginLeft: 6, width: 200 }} />
            </label>
            <button onClick={() => { const name = newPresetName.trim() || `Preset ${presets.length + 1}`; const snap = buildSnapshot({ includePanelFavorites: includePanelFavoritesInPreset }); const created = saveNewPreset(name, snap); setPresets(listPresets()); setSelectedPresetId(created.id); setNewPresetName(""); }} style={{ marginLeft: 8 }}>Save Current</button>
          </span>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12 }}>
            <input
              type="checkbox"
              checked={includePanelFavoritesInPreset}
              onChange={(e) => setIncludePanelFavoritesInPreset(e.target.checked)}
            />
            Include panel favorites in preset
          </label>
          <span style={{ marginLeft: "auto" }}>
            <label style={{ marginRight: 6 }}>
              Import:
              <input type="file" accept=".json,application/json" onChange={(e) => { const f = e.target.files?.[0]; if (!f) return; const reader = new FileReader(); reader.onload = (evt) => { const text = String(evt.target?.result || ""); const imported = importPresetJSON(text); if (imported) { setPresets(listPresets()); setSelectedPresetId(imported.id); } }; reader.readAsText(f); e.currentTarget.value = ""; }} style={{ marginLeft: 6 }} />
            </label>
          </span>
        </div>
      </CollapsibleSection>

      <CollapsibleSection panelId="trend-ratio-filter" title={<b>Trend Ratio Filter (UP / DOWN / FLAT)</b>} defaultOpen={false} deferContentWhileCollapsed>
        <div style={{ marginTop: 6, fontSize: 11, color: "#555" }}>
          Use the Add/On controls in Trend Ratio Diagnostics to toggle active U/D/F ratio filtering. Default state is off; selected ratios are passed into generation and shown in Trace.
        </div>
      </CollapsibleSection>

      <CollapsibleSection panelId="parameter-search" title={<b>Parameter Search</b>} defaultOpen={false} deferContentWhileCollapsed>
        <ParameterSearchPanel
          userSelectedNumbers={userSelectedNumbers}
          weightedTargets={weightedTargets}
          forcedNumbers={generationForcedNumbers}
          excludedNumbers={allExclusions}
          recentSignal={temperatureSignal}
          conditionalProb={ conditionalProb}
          onAdoptParameters={p => setBatesParams(p)}
          onProbabilityUpdate={p => setProbOverlay(p)}
        />
      </CollapsibleSection>

      <CollapsibleSection panelId="bates-weighting" title={<b>Bates Weighting Panel</b>} defaultOpen={false}>
        <BatesPanel
          excludedNumbers={allExclusions}
          forcedNumbers={generationForcedNumbers}
          recentSignal={temperatureSignal}
          conditionalProb={conditionalProb}
          controlledParams={batesParams}
          onParamsChange={p => setBatesParams(p)}
          probabilityOverlay={probOverlay}
          onDiagnostics={() => {}}
          terminalDigitBoost={terminalDigitBoost}
          onTrace={appendGenerationTrace}
        />
      </CollapsibleSection>

      <CollapsibleSection panelId="weighted-target-list" title={<b>Weighted Target List</b>} defaultOpen={false} deferContentWhileCollapsed>
        <WeightedTargetListPanel userSelectedNumbers={userSelectedNumbers} weightedTargets={weightedTargets} setWeightedTargets={setWeightedTargets} />
      </CollapsibleSection>

      <CollapsibleSection panelId="modulation-diagnostics" title={<b>Modulation Diagnostics</b>} defaultOpen={false} deferContentWhileCollapsed>
        <ModulationDiagnosticsPanel diagnostics={null} currentBatesParams={batesParams as any} />
      </CollapsibleSection>

      <CollapsibleSection panelId="monthly-overlap" title={<b>Monthly Numbers Overlap</b>} defaultOpen={false} summaryHint="Selected draw vs earlier draws each month" deferContentWhileCollapsed>
        <MonthlyOverlapPanel
          history={realHistory}
          today={planningDrawContext.today}
          onUseUndrawnNumbers={useUndrawnNumbersAsSelection}
        />
      </CollapsibleSection>

      <CollapsibleSection panelId="monthly-first-last-hits" title={<b>Monthly First ↔ Last Draw Hits</b>} defaultOpen={false} summaryHint="Hits between first & last draw within / across months" deferContentWhileCollapsed>
        <MonthlyFirstLastPanel history={realHistory} />
      </CollapsibleSection>

      <CollapsibleSection panelId="monthly-draws-summary" title={<b>Monthly Draws Summary</b>} defaultOpen={false} summaryHint="All drawn numbers per month with counts">
        <MonthlyDrawsSummaryPanel
          rwR45Composition={rwR45Composition}
          history={realHistory}
          today={planningDrawContext.today}
          sde1Hc3Advice={sde1Hc3ContextBacktest.advice}
          neighbourAtlasEvidence={previousNeighbourAtlasEvidence}
          monthlyTransitionInfluenceProfile={monthlyBucketTransitionGovernorProfile}
          monthlyTransitionBypassed={rwr45Enabled}
          onEditMonthlyTransitionInfluence={navigateToMonthlyTransitionEvidence}
          onConstraintsChange={handleMonthlyConstraintsChange}
          onUseSelectedNumbers={(nums) => setUserSelectedNumbers(removeUserExcludedNumbers(nums, selectionUnavailableNumbers))}
          excludedNumbers={selectionUnavailableNumbers}
          constructiveFillEnabled={monthlyConstructiveEnabled}
          onConstructiveFillChange={setMonthlyConstructiveEnabled}
          onBatchGenerateBucketMixes={handleBatchGenerateBucketMixes}
          bucketMixBatchRunning={isBucketMixBatchRunning}
          bucketMixBatchMessage={bucketMixBatchMessage}
          bucketMixBatchProgress={bucketMixBatchProgress}
          onBucketInfoChange={handleMonthlyBucketInfoChange}
          onBucketSetsChange={handleMonthlyBucketSetsChange}
          onAvgBucketsChange={handleMonthlyAvgBucketsChange}
          onIdealDrawStateChange={handleMonthlyIdealDrawStateChange}
          onStageIdealDrawStateChange={handleStageIdealDrawStateChange}
          stageExpectedDrawCount={stageExpectedDrawCount}
          onStageExpectedDrawCountChange={setStageExpectedDrawCount}
          onAppliedBucketMixTargetChange={handleAppliedBucketMixTargetChange}
          onSimulateNumbers={handleSimulateAcceptanceNeeds}
        />
      </CollapsibleSection>

      <CollapsibleSection panelId="monthly-bucket-transition-lab" title={<b>Monthly Bucket Transition Lab</b>} defaultOpen={false} summaryHint="Observe bucket movement, survival, and month-length differences" deferContentWhileCollapsed>
        <MonthlyBucketTransitionLabPanel
          history={realHistory}
          monthlyTransitionInfluenceProfile={monthlyBucketTransitionGovernorProfile}
          monthlyTransitionBypassed={rwr45Enabled}
          onEditMonthlyTransitionInfluence={navigateToMonthlyTransitionEvidence}
          originProfile={{ profile: monthlyOriginProfile, enabled: monthlyOriginEnabled, onEnabledChange: setMonthlyOriginEnabled, busy: isGenerating || isBatching || isBatchSessionRunning,
            planning: monthlyOriginPlanning, onTargetModeChange: setMonthlyOriginTargetMode,
            onScopeChange: setMonthlyOriginScope, generationError: monthlyOriginError ?? (monthlyOriginEnabled ? generationPreflight.blockers.map(issue => issue.message).join(" ") : undefined) }}
        />
      </CollapsibleSection>

      <CollapsibleSection panelId="decade-monthly-bucket-watch" title={<b>Decade × Monthly Bucket Watch</b>} defaultOpen={false} summaryHint="observe-only group counts with no generation influence" deferContentWhileCollapsed>
        <DecadeMonthlyBucketWatchPanel history={realHistory} today={planningDrawContext.todayIso} />
      </CollapsibleSection>

      <CollapsibleSection panelId="month-end-carry-over-buckets" title={<b>Month-End Carry-Over Buckets</b>} defaultOpen={false} summaryHint="Last draw → first draw by monthly frequency bucket" deferContentWhileCollapsed>
        <MonthEndCarryOverBucketsPanel
          history={realHistory}
          selectedBoostNumbers={selectedCarryOverBoostNumbers}
          excludedNumbers={selectionUnavailableNumbers}
          onToggleBoostNumber={toggleSelectedCarryOverBoostNumber}
        />
      </CollapsibleSection>

      <CollapsibleSection panelId="monthly-digit-occurrences" title={<b>Monthly 1-Digit vs 2-Digit Occurrences</b>} defaultOpen={false} summaryHint="Monthly counts for numbers 1–9 versus 10–45" deferContentWhileCollapsed>
        <MonthlyDigitOccurrencePanel history={realHistory} />
      </CollapsibleSection>

      <CollapsibleSection panelId="hot-cold-ranking" title={<b>Hot vs Cold Ranking</b>} defaultOpen={false} summaryHint="Historical vs recent vs weighted number heat" deferContentWhileCollapsed>
        <HotColdRankingPanel
          settings={hotColdRankingSettings}
          onSettingsChange={setHotColdRankingSettings}
          history={realHistory}
          wfmqyhWindowSize={activeWindowSize}
          forcedNumbers={hotColdForcedNumbers}
          excludedNumbers={hotColdExcludedNumbers}
          lockedExcludedNumbers={selectionUnavailableNumbers}
          onToggleForcedNumber={toggleHotColdForcedNumber}
          onToggleExcludedNumber={toggleHotColdExcludedNumber}
        />
      </CollapsibleSection>

      <CollapsibleSection
        panelId="next-draw-evidence-ensemble"
        title={<b>Next-Draw Evidence Ensemble (6+2)</b>}
        summaryHint="observe-only fixed model and no-lookahead replay"
        defaultOpen={false}
      >
        <NextDrawEvidenceEnsemblePanel
          history={realHistory}
          unavailableNumbers={selectionUnavailableNumbers}
          onUseNumbers={handleUseNextDrawEvidenceNumbers}
          onDraftPrediction={handleNextDrawEvidenceJournalDraft}
          onResultChange={setNextDrawEvidenceResultForConfluence}
        />
      </CollapsibleSection>

      <CollapsibleSection
        panelId="signal-confluence-ledger"
        title={<b>Signal Confluence / Number Consensus Ledger</b>}
        summaryHint="observe-only cross-panel number support"
        defaultOpen={false}
        deferContentWhileCollapsed
      >
        <SignalConfluencePanel
          activeHistory={realFilteredHistory}
          allHistoryDrawCount={realHistory.length}
          latestDrawDate={previousNeighbourLatestDraw?.date}
          targetDrawDate={planningDrawContext.targetDrawDate}
          latestNeighbourMode={latestNeighbourSupportMode}
          latestNeighbourRows={previousNeighbourConstraintRows}
          strictDroughtNumbers={strictDroughtQuotaEligibleNumbers}
          empiricalDroughtNumbers={empiricalDroughtQuotaEligibleNumbers}
          sharedAnalysisSelectionNumbers={selectedNumbers}
          hotColdRows={portfolioHotColdRows}
          hotColdScopeLabel={hotColdScopeLabel}
          onEditHotColdSettings={navigateToHotColdSettings}
          drawBucketPatternRows={signalConfluenceDrawBucketPatternRows}
          scoringNumberRows={signalConfluenceScoringNumberRows}
          selectionInsightRows={selectionInsightsPredictedCompanionRows}
          nextDrawEvidenceResult={nextDrawEvidenceResultForConfluence}
          neighbourAtlasEvidence={previousNeighbourAtlasEvidence}
          monthlyBuckets={monthlyBucketSetsAlways ?? monthlyConstraintPayload?.buckets ?? null}
          userSelectedNumbers={userSelectedNumbers}
          forcedNumbers={generationForcedNumbers}
          excludedNumbers={allExclusions}
          signalConfluenceForcedNumbers={signalConfluenceForcedNumbers}
          onToggleForcedNumber={toggleSignalConfluenceForcedNumber}
          maxForcedNumbers={8}
        />
      </CollapsibleSection>

      <CollapsibleSection
        panelId="prediction-journal"
        title={<b>Prediction Journal & Scorecard</b>}
        summaryHint="observe-only saved hypotheses and post-draw scorecard"
        defaultOpen={false}
        open={predictionJournalOpen}
        onOpenChange={setPredictionJournalOpen}
        deferContentWhileCollapsed
        headerActions={
          <>
            <HigButton
              size="compact"
              variant="secondary"
              onClick={handleViewPredictionEntries}
              title="Open saved prediction journal entries without opening the draft form"
            >
              View Entries
            </HigButton>
            <HigButton
              size="compact"
              variant="primary"
              onClick={() => handleNewPredictionDraft()}
              title="Open the journal and prefill a new prediction from the current app setup"
            >
              New Prediction
            </HigButton>
            <HigButton size="compact" variant="secondary" onClick={() => handleNewPredictionDraft("playedGames")}>
              Paste Games
            </HigButton>
          </>
        }
      >
        <PredictionJournalPanel
          history={realHistory}
          onSimulatePredictorGame={handleSimulatePredictorGame}
          onSimulateEvidencePortfolioCandidate={handleSimulateEvidencePortfolioCandidate}
          activeEvidencePortfolioSimulationKey={simulatedDraw?.evidencePortfolioSimulationKey}
          getSetupSnapshot={() => buildSnapshot({ includePanelFavorites: true, includeDerivedPredictionEvidence: true })}
          newPredictionDraft={predictionJournalDraftRequest}
          viewEntriesRequestId={predictionJournalEntriesRequestId || undefined}
          captureSession={journalCaptureSession}
          onSimulateGame={handleSimulateJournalGame}
          lineNumberSources={lineNumberSources}
        />
      </CollapsibleSection>

      <CollapsibleSection
        panelId="evidence-portfolio"
        title={<b>Evidence Portfolio</b>}
        summaryHint="four frozen candidate roles and forward family audit"
        defaultOpen={false}
        deferContentWhileCollapsed
      >
        <EvidencePortfolioPanel
          history={realHistory}
          activeHistory={realFilteredHistory}
          targetDate={planningDrawContext.targetDrawDate}
          windowLabel={historyWindowName}
          forcedNumbers={generationForcedNumbers}
          excludedNumbers={allExclusions}
          getSetupSnapshot={() => buildSnapshot({ includePanelFavorites: true, includeDerivedPredictionEvidence: true })}
          onSave={handleSaveEvidencePortfolio}
          onViewJournal={handleViewPredictionEntries}
          onSimulate={handleSimulateEvidencePortfolioCandidate}
          activeSimulationKey={simulatedDraw?.evidencePortfolioSimulationKey}
          terminalDigitBoost={terminalDigitBoost}
          onTrace={appendGenerationTrace}
        />
      </CollapsibleSection>

      <WorkflowAnchor
        id="workflow-generation"
        title="Generation"
        summary="Create, compare, compress, and simulate candidate sets while keeping generation rules visible."
      />

          <CollapsibleSection panelId="windfall-predictor" title="Windfall Predictor" summaryHint="entertainment-only experimental suggestions and real-outcome review" defaultOpen={false} deferContentWhileCollapsed>
        <WindfallPredictorPanel history={realHistory} targetDate={planningDrawContext.targetDrawDate}
          compositionInput={predictorCompositionInput}
          forced={generationForcedNumbers} excluded={allExclusions} onSave={handleSaveWindfallPredictor}
          onViewJournal={handleViewPredictionEntries} onSimulate={handleSimulatePredictorGame}
          terminalDigitBoost={terminalDigitBoost} onTrace={appendGenerationTrace} />
      </CollapsibleSection>

      <CollapsibleSection panelId="user-selected-numbers" title={<b>User Selected Numbers</b>} defaultOpen={false}>
        <UserSelectedNumbersPanel
          userSelectedNumbers={userSelectedNumbers}
          setUserSelectedNumbers={setUserSelectedNumbers}
          excludedNumbers={selectionUnavailableNumbers}
          externalSelectedNumbers={generationForcedNumbers}
          externalSelectedLabel="shared forced-inclusion controls"
          forcedInclusionSources={forcedInclusionSources}
          numberConstraintSummary={renderNumberConstraintSummary()}
          onReviewForcedInclusions={() => navigateToGenerationSetupSummaryTarget("forcedExcluded")}
          autoExcludeUnselected={autoExcludeUnselected}
          onToggleAutoExclude={setAutoExcludeUnselected}
          forceSelected={forceUserSelectedNumbers}
          onToggleForceSelected={setForceUserSelectedNumbers}
          pooledForcedNumbers={generationForcedNumbers}
          otherForcedHolders={forcedInclusionSources
            .filter((source) => source.label !== "User Selected Numbers" && source.numbers.length > 0)
            .map((source) => ({ label: source.label, count: source.numbers.length }))}
          monthlyBuckets={monthlyBucketSetsAlways ?? monthlyConstraintPayload?.buckets ?? null}
          onSimulate={(nums) => {
            if (!nums || nums.length < 6) {
              setSimulatedDraw(null);
              setSimSource('none');
              setSimCandidateIdx(null);
              return;
            }
            const main = nums.slice(0, 6).sort((a, b) => a - b);
            const supp = nums.slice(6, 8).sort((a, b) => a - b);
            setSimulatedDraw({ main, supp, date: "UserSim", isSimulated: true } as any);
            setSimSource('user');
            setSimCandidateIdx(null);
            scrollToDGA();
          }}
          onClear={() => {
            setSimulatedDraw(null);
            setSimSource('none');
            setSimCandidateIdx(null);
          }}
          isSimulatingUser={simSource === 'user'}
        />
      </CollapsibleSection>

      <CollapsibleSection panelId="selection-insights" title={<b>Selection Insights</b>} defaultOpen={false} deferContentWhileCollapsed>
        <div style={{ marginTop: 8 }}>
          <label style={{ fontSize: 12 }}>
            <input
              type="checkbox"
              checked={insightsEnabled}
              onChange={(e) => setInsightsEnabled(e.target.checked)}
              style={{ marginRight: 6 }}
            />
            Show Selection Insights
          </label>
        </div>

        {insightsEnabled && (
          <div className="windfall-selection-insights-grid">
            <SelectionInsightsNeighbourAtlasCard
              evidence={previousNeighbourAtlasEvidence}
              selected={selectionInsightsAnchorNumbers}
            />
            {/* Windowed (WFMQYH) version */}
            <div className="windfall-selection-insights-card">
              <div className="windfall-selection-insights-card__title">Windowed (WFMQYH)</div>
              <div style={{ fontSize: 11, color: "#64748b", lineHeight: 1.4, margin: "0 0 8px" }}>
                Anchors: {selectionInsightsAnchorNumbers.length
                  ? `${selectionInsightsAnchorNumbers.join(", ")} (manual selections plus active forced inclusions)`
                  : "none yet"}
              </div>
              <SelectionInsightsPanel
                history={realFilteredHistory}
                selected={selectionInsightsAnchorNumbers}
                topKTriplets={10}
                historyWindowName={`${historyWindowName} (WFMQYH)`}
                ogaHistory={realFilteredHistory}
                autoComputeOGARaw={false}
                lazyThreshold={400}
                useIdleCallback={true}
              />
            </div>

            {/* All History version */}
            <div className="windfall-selection-insights-card">
              <div className="windfall-selection-insights-card__title">All History</div>
              <div style={{ fontSize: 11, color: "#64748b", lineHeight: 1.4, margin: "0 0 8px" }}>
                Anchors: {selectionInsightsAnchorNumbers.length
                  ? `${selectionInsightsAnchorNumbers.join(", ")} (manual selections plus active forced inclusions)`
                  : "none yet"}
              </div>
              <SelectionInsightsPanel
                history={realHistory}
                selected={selectionInsightsAnchorNumbers}
                topKTriplets={10}
                historyWindowName={`All History`}
                ogaHistory={realHistory}
                autoComputeOGARaw={false}
                lazyThreshold={400}
                useIdleCallback={true}
              />
            </div>

            <div className="windfall-selection-insights-card">
              <div className="windfall-selection-insights-card__title">Predicted</div>
              <SelectionInsightsPredictionPanel
                windowAnalytics={selectionInsightsWindowAnalytics}
                allHistoryAnalytics={selectionInsightsAllHistoryAnalytics}
                title="Predicted"
              />
            </div>
            <SelectionInsightsSuppPairs
              selected={selectionInsightsAnchorNumbers}
              activeHistory={realFilteredHistory}
              fullHistory={realHistory}
              historyWindowName={historyWindowName}
            />
            <SupplementaryPolicyReplayCard fullHistory={realHistory} activeDrawCount={realFilteredHistory.length} />
          </div>
        )}
      </CollapsibleSection>

      <CollapsibleSection
            panelId="candidate-generation-influences"
            title={<b>Candidate Generation Setup</b>}
            summaryHint="Configure filters, weighting, evidence, and forced/excluded numbers before generation"
            defaultOpen={false}
          >
            <div className="windfall-generation-setup-summary-strip" aria-label="Active generation setup summary">
              {generationSetupSummaryItems.map((item) => (
                <HigButton
                  key={item.key}
                  size="compact"
                  variant="quiet"
                  className="windfall-generation-setup-summary-chip"
                  onClick={() => navigateToGenerationSetupSummaryTarget(item.target)}
                  aria-label={`${item.targetLabel}. Current summary: ${item.text}`}
                  title={item.targetLabel}
                >
                  <span>{item.text}</span>
                  <span className="windfall-generation-setup-summary-chip__arrow" aria-hidden="true">›</span>
                </HigButton>
              ))}
            </div>

            <div className="windfall-generation-setup-stack">
              <InlineCollapsibleCard
                id={ACTIVE_SETUP_PROVENANCE_TARGET_IDS.geometryPattern}
                title="Engine & Ranking"
                subtitle="Ranking references, OGA forecast bias, diagnostic influence, recency weighting, and GPWF controls."
                collapsedSummary={`Numbers ${formatScoringInfluenceLabel(scoringGenerationInfluence)} · D1 SGI ${d1TerminalMomentumSgiEnabled ? formatD1TerminalMomentumStrength(d1TerminalMomentumGenerationProfile.internalStrength) : "off"} · Drought ${droughtEvidenceGovernorProfile.summaryLabel} · OGA ${ogaRefMode} · KDE ${enableOGAForecastBias ? "on" : "off"} · λ ${lambdaEnabled ? lambda.toFixed(2) : "off"} · GPWF ${gpwfEnabled ? "on" : "off"}`}
                defaultExpanded={false}
                expanded={engineRankingExpanded}
                onExpandedChange={setEngineRankingExpanded}
              >
                <div className="windfall-engine-ranking-grid">
              <div className="windfall-influence-card windfall-engine-ranking-section">
                <h3 className="windfall-influence-card__title">OGA Reference And Ranking</h3>
                <p className="windfall-influence-card__subtitle">
                  Historical number-group reference settings and ranking weights used when candidates are scored, sorted, and explained.
                </p>
                <label
                  style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8, fontSize: 12.5 }}
                  title="Let the OGA score contribute to how candidates are scored, sorted and explained"
                >
                  <input
                    type="checkbox"
                    checked={knobs.enableOGA}
                    onChange={(event) => setKnobs((current) => ({ ...current, enableOGA: event.target.checked }))}
                  />
                  Use OGA in candidate scoring
                  <InfoHelp label="About using OGA in candidate scoring">
                    Off by default. While off, the settings below still describe the historical
                    reference and are used by the OGA panels and diagnostics, but the OGA score
                    takes no part in ranking candidates: its ranking weight is ignored and no
                    candidate is reordered by it. Turning it on makes the OGA weight count
                    alongside the other ranking weights. OGA is a geometric description of where
                    a set sits against history; a higher score is not a better chance of winning.
                  </InfoHelp>
                </label>
                <div className="windfall-engine-ranking-field-grid">
                  <HigField label="OGA reference" help="Windowed uses the active WFMQYH history. Full History uses every valid draw loaded in the app.">
                    <select
                      value={ogaRefMode}
                      onChange={(e) => setOgaRefMode(e.target.value as any)}
                      style={{ width: "100%" }}
                    >
                      <option value="window">Windowed</option>
                      <option value="all">Full History</option>
                    </select>
                  </HigField>
                  <HigField label="OGA number groups" help="Formerly Windowed Spokes. Splits 1-45 into consecutive number groups for the shared OGA score and its historical distribution. This does not measure angles, distances or symmetry.">
                    <input
                      type="number"
                      min={3}
                      max={15}
                      step={1}
                      value={ogaSpokeCount}
                      onChange={(e) => setOgaSpokeCount(Math.max(1, Math.min(45, Number(e.target.value) || 9)))}
                      style={{ width: "100%" }}
                    />
                  </HigField>
                  <HigField label="OGA Top" help="Post-process count retained by OGA ranking when the OGA path is active.">
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={octagonalTop}
                      onChange={(e) => {
                        const value = Number(e.target.value);
                        if (Number.isFinite(value) && value >= 1) setOctagonalTop(Math.floor(value));
                      }}
                      style={{ width: "100%" }}
                    />
                  </HigField>
                </div>
                <RankingWeightsPanel
                  weights={rankingWeights}
                  setWeights={setRankingWeights}
                  scope="oga"
                  title="OGA Survivor Weight"
                />

                {/* OGA Forecast Bias (KDE) */}
                <OgaForecastBiasControls options={ogaForecastBiasOptions}
                  baselineMode={ogaBaselineMode} referenceDrawCount={ogaForecastBaselineHistory.length}
                  bypassedByRandomCoverage={rwr45Enabled}
                  onEnabledChange={setEnableOGAForecastBias} onBaselineModeChange={setOGABaselineMode}
                  onPreferredBandChange={setOGAPreferredBand} onPreferredDecilesChange={setOGAPreferredDeciles} />
                <InlineCollapsibleCard id="windfall-historical-oga-distribution" title="Historical OGA distribution (advanced)"
                  defaultExpanded={false} collapsedSummary="Retrospective score distribution only. No next-draw prediction or additional generation influence.">
                  <HistoricalOgaDistribution distribution={ogaForecastStats} historyLabel={`${historyWindowName} (WFMQYH)`}
                    referenceLabel={ogaBaselineMode === "all" ? "Full History" : "Windowed (WFMQYH)"}
                    referenceDrawCount={ogaForecastBaselineHistory.length} spokeCount={ogaSpokeCount} />
                </InlineCollapsibleCard>
              </div>

              <div className="windfall-influence-card windfall-engine-ranking-section">
                <h3 className="windfall-influence-card__title">Generation Engine Controls</h3>
                <p className="windfall-influence-card__subtitle">
                  Recency weighting and GPWF frequency weighting used inside the main generation engine.
                </p>
                <div className="windfall-influence-row-list">
                  <HigField
                    id={GENERATION_SETUP_SUMMARY_TARGET_IDS.numbersDiagnostic}
                    label="Numbers diagnostic influence"
                    help="Uses the Numbers ranking from Scoring System Diagnostics as evidence weighting during candidate construction. This is not a probability and does not override legal exclusions or selected quotas."
                  >
                    <select
                      name="scoringGenerationInfluence"
                      value={scoringGenerationInfluence}
                      onChange={(event) => setScoringGenerationInfluence(event.target.value as ScoringGenerationInfluence)}
                      style={{ width: "100%" }}
                    >
                      <option value="off">Off</option>
                      <option value="light">Light</option>
                      <option value="normal">Normal</option>
                      <option value="strong">Strong</option>
                    </select>
                  </HigField>
                  <p className="windfall-engine-ranking-note">
                    Applies Numbers-only evidence weighting before candidate filters run, then uses the mean Numbers score to break survivor-ranking ties. Ratio and terminal-pattern diagnostics are not included; selected constraints still decide which candidates survive.
                  </p>
                  <div className="windfall-engine-ranking-rule" aria-hidden="true" />
                  <label
                    id={GENERATION_SETUP_SUMMARY_TARGET_IDS.d1Sgi}
                    className="windfall-engine-ranking-toggle"
                    tabIndex={-1}
                  >
                    <input
                      type="checkbox"
                      checked={d1TerminalMomentumSgiEnabled}
                      onChange={(event) => setD1TerminalMomentumSgiEnabled(event.target.checked)}
                    />
                    D1 terminal momentum SGI
                  </label>
                  <div style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "4px 8px", alignItems: "center", fontSize: 12, lineHeight: 1.4 }}>
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        borderRadius: 999,
                        border: `1px solid ${d1TerminalMomentumGenerationProfile.enabled ? "#f0abfc" : "#dbe3ec"}`,
                        background: d1TerminalMomentumGenerationProfile.enabled ? "#fdf4ff" : "#f8fafc",
                        color: d1TerminalMomentumGenerationProfile.enabled ? "#86198f" : "#64748b",
                        fontWeight: 900,
                        padding: "2px 8px",
                        whiteSpace: "nowrap",
                      }}
                    >
                      Internal {d1TerminalMomentumSgiEnabled ? formatD1TerminalMomentumStrength(d1TerminalMomentumGenerationProfile.internalStrength) : "Off"}
                    </span>
                    <span style={{ color: "#64748b" }}>
                      {d1TerminalMomentumGenerationProfile.targetDrawNumber
                        ? `${d1TerminalMomentumGenerationProfile.monthLabel} target D${d1TerminalMomentumGenerationProfile.targetDrawNumber} · ${d1TerminalMomentumGenerationProfile.stageMode === "early-unique" ? "early unique expansion" : d1TerminalMomentumGenerationProfile.stageMode === "terminal-momentum" ? "terminal momentum" : d1TerminalMomentumGenerationProfile.stageMode === "closed-review" ? "closed-month review" : "unavailable"}`
                        : "No current-month D1 evidence yet. The switch can be on, but generation receives no D1 SGI weighting until D1 exists."}
                    </span>
                    <span aria-hidden="true" />
                    <span style={{ color: "#64748b" }}>
                      User control is ON/OFF only. Windfall chooses off/light/normal/strong internally from prior-month evidence; this is soft weighting, not a hard filter.
                    </span>
                  </div>
                  <div className="windfall-engine-ranking-rule" aria-hidden="true" />
                  <label className="windfall-engine-ranking-toggle">
                    <input
                      type="checkbox"
                      checked={lambdaEnabled}
                      onChange={(e) => setLambdaEnabled(e.target.checked)}
                    />
                    Lambda recency weighting
                  </label>
                  <HigField label={`Lambda ${lambda.toFixed(2)}`} help="Higher values shift more influence toward recent draws. Disabled means the generator receives no Lambda adjustment.">
                    <HigSlider
                      min={0.2}
                      max={0.99}
                      step={0.01}
                      value={lambda}
                      disabled={!lambdaEnabled}
                      onCommit={setLambda}
                    />
                  </HigField>
                  <div className="windfall-engine-ranking-rule" aria-hidden="true" />
                  <label className="windfall-engine-ranking-toggle">
                    <input
                      type="checkbox"
                      checked={gpwfEnabled}
                      onChange={(e) => setGPWFEnabled(e.target.checked)}
                    />
                    GPWF weighted frequency
                  </label>
                  {(() => {
                    const gpwfMaxWindow = Math.max(3, Math.min(maxGPWFWindow, realFilteredHistory.length || maxGPWFWindow));
                    return (
                      <div className="windfall-engine-gpwf-grid">
                        <HigField label="Window" help={`Recent draws considered, capped at ${gpwfMaxWindow}.`}>
                          <input
                            type="number"
                            min={3}
                            max={gpwfMaxWindow}
                            step={1}
                            value={gpwf_window_size}
                            disabled={!gpwfEnabled}
                            onChange={(e) => setGPWFWindowSize(Math.max(3, Math.min(gpwfMaxWindow, Number(e.target.value) || 3)))}
                            style={{ width: "100%" }}
                          />
                        </HigField>
                        <HigField label="Bias" help="Strength of recent frequency weighting.">
                          <input
                            type="number"
                            min={0}
                            max={1}
                            step={0.01}
                            value={gpwf_bias_factor}
                            disabled={!gpwfEnabled}
                            onChange={(e) => setGPWFBiasFactor(Math.max(0, Math.min(1, Number(e.target.value) || 0)))}
                            style={{ width: "100%" }}
                          />
                        </HigField>
                        <HigField label="Floor" help="Minimum baseline weight retained for numbers.">
                          <input
                            type="number"
                            min={0}
                            max={1}
                            step={0.01}
                            value={gpwf_floor}
                            disabled={!gpwfEnabled}
                            onChange={(e) => setGPWFFloor(Math.max(0, Math.min(1, Number(e.target.value) || 0)))}
                            style={{ width: "100%" }}
                          />
                        </HigField>
                        <HigField label="Scale" help="Scales the effect of raw recent frequency.">
                          <input
                            type="number"
                            min={0}
                            max={1}
                            step={0.01}
                            value={gpwf_scale_multiplier}
                            disabled={!gpwfEnabled}
                            onChange={(e) => setGPWFScaleMultiplier(Math.max(0, Math.min(1, Number(e.target.value) || 0)))}
                            style={{ width: "100%" }}
                          />
                        </HigField>
                      </div>
                    );
                  })()}
                </div>
              </div>

              <div className="windfall-influence-card windfall-engine-ranking-section windfall-engine-ranking-section--full">
                <h3 className="windfall-influence-card__title">Readiness (Rdy) Scoring</h3>
                <p className="windfall-influence-card__subtitle">
                  Ranking weights for the Generated Candidates Rdy column. These sliders change score emphasis only; hard rejection thresholds live in Hard Filters.
                </p>

                <div style={{
                  border: "1px solid #c7d2fe",
                  borderRadius: 8,
                  background: "#eef2ff",
                  color: "#1e3a8a",
                  padding: "8px 10px",
                  marginBottom: 10,
                  display: "grid",
                  gap: 4,
                  fontSize: 12,
                  lineHeight: 1.35,
                }}>
                  <div>
                    <b>Active IDM target:</b>{" "}
                    {activeReadinessIdmTarget
                      ? `${activeReadinessIdmTarget.sourceLabel} · ${activeReadinessIdmTarget.detail}`
                      : "Unavailable until Monthly Draws Summary publishes an ideal draw."}
                  </div>
                  <div style={{ color: "#475569" }}>
                    IDM target means the bucket recipe the app compares candidates against. If IDM is the only Rdy signal On, any positive IDM slider value displays as 100% because it is the only active component.
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 10, marginBottom: 10 }}>
                  {RDY_WEIGHT_KEYS.map((key) => {
                    const copy = RDY_WEIGHT_COPY[key];
                    const isOff = rdyWeightOffState[key];
                    const storedPercent = Math.round(rdyWeights[key] * 100);
                    const effectivePercent = effectiveRdyPercentages[key];
                    return (
                      <div
                        key={key}
                        style={{
                          border: "1px solid #e5e7eb",
                          borderRadius: 8,
                          padding: "9px 10px",
                          background: isOff ? "#f8fafc" : "#fff",
                          display: "grid",
                          gap: 7,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ color: "#0f172a", fontSize: 12, fontWeight: 900 }}>{copy.shortLabel}</div>
                            <div style={{ color: "#475569", fontSize: 11, fontWeight: 700 }}>{copy.label}</div>
                          </div>
                          <label style={{ display: "inline-flex", alignItems: "center", gap: 5, color: "#475569", fontSize: 11, fontWeight: 800, whiteSpace: "nowrap" }}>
                            <input
                              type="checkbox"
                              checked={isOff}
                              onChange={(event) => setRdyWeightOffState((previous) => ({
                                ...previous,
                                [key]: event.target.checked,
                              }))}
                            />
                            Off
                          </label>
                        </div>
                        <div style={{ fontSize: 12, color: isOff ? "#64748b" : "#1565c0", fontWeight: 800 }}>
                          Effective {effectivePercent}%
                          {isOff && storedPercent > 0 ? <span style={{ color: "#64748b", fontWeight: 700 }}> · stored {storedPercent}%</span> : null}
                        </div>
                        <HigSlider
                          min={0}
                          max={1}
                          step={0.05}
                          value={rdyWeights[key]}
                          disabled={isOff}
                          onCommit={(value) => setRdyWeights((previous) => ({
                            ...previous,
                            [key]: Math.max(0, Math.min(1, value)),
                          }))}
                        />
                        <div style={{ color: "#64748b", fontSize: 11, lineHeight: 1.35 }}>
                          {copy.help}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div style={{ fontSize: 12, color: "#1565c0", background: "#e3f2fd", borderRadius: 4, padding: 8 }}>
                  <b>Effective weights:</b> {effectiveRdyPercentages.idm + effectiveRdyPercentages.conv + effectiveRdyPercentages.oga === 0
                    ? "inactive, all Rdy components are Off or 0%"
                    : <>IDM {effectiveRdyPercentages.idm}% · Conv {effectiveRdyPercentages.conv}% · OGA {effectiveRdyPercentages.oga}%</>}
                </div>
              </div>

                </div>
              </InlineCollapsibleCard>

              <InlineCollapsibleCard
                title="Number Biases"
                subtitle="User-selected number boost controls."
                collapsedSummary={`Selected boost ${selectedBoostEnabled ? `x${selectedBoostFactor}` : "off"} · user selected ${userSelectedNumbers.length}`}
                defaultExpanded={false}
              >
                <div className="windfall-influences-grid">
                  <div className="windfall-influence-card">
                    <h3 className="windfall-influence-card__title">Selected Number Boost</h3>
                    <p className="windfall-influence-card__subtitle">
                      Biases candidate construction toward User Selected numbers without overriding exclusions or forced-number limits.
                    </p>
                    <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                      <label style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 6 }}>
                        <input
                          type="checkbox"
                          checked={selectedBoostEnabled}
                          onChange={(e) => setSelectedBoostEnabled(e.target.checked)}
                        />
                        Boost User Selected numbers during generation
                        <InfoHelp label="Selected-number boost help">
                          Biases generation toward your User Selected numbers before constraints are applied.
                        </InfoHelp>
                      </label>
                      <label style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 6 }}>
                        Factor
                        <input
                          type="number"
                          min={1}
                          max={5}
                          step={0.25}
                          value={selectedBoostFactor}
                          disabled={!selectedBoostEnabled}
                          onChange={(e) => setSelectedBoostFactor(Math.max(1, Number(e.target.value) || 1))}
                          style={{ width: 70 }}
                        />
                        <InfoHelp label="Selected boost factor help">
                          Higher values increase selected-number pick weight during generation, while exclusions and forced numbers still apply.
                        </InfoHelp>
                      </label>
                    </div>
                    <p style={{ margin: 0, fontSize: 12, color: "#64748b", lineHeight: 1.4 }}>
                      Applies only to generation weighting, not candidate ranking; still respects exclusions and forced numbers.
                    </p>
                  </div>
                </div>
              </InlineCollapsibleCard>

              <InlineCollapsibleCard
                id={ACTIVE_SETUP_SHAPE_BUCKET_CARD_ID}
                title="Shape & Bucket Quotas"
                subtitle="Ending-digit, decade, monthly bucket, and carry-over composition controls."
                collapsedSummary={`Terminal shapes ${terminalShapeQuotaEnabled ? `${selectedTerminalShapes.length} selected` : "off"} · terminal runs ${terminalRunRuleEnabled ? `${selectedTerminalRuns.length} selected` : "off"} · Digit width ${digitWidthConstraintTargets.enabled ? `${digitWidthConstraintTargets.singleDigitCount}/${digitWidthConstraintTargets.twoDigitCount}` : "off"} · repeated families ${repeatedTerminalFamiliesSummary} · Monthly transition ${monthlyTransitionDisplaySummary} · MiAN ${acceptanceNeedsEnabled ? "on" : "off"} · bucket plan ${bucketCoveragePlannerEnabled ? `${bucketCoveragePlannerPreview.label}${bucketCoveragePlannerIgnoreUndrawn ? " / 0x random" : ""}` : "off"} · ending rules ${activeMainDigitRuleSummary || "off"} · ending boosts ${activeMainDigitBoostSummary || "off"} · decade ${activeMainDecadeBiasSummary || "off"} · MRB ${mrbEnabled ? "on" : "off"}`}
                defaultExpanded={false}
                expanded={shapeBucketQuotasExpanded}
                onExpandedChange={setShapeBucketQuotasExpanded}
              >
                <div className="windfall-influences-grid">
              {/* Column 1: Generation Constraints */}
              <div className="windfall-influence-card windfall-influence-card--wide">
                <h3 className="windfall-influence-card__title">Generation Constraints</h3>
                <p className="windfall-influence-card__subtitle">
                  Ending-digit, decade, monthly bucket, and carry-over rules that affect generated candidates.
                </p>

                <div className="windfall-constraint-sections">
                  <section
                    id={ACTIVE_SETUP_PROVENANCE_TARGET_IDS.endingBuckets}
                    className="windfall-constraint-section"
                    aria-labelledby="ending-digit-limits-title"
                    tabIndex={-1}
                  >
                    <TerminalCompositionMirror
                      shapes={terminalShapeQuotaOptions}
                      runs={terminalRunRuleOptions}
                      requested={numCandidates}
                      bypassed={rwr45Enabled}
                      linked={terminalRunShapeLinkActive}
                      outputSnapshot={rwR45Composition}
                      onEdit={navigateToGenerationSetupSummaryTarget}
                    />
                    <div className="windfall-constraint-section__header">
                      <div id="ending-digit-limits-title" className="windfall-constraint-section__title">Ending Digit Limits</div>
                      <div className="windfall-constraint-section__subtitle">
                        Choose Off, At least, Exactly, or At most for each terminal digit; boosts only adjust sampling weight.
                      </div>
                    </div>
                    <RwR45OutputSummary snapshot={rwR45Composition} view="digits" />
                    <div className="windfall-influence-legend">
                      <span className="windfall-influence-legend__item">
                        <span aria-hidden="true" className="windfall-influence-legend__dot windfall-influence-legend__dot--boost" />
                        <span>Amber row = soft boost active; Mode + Count is the hard acceptance rule across all 8 numbers.</span>
                      </span>
                      <span className="windfall-influence-legend__item">
                        <span aria-hidden="true" className="windfall-influence-legend__dot windfall-influence-legend__dot--punish" />
                        <span>Blue row = punished during generation; negative values reduce candidate weighting without fully excluding that decade.</span>
                      </span>
                    </div>
                    <div className="windfall-constraint-section__grid windfall-constraint-section__grid--ending">
                  {exactConstraintRows.map(({ key, label, helper, badge, max, enabled, setEnabled, mode, setMode, count, setCount, singleDigitBoost, twoDigitBoost, setSingleDigitBoost, setTwoDigitBoost, title, bucketKey }) => {
                    const bucketSummary = generationConstraintBucketSummaries[bucketKey];
                    const maxDrawResultCount = Math.max(...bucketSummary.drawResultCounts.map(({ count }) => count), 0);
                    const bucketNumbers = generationConstraintNumberBuckets[bucketKey];
                    const hasSingleDigitNumbers = bucketNumbers.some((n) => n >= 1 && n <= 9);
                    const hasTwoDigitNumbers = bucketNumbers.some((n) => n >= 10);
                    const isBoosted = singleDigitBoost > 0 || twoDigitBoost > 0;
                    const boostBadgeParts = [
                      singleDigitBoost > 0 ? `1d +${singleDigitBoost}` : null,
                      twoDigitBoost > 0 ? `2d +${twoDigitBoost}` : null,
                    ].filter(Boolean) as string[];
                    return (
                      <div
                        key={key}
                        title={title}
                        style={{
                          display: "grid",
                          gap: 8,
                          padding: "6px 8px",
                          border: `1px solid ${isBoosted ? "#fbbf24" : "#eee"}`,
                          boxShadow: isBoosted ? "inset 4px 0 0 #f59e0b" : undefined,
                          borderRadius: 6,
                          background: isBoosted
                            ? (enabled ? "#fffaf0" : "#fffdf7")
                            : (enabled ? "#fafcff" : "#fcfcfc"),
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <span style={{ fontSize: 12, fontWeight: 600, color: "#333" }}>{label}</span>
                            {badge && <span style={{ fontSize: 11, color: "#666" }}>{badge}</span>}
                            {isBoosted && (
                              <span
                                style={{
                                  fontSize: 10,
                                  fontWeight: 700,
                                  color: "#92400e",
                                  background: "#fef3c7",
                                  border: "1px solid #fbbf24",
                                  borderRadius: 999,
                                  padding: "1px 7px",
                                  whiteSpace: "nowrap",
                                }}
                                title={`${boostBadgeParts.join(" • ")}: this bucket stays active in generation weighting even if the count rule is Off.`}
                              >
                                Boosted {boostBadgeParts.join(" · ")}
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 11, color: isBoosted ? "#8a5a00" : "#777", marginTop: 2 }}>
                            {helper}
                            {isBoosted ? " • boost affects sampling only; the selected count rule still decides acceptance" : ""}
                          </div>
                        </div>
                        <div className="windfall-influence-control-grid">
                          <label style={{ display: "grid", gap: 2, fontSize: 10, color: "#666", fontWeight: 600 }}>
                            <span>Mode</span>
                            <select
                              value={mode}
                              onChange={(e) => {
                                const nextMode = normalizeMainDigitCountMode(e.target.value);
                                setMode(nextMode);
                                setEnabled(nextMode !== "off");
                              }}
                              style={{ minWidth: 88, fontWeight: 400 }}
                            >
                              {mainDigitCountModeOptions.map((option) => (
                                <option key={option.value} value={option.value}>{option.label}</option>
                              ))}
                            </select>
                          </label>
                          <label style={{ display: "grid", gap: 2, fontSize: 10, color: "#666", fontWeight: 600 }}>
                            <span>Count</span>
                            <select
                              value={count}
                              disabled={mode === "off"}
                              onChange={(e) => {
                                const nextCount = Math.max(0, Math.min(max, Number(e.target.value) || 0));
                                setCount(nextCount);
                                // "At least 0" asks for nothing, so leaving it switched on is a
                                // rule that does not exist. "At most 0" and "exactly 0" are real:
                                // they bar the digit outright, so those are never turned off here.
                                if (nextCount === 0 && mode === "atLeast") {
                                  setMode("off");
                                  setEnabled(false);
                                  setTraceMaybe((t) => [...t, `[TRACE] ${label}: at least 0 asks for nothing, so the rule was switched off. At most 0 or exactly 0 would bar the digit and are never switched off automatically.`]);
                                }
                              }}
                              style={{ minWidth: 64, opacity: mode !== "off" ? 1 : 0.55, fontWeight: 400 }}
                            >
                              {Array.from({ length: max + 1 }, (_, idx) => (
                                <option key={idx} value={idx}>{idx}</option>
                              ))}
                            </select>
                          </label>
                          {count === 0 && (mode === "atMost" || mode === "exactly") && (
                            <span style={{ fontSize: 10, fontWeight: 800, color: "#991b1b", alignSelf: "end" }}
                              title="A count of 0 under At most or Exactly bars this ending digit from every candidate. It is an active rule, not an idle control.">
                              bars this digit
                            </span>
                          )}
                          <label style={{ display: "grid", gap: 2, fontSize: 10, color: "#666", fontWeight: 600 }} title="Generation weight boost for the single-digit members of this ending-digit bucket. Applies even when the count rule mode is Off.">
                            <span>1-digit boost</span>
                            <select
                              value={singleDigitBoost}
                              disabled={!hasSingleDigitNumbers}
                              onChange={(e) => setSingleDigitBoost(Math.max(0, Math.min(5, Number(e.target.value) || 0)))}
                              style={{
                                minWidth: 64,
                                fontWeight: 400,
                                opacity: hasSingleDigitNumbers ? 1 : 0.55,
                                background: singleDigitBoost > 0 ? "#fff8e1" : undefined,
                                borderColor: singleDigitBoost > 0 ? "#fbbf24" : undefined,
                              }}
                            >
                              {Array.from({ length: 6 }, (_, idx) => (
                                <option key={idx} value={idx}>{idx}</option>
                              ))}
                            </select>
                          </label>
                          <label style={{ display: "grid", gap: 2, fontSize: 10, color: "#666", fontWeight: 600 }} title="Generation weight boost for the two-digit members of this ending-digit bucket. Applies even when the count rule mode is Off.">
                            <span>2-digit boost</span>
                            <select
                              value={twoDigitBoost}
                              disabled={!hasTwoDigitNumbers}
                              onChange={(e) => setTwoDigitBoost(Math.max(0, Math.min(5, Number(e.target.value) || 0)))}
                              style={{
                                minWidth: 64,
                                fontWeight: 400,
                                opacity: hasTwoDigitNumbers ? 1 : 0.55,
                                background: twoDigitBoost > 0 ? "#fff8e1" : undefined,
                                borderColor: twoDigitBoost > 0 ? "#fbbf24" : undefined,
                              }}
                            >
                              {Array.from({ length: 6 }, (_, idx) => (
                                <option key={idx} value={idx}>{idx}</option>
                              ))}
                            </select>
                          </label>
                          <div className="windfall-influence-number-summary">
                            <div className="windfall-influence-chip-row">
                              {bucketSummary.numberCounts.map(({ number, count: numberCount }) => (
                                <span
                                  key={`${key}-n-${number}`}
                                  style={{
                                    padding: "1px 6px",
                                    borderRadius: 10,
                                    background: numberCount > 0 ? "#eef5ff" : "#f5f5f5",
                                    border: `1px solid ${numberCount > 0 ? "#c5d9f1" : "#e0e0e0"}`,
                                    color: numberCount > 0 ? "#1565c0" : "#888",
                                    fontVariantNumeric: "tabular-nums",
                                  }}
                                  title={`${number} drawn ${numberCount} time${numberCount === 1 ? "" : "s"} in WFMQYH mains`}
                                >
                                  {number}:{numberCount}
                                </span>
                              ))}
                            </div>
                            <div style={{ marginTop: 4, color: "#777", fontVariantNumeric: "tabular-nums" }}>
                              Draw results:&nbsp;
                              {bucketSummary.drawResultCounts.map(({ hits, count: drawCount }) => (
                                <span
                                  key={`${key}-hits-${hits}`}
                                  style={{
                                    ...drawResultTemperatureStyle(drawCount, maxDrawResultCount),
                                    display: "inline-flex",
                                    alignItems: "center",
                                    minHeight: 20,
                                    marginRight: 6,
                                    marginTop: 3,
                                    padding: "1px 6px",
                                    borderRadius: 999,
                                    fontSize: 11,
                                  }}
                                  title={`Observed WFMQYH draw-result count: ${hits} matching main number${hits === 1 ? "" : "s"} occurred ${drawCount} time${drawCount === 1 ? "" : "s"}.`}
                                >
                                  {hits}x={drawCount}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                    </div>
                    <div
                      style={{
                        display: "grid",
                        gap: 10,
                        marginTop: 12,
                        padding: "10px 12px",
                        borderRadius: 8,
                        border: `1px solid ${repeatedTerminalFamiliesRule ? "#86efac" : "#e5e7eb"}`,
                        background: repeatedTerminalFamiliesRule ? "#f6fff7" : "#fcfcfc",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: "#111827" }}>
                            Repeated Terminal Digit Families
                          </div>
                          <div style={{ marginTop: 2, fontSize: 11, color: "#64748b", lineHeight: 1.45 }}>
                            Counts how many terminal digit families appear at least twice inside the candidate.
                          </div>
                        </div>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            minHeight: 22,
                            padding: "2px 8px",
                            borderRadius: 999,
                            border: `1px solid ${repeatedTerminalFamiliesRule ? "#86efac" : "#e5e7eb"}`,
                            background: repeatedTerminalFamiliesRule ? "#dcfce7" : "#f8fafc",
                            color: repeatedTerminalFamiliesRule ? "#166534" : "#64748b",
                            fontSize: 11,
                            fontWeight: 700,
                            whiteSpace: "nowrap",
                          }}
                        >
                          {repeatedTerminalFamiliesRule ? "Hard rule active" : "Off"}
                        </span>
                      </div>
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fit, minmax(150px, max-content))",
                          gap: 10,
                          alignItems: "end",
                        }}
                      >
                        <label style={{ display: "grid", gap: 3, fontSize: 11, color: "#555", fontWeight: 600 }}>
                          <span>Mode</span>
                          <select
                            value={repeatedTerminalFamiliesEnabled ? repeatedTerminalFamiliesMode : "off"}
                            onChange={(e) => {
                              const rawMode = e.target.value;
                              if (rawMode === "off") {
                                setRepeatedTerminalFamiliesEnabled(false);
                                return;
                              }
                              setRepeatedTerminalFamiliesMode(normalizeRepeatedTerminalDigitFamilyMode(rawMode));
                              setRepeatedTerminalFamiliesEnabled(true);
                            }}
                            style={{ minWidth: 130, fontWeight: 400 }}
                          >
                            {repeatedTerminalFamilyModeOptions.map((option) => (
                              <option key={option.value} value={option.value}>{option.label}</option>
                            ))}
                          </select>
                        </label>
                        <label style={{ display: "grid", gap: 3, fontSize: 11, color: "#555", fontWeight: 600 }}>
                          <span>Families</span>
                          <select
                            value={Math.min(repeatedTerminalFamiliesCount, repeatedTerminalFamiliesMax)}
                            disabled={!repeatedTerminalFamiliesEnabled}
                            onChange={(e) => setRepeatedTerminalFamiliesCount(Math.max(0, Math.min(repeatedTerminalFamiliesMax, Number(e.target.value) || 0)))}
                            style={{ minWidth: 90, opacity: repeatedTerminalFamiliesEnabled ? 1 : 0.55, fontWeight: 400 }}
                          >
                            {Array.from({ length: repeatedTerminalFamiliesMax + 1 }, (_, idx) => (
                              <option key={idx} value={idx}>{idx}</option>
                            ))}
                          </select>
                        </label>
                        <label style={{ display: "grid", gap: 3, fontSize: 11, color: "#555", fontWeight: 600 }}>
                          <span>Count against</span>
                          <select
                            value={repeatedTerminalFamiliesScope}
                            disabled={!repeatedTerminalFamiliesEnabled}
                            onChange={(e) => setRepeatedTerminalFamiliesScope(normalizeRepeatedTerminalDigitFamilyScope(e.target.value))}
                            style={{ minWidth: 140, opacity: repeatedTerminalFamiliesEnabled ? 1 : 0.55, fontWeight: 400 }}
                          >
                            <option value="mainAndSupp">{repeatedTerminalFamilyScopeLabels.mainAndSupp}</option>
                            <option value="main">{repeatedTerminalFamilyScopeLabels.main}</option>
                          </select>
                        </label>
                      </div>
                      <div style={{ fontSize: 11, color: repeatedTerminalFamiliesRule ? "#166534" : "#64748b", lineHeight: 1.5 }}>
                        <div>
                          Current rule: <b>{repeatedTerminalFamiliesSummary}</b>.
                        </div>
                        <div>
                          Example: 33, 27, 21, 31, 26, 43 + 30, 20 has repeated families 0, 1, 3 in mains + supps; mains only has 1 and 3.
                        </div>
                      </div>
                    </div>
                  </section>

                  <section className="windfall-constraint-section" aria-labelledby="decade-bias-title">
                    <div className="windfall-constraint-section__header">
                      <div id="decade-bias-title" className="windfall-constraint-section__title">Decade Bias</div>
                      <div className="windfall-constraint-section__subtitle">
                        Boost or punish candidate-number decades without changing the hard ending limits above.
                      </div>
                      <div className="windfall-constraint-section__subtitle">
                        Current-month totals: {currentMonthDecadeTotals.month} · {currentMonthDecadeTotals.draws} valid recorded real draw{currentMonthDecadeTotals.draws === 1 ? "" : "s"}, mains + supps.
                        {" "}Independent of WFMQYH; number chips and draw results below still use WFMQYH mains.
                        {currentMonthDecadeTotals.draws === 0 && " No recorded draws this month yet; no earlier month is substituted."}
                        {currentMonthDecadeTotals.omittedSourceRows > 0 && ` Source validation omitted ${currentMonthDecadeTotals.omittedSourceRows} simulated, invalid, duplicate, conflicting or off-schedule loaded rows.`}
                        {currentMonthDecadeTotals.futureMonthRows > 0 && ` ${currentMonthDecadeTotals.futureMonthRows} future-dated month rows are not counted.`}
                      </div>
                    </div>
                    <div
                      data-testid="decade-bias-tools"
                      style={{ display: "grid", gap: 6, margin: "0 0 10px", padding: 8, borderRadius: 6,
                        border: "1px solid #e2e8f0", background: "#fbfdff", fontSize: 12 }}
                    >
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                        <label style={{ display: "flex", gap: 4, alignItems: "center" }}>
                          Suggest from
                          <select
                            aria-label="Diagnostic to suggest decade bias from"
                            value={decadeBiasSourceId}
                            onChange={(event) => { setDecadeBiasSourceId(event.target.value as DecadeBiasSourceId); setDecadeBiasSuggestion(null); }}
                          >
                            {DECADE_BIAS_SOURCES.map((source) => (
                              <option key={source.id} value={source.id}>{source.label}</option>
                            ))}
                          </select>
                        </label>
                        <label style={{ display: "flex", gap: 4, alignItems: "center" }}>
                          Direction
                          <select
                            aria-label="Whether to lean into or away from the favoured decades"
                            value={decadeBiasDirection}
                            onChange={(event) => { setDecadeBiasDirection(event.target.value as DecadeBiasDirection); setDecadeBiasSuggestion(null); }}
                          >
                            <option value="lean-into">Lean into</option>
                            <option value="lean-away">Lean away</option>
                          </select>
                        </label>
                        <label style={{ display: "flex", gap: 4, alignItems: "center" }}>
                          Strength
                          <input
                            type="number" min={1} max={5} value={decadeBiasStrength}
                            aria-label="Largest bias the suggestion may propose"
                            onChange={(event) => { setDecadeBiasStrength(Number(event.target.value) || 1); setDecadeBiasSuggestion(null); }}
                            style={{ width: 52 }}
                          />
                        </label>
                        <HigButton size="compact" onClick={buildDecadeBiasPreview}>Suggest</HigButton>
                        <HigButton
                          size="compact"
                          disabled={!anyMainDecadeBiasSet}
                          onClick={resetMainDecadeBiases}
                          title={anyMainDecadeBiasSet ? "Return all five decades to 0" : "All five decades are already 0"}
                        >
                          Reset all to 0
                        </HigButton>
                      </div>
                      {decadeBiasSuggestion && (
                        <div data-testid="decade-bias-preview" style={{ display: "grid", gap: 4, padding: 8, borderRadius: 6, border: "1px solid #cbd5e1", background: "#fff" }}>
                          <div style={{ fontWeight: 800, color: "#0f172a" }}>
                            Proposed &mdash; nothing applied yet:{" "}
                            {DECADE_KEYS.map((key) => `${key.slice(6)} ${decadeBiasSuggestion.biases[key] >= 0 ? "+" : ""}${decadeBiasSuggestion.biases[key]}`).join(" \u00b7 ")}
                          </div>
                          <div style={{ color: "#334155", lineHeight: 1.5 }}>{decadeBiasSuggestion.rationale}</div>
                          {decadeBiasSuggestion.flat && (
                            <div style={{ color: "#334155" }}>
                              This source separates the decades by only {decadeBiasSuggestion.spread} number
                              {decadeBiasSuggestion.spread === 1 ? "" : "s"}, so the proposal is close to flat.
                            </div>
                          )}
                          {decadeBiasSuggestion.doubleCountWarning && (
                            <GuardrailNote block>{decadeBiasSuggestion.doubleCountWarning}</GuardrailNote>
                          )}
                          <div style={{ display: "flex", gap: 6 }}>
                            <HigButton size="compact" variant="primary" onClick={applyDecadeBiasSuggestion}>Apply these values</HigButton>
                            <HigButton size="compact" onClick={() => setDecadeBiasSuggestion(null)}>Dismiss</HigButton>
                          </div>
                        </div>
                      )}
                      <GuardrailNote block>
                        Suggestions are a preview only. The source panels stay observe-only: nothing reaches
                        generation until you press Apply, and bias changes which candidate sets are produced,
                        never the chance of any number being drawn.
                      </GuardrailNote>
                    </div>
                    <div className="windfall-constraint-section__grid windfall-constraint-section__grid--decade">
                    {mainDecadeConstraintRows.map(({ key, label, helper, badge, bias, setBias, title, bucketKey }) => {
                      const bucketSummary = generationConstraintDecadeSummaries[bucketKey];
                      const maxDrawResultCount = Math.max(...bucketSummary.drawResultCounts.map(({ count }) => count), 0);
                      const isBoosted = bias > 0;
                      const isPunished = bias < 0;
                      return (
                        <div
                          key={key}
                          title={title}
                          style={{
                            display: "grid",
                            alignContent: "start",
                            gap: 8,
                            padding: "6px 8px",
                            border: `1px solid ${isBoosted ? "#fbbf24" : isPunished ? "#93c5fd" : "#eee"}`,
                            boxShadow: isBoosted ? "inset 4px 0 0 #f59e0b" : isPunished ? "inset 4px 0 0 #2563eb" : undefined,
                            borderRadius: 6,
                            background: isBoosted ? "#fffaf0" : isPunished ? "#f8fbff" : "#fcfcfc",
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              <span style={{ fontSize: 12, fontWeight: 600, color: "#333" }}>{label}</span>
                              {badge && <span style={{ fontSize: 11, color: "#666" }}>{badge}</span>}
                              {bias !== 0 && (
                                <span
                                  style={{
                                    fontSize: 10,
                                    fontWeight: 700,
                                    color: isBoosted ? "#92400e" : "#1d4ed8",
                                    background: isBoosted ? "#fef3c7" : "#dbeafe",
                                    border: `1px solid ${isBoosted ? "#fbbf24" : "#93c5fd"}`,
                                    borderRadius: 999,
                                    padding: "1px 7px",
                                    whiteSpace: "nowrap",
                                  }}
                                  title={isBoosted ? `Boost ${bias}: this decade gets extra generation weight.` : `Punish ${bias}: this decade gets reduced generation weight.`}
                                >
                                  {isBoosted ? `Boost +${bias}` : `Punish ${bias}`}
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: 11, color: isBoosted ? "#8a5a00" : isPunished ? "#1d4ed8" : "#777", marginTop: 2 }}>
                              {helper}
                              {isBoosted ? " • boosted in candidate-number sampling" : isPunished ? " • punished in candidate-number sampling" : ""}
                            </div>
                          </div>
                          <DecadeMonthTotal month={currentMonthDecadeTotals.month} count={currentMonthDecadeTotals.totals[bucketKey]} label={label} />
                          {(() => {
                            const rate = decadeRollingAverages.byDecade[bucketKey];
                            if (!rate || decadeRollingAverages.span === 0) {
                              return (
                                <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2 }}>
                                  Rolling average: no draws in the active WFMQYH window.
                                </div>
                              );
                            }
                            const up = rate.departure > 0;
                            return (
                              <div
                                style={{ fontSize: 11, color: "#475569", marginTop: 2, fontVariantNumeric: "tabular-nums" }}
                                title={`${label} across the last ${decadeRollingAverages.span} draw${decadeRollingAverages.span === 1 ? "" : "s"}`
                                  + ` of the active WFMQYH window, mains and supplementaries together:`
                                  + ` ${rate.rolling.toFixed(2)} per draw, against ${rate.chance.toFixed(2)} by size alone`
                                  + ` (8 x ${rate.size}/45). The whole window averages ${rate.window.toFixed(2)}.`
                                  + " Decade sizes differ, so compare a decade with its own chance rate rather than"
                                  + " with another decade; that is what the equal groups below avoid."
                                  + " A rate describes the window only: every number is a main with chance 6/45 and a"
                                  + " supplementary with chance 2/45 in every draw, whatever its decade has done."}
                              >
                                Rolling {decadeRollingAverages.span}-draw:{" "}
                                <b style={{ color: "#0f172a" }}>{rate.rolling.toFixed(2)}</b>/draw
                                <span style={{ color: up ? "#8a5a00" : "#1d4ed8" }}>
                                  {" "}({up ? "+" : ""}{rate.departure.toFixed(2)} vs {rate.chance.toFixed(2)} by size)
                                </span>
                                <span style={{ color: "#94a3b8" }}> · window {rate.window.toFixed(2)}</span>
                              </div>
                            );
                          })()}
                          <div className="windfall-influence-bias-grid">
                            <label style={{ display: "grid", gap: 2, fontSize: 10, color: "#666", fontWeight: 600 }} title="Signed weight adjustment for this candidate-number decade. Positive boosts, negative punishes across main and supp picks.">
                              <span>Bias</span>
                              <select
                                value={bias}
                                onChange={(e) => setBias(Math.max(-5, Math.min(5, Number(e.target.value) || 0)))}
                                style={{
                                  minWidth: 74,
                                  fontWeight: 400,
                                  background: isBoosted ? "#fff8e1" : isPunished ? "#eff6ff" : undefined,
                                  borderColor: isBoosted ? "#fbbf24" : isPunished ? "#93c5fd" : undefined,
                                }}
                              >
                                {Array.from({ length: 11 }, (_, idx) => idx - 5).map((value) => (
                                  <option key={value} value={value}>{value > 0 ? `+${value}` : value}</option>
                                ))}
                              </select>
                            </label>
                            <div className="windfall-influence-number-summary">
                              <div className="windfall-influence-chip-row">
                                {bucketSummary.numberCounts.map(({ number, count: numberCount }) => (
                                  <span
                                    key={`${key}-n-${number}`}
                                    style={{
                                      padding: "1px 6px",
                                      borderRadius: 10,
                                      background: numberCount > 0 ? "#eef5ff" : "#f5f5f5",
                                      border: `1px solid ${numberCount > 0 ? "#c5d9f1" : "#e0e0e0"}`,
                                      color: numberCount > 0 ? "#1565c0" : "#888",
                                      fontVariantNumeric: "tabular-nums",
                                    }}
                                    title={`${number} drawn ${numberCount} time${numberCount === 1 ? "" : "s"} in WFMQYH mains`}
                                  >
                                    {number}:{numberCount}
                                  </span>
                                ))}
                              </div>
                              <div style={{ marginTop: 4, color: "#777", fontVariantNumeric: "tabular-nums" }}>
                                Draw results:&nbsp;
                                {bucketSummary.drawResultCounts.map(({ hits, count: drawCount }) => (
                                  <span
                                    key={`${key}-hits-${hits}`}
                                    style={{
                                      ...drawResultTemperatureStyle(drawCount, maxDrawResultCount),
                                      display: "inline-flex",
                                      alignItems: "center",
                                      minHeight: 20,
                                      marginRight: 6,
                                      marginTop: 3,
                                      padding: "1px 6px",
                                      borderRadius: 999,
                                      fontSize: 11,
                                    }}
                                    title={`Observed WFMQYH draw-result count: ${hits} matching main number${hits === 1 ? "" : "s"} occurred ${drawCount} time${drawCount === 1 ? "" : "s"}.`}
                                  >
                                    {hits}x={drawCount}
                                  </span>
                                ))}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    </div>
                  </section>

                  <section className="windfall-constraint-section" aria-labelledby="group-bias-title">
                    <div className="windfall-constraint-section__header">
                      <div id="group-bias-title" className="windfall-constraint-section__title">
                        Group Bias &mdash; {GROUP_MODE_LABELS[groupBiasMode].toLowerCase()}
                      </div>
                      <div className="windfall-constraint-section__subtitle">
                        The same scale as Decade Bias, over equal groups instead of decades. Each group holds{" "}
                        {GROUP_SIZE_BY_MODE[groupBiasMode]} of the 45, so its fair share of an eight-number draw is{" "}
                        {GROUP_SIZE_BY_MODE[groupBiasMode]}/45 = {fairSharePercent(groupBiasMode).toFixed(1)}% &mdash; the
                        same in every group. Decades cannot be set or read that way, because 40&ndash;45 holds only six numbers.
                      </div>
                    </div>
                    <div
                      data-testid="group-bias-tools"
                      style={{ display: "grid", gap: 6, margin: "0 0 10px", padding: 8, borderRadius: 6,
                        border: "1px solid #e2e8f0", background: "#fbfdff", fontSize: 12 }}
                    >
                      <div
                        role="radiogroup"
                        aria-label="Group size for the group bias and the grid band guides"
                        style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center" }}
                      >
                        {GROUP_MODES.map((mode) => (
                          <label key={mode} style={{ display: "flex", gap: 5, alignItems: "center" }}>
                            <input
                              type="radio"
                              name="windfall-group-bias-mode"
                              value={mode}
                              checked={groupBiasMode === mode}
                              onChange={() => changeGroupBiasMode(mode)}
                            />
                            {GROUP_MODE_LABELS[mode]}
                            <span style={{ color: "#94a3b8" }}>
                              ({groupKeys(mode).length}&times;{GROUP_SIZE_BY_MODE[mode]})
                            </span>
                          </label>
                        ))}
                      </div>
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                        <HigButton
                          size="compact"
                          disabled={!anyMainGroupBiasSet}
                          onClick={resetMainGroupBiases}
                          title={anyMainGroupBiasSet
                            ? `Return all ${groupKeys(groupBiasMode).length} groups to 0`
                            : `All ${groupKeys(groupBiasMode).length} groups are already 0`}
                        >
                          Reset all to 0
                        </HigButton>
                        <span style={{ color: "#64748b" }}>
                          {anyMainGroupBiasSet
                            ? `Active: ${activeMainGroupBiasSummary}`
                            : `All ${groupKeys(groupBiasMode).length} groups neutral`}
                        </span>
                      </div>
                      <div style={{ color: "#64748b" }}>
                        The grid&rsquo;s band guides follow this choice, so the bands you see are the groups you are
                        setting. Switching clears the values of the mode you leave, and records them in the trace.
                      </div>
                      {groupBiasOverlap.active && (
                        <GuardrailNote block>
                          {groupBiasOverlap.summary}
                          {groupBiasOverlap.opposed.length > 0
                            && " Weighting multiplies, so on those numbers the two settings partly cancel."}
                        </GuardrailNote>
                      )}
                      <GuardrailNote block>
                        Group bias changes which candidate sets are produced, never the chance of any number being
                        drawn, which stays 8/45 whatever group it sits in. The two group sizes are alternatives rather
                        than a pair, because running both would stack on top of the decade bias and put far more between
                        the most and least favoured number than any of the three dials would show. There is no
                        &ldquo;suggest&rdquo; source here on purpose: across 395 draws in 31 complete months neither
                        grouping showed any relationship between a group&rsquo;s share of a draw and where that draw
                        falls in its month, and in both cases the best-looking cut of 1&ndash;45 lost its significance
                        once corrected for how many cuts had been tried.
                      </GuardrailNote>
                    </div>
                    <div className="windfall-constraint-section__grid windfall-constraint-section__grid--decade">
                      {groupKeys(groupBiasMode).map((key) => {
                        const bias = mainGroupBiases[key] ?? 0;
                        const isBoosted = bias > 0;
                        const isPunished = bias < 0;
                        const label = groupLabel(groupBiasMode, key);
                        return (
                          <div
                            key={key}
                            title={`Adjust generation weighting for candidate numbers ${label} across main and supplementary picks.`}
                            style={{
                              display: "grid", alignContent: "start", gap: 8, padding: "6px 8px",
                              border: `1px solid ${isBoosted ? "#fbbf24" : isPunished ? "#93c5fd" : "#eee"}`,
                              boxShadow: isBoosted ? "inset 4px 0 0 #f59e0b" : isPunished ? "inset 4px 0 0 #2563eb" : undefined,
                              borderRadius: 6,
                              background: isBoosted ? "#fffaf0" : isPunished ? "#f8fbff" : "#fcfcfc",
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "baseline", gap: 6, flexWrap: "wrap" }}>
                              <span style={{ fontSize: 12, fontWeight: 600, color: "#333" }}>{label}</span>
                              <span style={{ fontSize: 11, color: "#666" }}>
                                ({groupMembers(groupBiasMode, key).join(", ")})
                              </span>
                              {(() => {
                                const hits = groupWfmqyhHits[key] ?? 0;
                                const share = groupWindowSharePercent(groupBiasMode, key, wfmqyhAllNumberCounts);
                                const gap = share - groupFairSharePercent;
                                const notable = groupTypicalSwing > 0 && Math.abs(gap) > groupTypicalSwing;
                                return (
                                  <span
                                    style={{ marginLeft: "auto", fontSize: 11, color: "#475569", whiteSpace: "nowrap",
                                      fontVariantNumeric: "tabular-nums" }}
                                    title={`${label} took ${share.toFixed(1)}% of the ${groupWfmqyhTotal} number`
                                      + ` appearance${groupWfmqyhTotal === 1 ? "" : "s"} in the active WFMQYH window`
                                      + ` (${realFilteredHistory.length} draw${realFilteredHistory.length === 1 ? "" : "s"}),`
                                      + ` which is ${hits} of them, counting mains and supplementaries together,`
                                      + " which is what this bias weights."
                                      + ` Every group is the same size, so each is entitled to ${groupFairSharePercent.toFixed(1)}%.`
                                      + (groupTypicalSwing > 0
                                        ? ` Chance alone moves a share about ${groupTypicalSwing.toFixed(1)} points either way`
                                          + ` in a window this size, and one appearance is worth`
                                          + ` ${groupWfmqyhTotal > 0 ? (100 / groupWfmqyhTotal).toFixed(1) : "0"} points,`
                                          + ` so ${notable ? "this gap is larger than the usual swing but still not a finding" : "a gap of this size is the ordinary state of affairs"}.`
                                        : "")
                                      + " The share describes the window only and says nothing about the next draw:"
                                      + " every number stays 8/45 whatever its group has done."}
                                  >
                                    <b style={{ fontWeight: 700, color: "#0f172a" }}>{share.toFixed(1)}%</b>
                                    <span style={{ color: gap > 0 ? "#8a5a00" : gap < 0 ? "#1d4ed8" : "#94a3b8" }}>
                                      {" "}{gap > 0 ? "+" : ""}{gap.toFixed(1)}
                                    </span>
                                  </span>
                                );
                              })()}
                              {bias !== 0 && (
                                <span
                                  style={{
                                    fontSize: 10, fontWeight: 700,
                                    color: isBoosted ? "#92400e" : "#1d4ed8",
                                    background: isBoosted ? "#fef3c7" : "#dbeafe",
                                    border: `1px solid ${isBoosted ? "#fbbf24" : "#93c5fd"}`,
                                    borderRadius: 999, padding: "1px 7px", whiteSpace: "nowrap",
                                  }}
                                  title={isBoosted
                                    ? `Boost ${bias}: these ${GROUP_SIZE_BY_MODE[groupBiasMode]} numbers get extra generation weight.`
                                    : `Punish ${bias}: these ${GROUP_SIZE_BY_MODE[groupBiasMode]} numbers get reduced generation weight.`}
                                >
                                  {isBoosted ? `Boost +${bias}` : `Punish ${bias}`}
                                </span>
                              )}
                            </div>
                            <label style={{ fontSize: 11, display: "flex", alignItems: "center", gap: 6 }}>
                              Bias
                              <input
                                type="number"
                                min={-5}
                                max={5}
                                step={1}
                                value={bias}
                                aria-label={`Generation bias for numbers ${label}`}
                                onChange={(event) => updateMainGroupBias(key, Math.max(-5, Math.min(5, Number(event.target.value) || 0)))}
                                style={{ width: 64 }}
                              />
                              <span style={{ color: "#777" }}>&minus;5 punish &hellip; +5 boost</span>
                            </label>
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  <section className="windfall-constraint-section" aria-labelledby="shape-bucket-quotas-title">
                    <div className="windfall-constraint-section__header">
                      <div id="shape-bucket-quotas-title" className="windfall-constraint-section__title">Shape / Bucket Quotas</div>
                      <div className="windfall-constraint-section__subtitle">
                        Enforce digit-width share and monthly bucket acceptance requirements.
                      </div>
                    </div>
                  <div style={{ fontWeight: 600, marginBottom: 6 }}>Single-digit / two-digit share</div>
                  <div
                    style={{
                      display: "grid",
                      gap: 10,
                      padding: "8px 10px",
                      borderRadius: 6,
                      border: `1px solid ${digitWidthConstraintTargets.enabled ? "#86efac" : "#eee"}`,
                      background: digitWidthConstraintTargets.enabled ? "#f6fff7" : "#fcfcfc",
                    }}
                  >
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
                      <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "#333", fontWeight: 600 }}>
                        <input
                          type="checkbox"
                          checked={digitWidthConstraintEnabled}
                          onChange={(e) => setDigitWidthConstraintEnabled(e.target.checked)}
                        />
                        Enforce strict single-digit / two-digit share
                      </label>
                      <span style={{ fontSize: 11, color: "#666" }}>
                        Single-digit = 1–9 • Two-digit = 10–45
                      </span>
                    </div>
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(180px, max-content))",
                        gap: 10,
                        alignItems: "end",
                      }}
                    >
                      <label style={{ display: "grid", gap: 3, fontSize: 11, color: "#555", fontWeight: 600 }}>
                        <span>Count against</span>
                        <select
                          value={digitWidthConstraintScope}
                          onChange={(e) => setDigitWidthConstraintScope(e.target.value as DigitWidthConstraintScope)}
                          style={{ minWidth: 150, fontWeight: 400 }}
                        >
                          <option value="main">Mains only (6 numbers)</option>
                          <option value="mainAndSupp">Main + supps (8 numbers)</option>
                        </select>
                      </label>
                      <label style={{ display: "grid", gap: 3, fontSize: 11, color: "#555", fontWeight: 600 }}>
                        <span>Single-digit %</span>
                        <select
                          value={digitWidthSingleDigitPercent}
                          onChange={(e) => setDigitWidthSingleDigitPercent(Number(e.target.value) || 0)}
                          style={{ minWidth: 120, fontWeight: 400 }}
                        >
                          {DIGIT_WIDTH_PERCENT_OPTIONS.map((value) => (
                            <option key={`single-${value}`} value={value}>{value}%</option>
                          ))}
                        </select>
                      </label>
                      <label style={{ display: "grid", gap: 3, fontSize: 11, color: "#555", fontWeight: 600 }}>
                        <span>Two-digit %</span>
                        <select
                          value={digitWidthConstraintTargets.twoDigitPercent}
                          onChange={(e) => setDigitWidthSingleDigitPercent(100 - (Number(e.target.value) || 0))}
                          style={{ minWidth: 120, fontWeight: 400 }}
                        >
                          {DIGIT_WIDTH_PERCENT_OPTIONS.map((value) => (
                            <option key={`two-${value}`} value={value}>{value}%</option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <div style={{ fontSize: 11, color: digitWidthConstraintTargets.enabled ? "#166534" : "#666", lineHeight: 1.5 }}>
                      <div>
                        Exact target for {formatDigitWidthScopeLabel(digitWidthConstraintTargets.scope)}: <b>{digitWidthConstraintTargets.singleDigitCount}</b> single-digit number{digitWidthConstraintTargets.singleDigitCount === 1 ? "" : "s"} + <b>{digitWidthConstraintTargets.twoDigitCount}</b> two-digit number{digitWidthConstraintTargets.twoDigitCount === 1 ? "" : "s"}.
                      </div>
                      <div>
                        Counts are derived strictly from the selected share using floor(single-digit % × counted slots), with the remaining slots assigned to two-digit numbers.
                      </div>
                    </div>
                  </div>

                    <div
                      id={MONTHLY_TRANSITION_GOVERNOR_TARGET_ID}
                      className="windfall-constraint-subgroup windfall-transition-governor-container"
                      tabIndex={-1}
                    >
                      <MonthlyBucketTransitionGovernorControls
                        profile={monthlyBucketTransitionGovernorProfile}
                        onModeChange={setMonthlyBucketTransitionGovernorMode}
                        bypassedByRandomCoverage={rwr45Enabled}
                      />
                    </div>

                    <div className="windfall-constraint-subgroup">
                      <div className="windfall-constraint-subgroup__title">Monthly bucket construction</div>
                  <label title="Require generated candidates to include a minimum number of numbers from each monthly frequency bucket">
                    <input type="checkbox" checked={acceptanceNeedsEnabled} onChange={(e) => setAcceptanceNeedsEnabled(e.target.checked)} style={{ marginRight: 6 }} />
                    Must include from Acceptance needs
                  </label>
                  {acceptanceNeedsEnabled && (
                    <>
                      {monthlyConstructiveEnabled && monthlyConstraintPayload && (
                        <div style={{ marginLeft: 18, marginTop: 3, fontSize: 11, color: "#2e7d32", fontStyle: "italic" }}>
                          🔗 Synced from "Acceptance needs" in Monthly Draws Summary (read-only while "Use these counts when constructing candidates" is ON)
                        </div>
                      )}
                      <div className="windfall-influence-mini-grid" style={{ marginLeft: 18, marginTop: 4 }}>
                        {([
                          { key: "undrawn" as const, label: "Undrawn" },
                          { key: "times1" as const, label: "Drawn 1x" },
                          { key: "times2" as const, label: "Drawn 2x" },
                          { key: "times3" as const, label: "Drawn 3x" },
                          { key: "times4" as const, label: "Drawn 4x" },
                          { key: "times5" as const, label: "Drawn 5x" },
                          { key: "times6" as const, label: "Drawn 6x" },
                          { key: "times7" as const, label: "Drawn 7x" },
                          { key: "times8" as const, label: "Drawn 8x+" },
                        ]).map((item) => {
                          const isSynced = monthlyConstructiveEnabled && !!monthlyConstraintPayload;
                          const displayValue = effectiveMianCounts[item.key];
                          return (
                            <label key={item.key} style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 3 }}>
                              {item.label}:
                              <input
                                type="number"
                                min={0}
                                max={8}
                                value={displayValue}
                                readOnly={isSynced}
                                onChange={isSynced ? undefined : (e) => setAcceptanceNeedsCounts(prev => ({ ...prev, [item.key]: Math.max(0, Number(e.target.value) || 0) }))}
                                style={{ width: 50, background: isSynced ? "#f0fdf4" : undefined, color: isSynced ? "#166534" : undefined, borderColor: isSynced ? "#86efac" : undefined }}
                                title={isSynced ? `Synced from Monthly Draws Summary Acceptance needs (${displayValue} selected in ${item.label.toLowerCase()} bucket)` : undefined}
                              />
                            </label>
                          );
                        })}
                      </div>
                      {(() => {
                        const mianSum = Object.values(effectiveMianCounts).reduce((s, v) => s + v, 0);
                        return mianSum > 8 ? (
                          <div style={{ marginLeft: 18, marginTop: 6, padding: "4px 8px", borderRadius: 6, background: "#fef2f2", border: "1px solid #fca5a5", color: "#dc2626", fontSize: 11, fontWeight: 600 }}>
                            ⚠️ Requirements sum to {mianSum} but candidates only have 8 numbers — all candidates will be rejected. Reduce counts to total ≤ 8.
                          </div>
                        ) : null;
                      })()}
                    </>
                  )}
                  {acceptanceNeedsEnabled && (
                    <div style={{ marginLeft: 18, marginTop: 6 }}>
                      <label title="When enabled, numbers from buckets with a required count of 0 are excluded from the candidate pool entirely">
                        <input type="checkbox" checked={acceptanceNeedsHardExclude} onChange={(e) => setAcceptanceNeedsHardExclude(e.target.checked)} style={{ marginRight: 6 }} />
                        Hard exclude zero-count buckets
                      </label>
                      {!monthlyBucketSetsAlways && !monthlyConstraintPayload && (
                        <div style={{ color: "#d32f2f", fontSize: 11, marginTop: 2 }}>
                          ⚠️ No monthly bucket data — open Monthly Draws Summary to populate.
                        </div>
                      )}
                    </div>
                  )}
                  <div
                    id={GENERATION_SETUP_SUMMARY_TARGET_IDS.bucketPlan}
                    tabIndex={-1}
                    style={{
                      marginTop: 10,
                      padding: "9px 10px",
                      border: `1px solid ${
                        bucketCoveragePlannerEnabled
                          ? bucketCoveragePlannerPreview.tone === "good"
                            ? "#86efac"
                            : bucketCoveragePlannerPreview.tone === "warn"
                              ? "#facc15"
                              : "#fecaca"
                          : "#e2e8f0"
                      }`,
                      borderRadius: 8,
                      background: bucketCoveragePlannerEnabled
                        ? bucketCoveragePlannerPreview.tone === "good"
                          ? "#f0fdf4"
                          : bucketCoveragePlannerPreview.tone === "warn"
                            ? "#fffbeb"
                            : "#fef2f2"
                        : "#f8fafc",
                      display: "grid",
                      gap: 8,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                      <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 800, color: "#0f172a" }}>
                        <input
                          type="checkbox"
                          checked={bucketCoveragePlannerEnabled}
                          onChange={(e) => setBucketCoveragePlannerEnabled(e.target.checked)}
                        />
                        Bucket Coverage Planner
                      </label>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          borderRadius: 999,
                          padding: "2px 8px",
                          border: "1px solid rgba(15, 23, 42, 0.12)",
                          background: "#fff",
                          color: bucketCoveragePlannerEnabled
                            ? bucketCoveragePlannerPreview.tone === "good"
                              ? "#166534"
                              : bucketCoveragePlannerPreview.tone === "warn"
                                ? "#92400e"
                                : "#991b1b"
                            : "#64748b",
                          fontSize: 11,
                          fontWeight: 900,
                        }}
                      >
                        {bucketCoveragePlannerEnabled ? bucketCoveragePlannerPreview.label : "Off"}
                      </span>
                      <InfoHelp label="Bucket Coverage Planner help">
                        Bucket Coverage Planner uses active Acceptance Needs or Stage-Match bucket counts to cover bucket combinations before later filters run. Leave Undrawn random keeps the Undrawn count active but excludes the large 0x bucket from the coverage burden. Full coverage is allowed only when the planned combination burden is small enough; sampled coverage is labelled; oversized spaces are blocked so Windfall does not imply completeness it cannot provide.
                      </InfoHelp>
                    </div>
                    <label
                      style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "#334155", fontWeight: 650 }}
                      title="Recommended for most draws. The Undrawn count is still enforced by Acceptance Needs or Stage-Match, but its many possible combinations are not treated as a coverage promise."
                    >
                      <input
                        type="checkbox"
                        checked={bucketCoveragePlannerIgnoreUndrawn}
                        onChange={(e) => setBucketCoveragePlannerIgnoreUndrawn(e.target.checked)}
                      />
                      Leave Undrawn random
                    </label>
                    <div style={{ fontSize: 11, color: "#475569", lineHeight: 1.45 }}>
                      {bucketCoveragePlannerEnabled
                        ? `Burden ${bucketCoveragePlannerPreview.burden ? bucketCoveragePlannerPreview.burden.toLocaleString() : "n/a"} planned combinations · pool ${bucketCoveragePlannerPreview.requestedPoolSize.toLocaleString()} · required ${bucketCoveragePlannerPreview.requiredTotal}/8 slots · planned ${bucketCoveragePlannerPreview.plannedRequiredTotal}/${bucketCoveragePlannerPreview.remainingRequiredTotal} remaining slots.`
                        : "Default off. Turn on to plan bucket combinations from active Acceptance Needs before ordinary candidate filters run."}
                    </div>
                    {bucketCoveragePlannerEnabled && (
                      <>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                          {bucketCoveragePlannerPreview.rows
                            .filter((row) => row.required > 0)
                            .map((row) => {
                              const chipText = row.ignoredForCoverage
                                ? `${row.label} random req ${row.required}`
                                : `${row.label} C(${row.availableCount},${row.remainingRequired})=${row.combinationCount.toLocaleString()}`;
                              const chipTitle = row.ignoredForCoverage
                                ? `Bucket ${row.label}: required ${row.required}; forced already satisfy ${row.forcedCount}; remaining ${row.remainingRequired} is still filled by standard random constructive fill and excluded from coverage burden.`
                                : `Bucket ${row.label}: required ${row.required}; forced already satisfy ${row.forcedCount}; remaining combination count C(${row.availableCount}, ${row.remainingRequired}) = ${row.combinationCount.toLocaleString()}.`;
                              return (
                                <span
                                  key={row.key}
                                  title={chipTitle}
                                  style={{
                                    border: "1px solid rgba(15, 23, 42, 0.12)",
                                    background: row.ignoredForCoverage ? "#f8fafc" : "#fff",
                                    borderRadius: 999,
                                    padding: "2px 7px",
                                    fontSize: 11,
                                    color: row.ignoredForCoverage ? "#64748b" : "#0f172a",
                                    fontVariantNumeric: "tabular-nums",
                                  }}
                                >
                                  {chipText}
                                </span>
                              );
                            })}
                        </div>
                        <div style={{ fontSize: 11, color: bucketCoveragePlannerPreview.tone === "bad" ? "#991b1b" : "#64748b", lineHeight: 1.45 }}>
                          {bucketCoveragePlannerPreview.reasons.join(" ")}
                        </div>
                      </>
                    )}
                    </div>
                    </div>
                  </section>

                {/* Monthly Repeat Bias */}
                  <section
                    id={ACTIVE_SETUP_PROVENANCE_TARGET_IDS.monthlyCarryOver}
                    className="windfall-constraint-section windfall-constraint-section--timing"
                    aria-labelledby="monthly-timing-bias-title"
                    tabIndex={-1}
                  >
                    <div className="windfall-constraint-section__header">
                      <div id="monthly-timing-bias-title" className="windfall-constraint-section__title">Monthly Timing Bias</div>
                      <div className="windfall-constraint-section__subtitle">
                        Tune month-position signals that can weight generated candidates up or down.
                      </div>
                    </div>
                    <div className="windfall-constraint-subgroup">
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>
                    Monthly Repeat Bias
                    {(() => {
                      const d = mrbEffectiveDate;
                      const label = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
                      const todayLabel = planningDrawContext.todayMonthLabel;
                      const isForward = label !== todayLabel;
                      return (
                        <span style={{
                          marginLeft: 8, fontSize: 11, fontWeight: 400,
                          color: isForward ? "#0369a1" : "#64748b",
                          background: isForward ? "#e0f2fe" : "#f1f5f9",
                          borderRadius: 4, padding: "1px 6px",
                        }}
                          title={isForward ? "Showing next month because the current month's draws are complete" : "Showing current calendar month"}
                        >
                          {label}{isForward ? " ↗ upcoming" : ""}
                        </span>
                      );
                    })()}
                  </div>
                  <label style={{ display: "block", marginBottom: 6, fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={mrbEnabled}
                      onChange={(e) => setMrbEnabled(e.target.checked)}
                      style={{ marginRight: 6 }}
                    />
                    Enable per-bucket boost
                  </label>
                  {mrbEnabled && (() => {
                    const usedBudget = MRB_BUCKET_KEYS.reduce((s, k) => s + Math.max(0, (mrbBucketBoosts[k] ?? 1) - 1), 0);
                    const remainingBudget = Math.max(0, MRB_BUDGET - usedBudget);
                    const budgetPct = Math.min(100, (usedBudget / MRB_BUDGET) * 100);
                    const budgetColor = usedBudget > MRB_BUDGET ? "#dc2626" : usedBudget > MRB_BUDGET * 0.8 ? "#d97706" : "#166534";
                    return (
                      <div style={{ marginLeft: 4 }}>
                        {/* Budget meter */}
                        <div style={{ marginBottom: 8, fontSize: 11 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 2 }}>
                            <span style={{ color: budgetColor, fontWeight: 600 }}>
                              Boost budget used: {usedBudget.toFixed(1)} / {MRB_BUDGET}
                            </span>
                            <span style={{ color: "#64748b" }}>remaining: {remainingBudget.toFixed(1)}</span>
                          </div>
                          <div style={{ height: 6, background: "#e2e8f0", borderRadius: 3, overflow: "hidden" }}>
                            <div style={{ height: "100%", width: `${budgetPct}%`, background: budgetColor, borderRadius: 3, transition: "width 0.2s" }} />
                          </div>
                        </div>
                        {/* Per-bucket grid */}
                        <div className="windfall-influence-boost-grid">
                           <span style={{ fontWeight: 600, color: "#475569", fontSize: 11 }}>
                             Bucket ({mrbEffectiveDate.getFullYear()}-{String(mrbEffectiveDate.getMonth() + 1).padStart(2, "0")})
                           </span>
                          <span style={{ fontWeight: 600, color: "#475569", fontSize: 11, textAlign: "center" }}>Nums</span>
                          <span style={{ fontWeight: 600, color: "#475569", fontSize: 11, textAlign: "center" }}>Boost ×</span>
                          {MRB_BUCKET_KEYS.map((k) => {
                            const count = monthlyRepeatBiasResult?.bucketNums[k].length ?? 0;
                            const isEmpty = count === 0;
                            const boost = mrbBucketBoosts[k] ?? 1;
                            const isActive = boost > 1;
                            return (
                              <React.Fragment key={k}>
                                <span style={{ color: isEmpty ? "#94a3b8" : isActive ? "#0d47a1" : "#374151", fontWeight: isActive ? 600 : 400 }}>
                                  {MRB_BUCKET_LABELS[k]}
                                </span>
                                <span style={{ textAlign: "center", color: isEmpty ? "#94a3b8" : "#374151", fontSize: 11 }}>
                                  {count}
                                </span>
                                <input
                                  type="number"
                                  min={1}
                                  max={10}
                                  step={0.5}
                                  disabled={isEmpty}
                                  value={boost}
                                  onChange={(e) => {
                                    const raw = parseFloat(e.target.value) || 1;
                                    const newBoost = Math.max(1, raw);
                                    const otherBudget = MRB_BUCKET_KEYS.reduce((s, ok) => ok === k ? s : s + Math.max(0, (mrbBucketBoosts[ok] ?? 1) - 1), 0);
                                    const maxForThis = 1 + Math.max(0, MRB_BUDGET - otherBudget);
                                    setMrbBucketBoosts(prev => ({ ...prev, [k]: Math.min(newBoost, maxForThis) }));
                                  }}
                                  style={{
                                    width: 60,
                                    background: isEmpty ? "#f1f5f9" : isActive ? "#eff6ff" : undefined,
                                    color: isEmpty ? "#94a3b8" : isActive ? "#0d47a1" : undefined,
                                    borderColor: isActive ? "#93c5fd" : undefined,
                                    cursor: isEmpty ? "not-allowed" : undefined,
                                  }}
                                  title={isEmpty ? "No numbers in this bucket this month" : `Boost multiplier for ${MRB_BUCKET_LABELS[k]} numbers`}
                                />
                              </React.Fragment>
                            );
                          })}
                        </div>
                        <label style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                          <input
                            type="checkbox"
                            checked={mrbIncludeSupp}
                            onChange={(e) => setMrbIncludeSupp(e.target.checked)}
                          />
                          Include supplementary numbers
                        </label>
                        <button
                          type="button"
                          style={{ fontSize: 11, padding: "2px 8px", marginBottom: 4 }}
                          onClick={() => setMrbBucketBoosts({ undrawn: 1, times1: 1, times2: 1, times3: 1, times4: 1, times5: 1, times6: 1, times7: 1, times8: 1 })}
                        >
                          Reset all boosts
                        </button>
                        {monthlyRepeatBiasResult && (
                          <div style={{ fontSize: 11, color: "#2b6cb0", marginTop: 4, background: "#f0f9ff", borderRadius: 6, padding: "6px 8px" }}>
                            <div style={{ fontWeight: 600, marginBottom: 2 }}>
                              {`${mrbEffectiveDate.getFullYear()}-${String(mrbEffectiveDate.getMonth() + 1).padStart(2, "0")}`}
                              {" — "}
                              Draws this month: {monthlyRepeatBiasResult.drawsSoFarThisMonth}
                              {" | "}supp: {mrbIncludeSupp ? "ON" : "OFF"}
                            </div>
                            {MRB_BUCKET_KEYS.map((k) => {
                              const nums = monthlyRepeatBiasResult.bucketNums[k];
                              const boost = mrbBucketBoosts[k] ?? 1;
                              if (nums.length === 0) return null;
                              return (
                                <div key={k} style={{ color: boost > 1 ? "#0d47a1" : "#64748b" }}>
                                  <b>{MRB_BUCKET_LABELS[k]} ({nums.length})</b>
                                  {boost > 1 && <span style={{ color: "#c05621", fontWeight: 700 }}> ×{boost}</span>}
                                  {": "}{nums.join(", ")}
                                </div>
                              );
                            })}
                          </div>
                        )}
                        {!monthlyRepeatBiasResult && (
                          <div style={{ fontSize: 11, color: "#64748b" }}>No history data — run a generation to populate buckets.</div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                    <div
                      id={GENERATION_SETUP_SUMMARY_TARGET_IDS.carryOver}
                      className="windfall-constraint-subgroup"
                      tabIndex={-1}
                    >
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>
                    Month-end carry-over bias
                    <span
                      style={{
                        marginLeft: 8,
                        fontSize: 11,
                        fontWeight: 400,
                        color: monthEndCarryOverWeighting.defaultEnabled ? "#166534" : "#92400e",
                        background: monthEndCarryOverWeighting.defaultEnabled ? "#dcfce7" : "#fef3c7",
                        borderRadius: 4,
                        padding: "1px 6px",
                      }}
                      title="Eligibility only. Auto must be explicitly enabled."
                    >
                      {monthEndCarryOverDefaultLabel}
                    </span>
                  </div>
                  <label style={{ display: "block", marginBottom: 6, fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={monthEndCarryOverBiasEnabled}
                      onChange={(e) => setMonthEndCarryOverBiasEnabledManual(e.target.checked)}
                      style={{ marginRight: 6 }}
                    />
                    Use month-end carry-over weighting in ranking and generation
                  </label>
                  <label style={{ display: "block", marginBottom: 8 }}><input type="checkbox" checked={monthEndCarryOverAutoEnabled} onChange={(e) => { setMonthEndCarryOverAutoEnabled(e.target.checked); setMonthEndCarryOverBiasEnabled(false); }} /> Auto-enable for positive early-month evidence</label>
                  <div role="status">Applied: {monthEndCarryOverBiasEnabled ? "On" : "Off"}. Selecting carry-over numbers does not enable weighting.</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", marginBottom: 6, fontSize: 12 }}>
                    <label title="Controls how far learned carry-over factors move away from neutral and how much ranking weight carry-over receives.">
                      Influence{" "}
                      <select
                        value={monthEndCarryOverStrength}
                        onChange={(e) => setMonthEndCarryOverStrengthManual(normalizeMonthEndCarryOverStrength(e.target.value))}
                        disabled={!monthEndCarryOverBiasEnabled}
                        style={{ marginLeft: 4, fontSize: 12 }}
                      >
                        {Object.entries(MONTH_END_CARRY_OVER_STRENGTHS).map(([value, settings]) => (
                          <option key={value} value={value}>
                            {settings.label} ({settings.rankingWeight.toFixed(2)} rank)
                          </option>
                        ))}
                      </select>
                    </label>
                    <label title="Use numbers that finished the source month undrawn and are still undrawn in the planning month.">
                      <input
                        type="checkbox"
                        checked={monthEndCarryOverIncludeMonthEndUndrawn}
                        onChange={(e) => setMonthEndCarryOverIncludeMonthEndUndrawnManual(e.target.checked)}
                        style={{ marginRight: 4 }}
                      />
                      Still-undrawn month-end
                    </label>
                    <label title="Use numbers that repeated from the source month's final draw into the planning month's first draw.">
                      <input
                        type="checkbox"
                        checked={monthEndCarryOverIncludeBoundaryRepeats}
                        onChange={(e) => setMonthEndCarryOverIncludeBoundaryRepeatsManual(e.target.checked)}
                        style={{ marginRight: 4 }}
                      />
                      Last-to-first repeats
                    </label>
                    <label title="Controls the extra multiplier when you click carry-over numbers in the Month-end carry-over bucket panel.">
                      Clicked boost{" "}
                      <select
                        value={selectedCarryOverBoostMode}
                        onChange={(e) => setSelectedCarryOverBoostModeManual(normalizeSelectedCarryOverBoostMode(e.target.value))}
                        disabled={!monthEndCarryOverBiasEnabled}
                        style={{ marginLeft: 4, fontSize: 12 }}
                      >
                        {Object.entries(SELECTED_CARRY_OVER_BOOSTS).map(([value, settings]) => (
                          <option key={value} value={value}>
                            {settings.label} (×{settings.factor})
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div style={{ fontSize: 11, color: "#64748b", lineHeight: 1.5 }}>
                    Numbers left undrawn at the previous month-end and/or last-to-first month-boundary repeats can be weighted up or down early in the next month. The automatic default turns on only when the next draw is inside the first 3 draws and at least one active signal has a positive weight.
                  </div>
                  <div style={{ marginTop: 6, fontSize: 11, color: "#334155", background: "#f8fafc", borderRadius: 6, padding: "6px 8px" }}>
                    <div style={{ fontWeight: 600, marginBottom: 2 }}>
                      Planning month {monthEndCarryOverWeighting.targetMonthLabel}
                      {monthEndCarryOverWeighting.sourceMonthLabel ? ` ← source ${monthEndCarryOverWeighting.sourceMonthLabel}` : ""}
                    </div>
                    <div>
                      Draws so far: {monthEndCarryOverWeighting.drawsSoFarThisMonth} · Active carry-over numbers: {monthEndCarryOverWeighting.activeNumbers.length}{monthEndCarryOverPoolBreakdown ? ` (${monthEndCarryOverPoolBreakdown})` : ""}
                    </div>
                    <div style={{ marginTop: 2 }}>
                      Direction: {monthEndCarryOverDirectionSummary}
                    </div>
                    <div style={{ marginTop: 2 }}>
                      {monthEndCarryOverTopWeightSummary
                        ? `Active weights: ${monthEndCarryOverTopWeightSummary}`
                        : "No active carry-over numbers are available for the current planning month."}
                    </div>
                    {selectedCarryOverBoostNumbers.length > 0 && (
                      <div style={{ marginTop: 6, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span style={{ color: "#14532d", fontWeight: 700 }}>
                          Selected carry-over boost: {selectedCarryOverBoostSummary} ×{selectedCarryOverBoostFactor} ({selectedCarryOverBoostSettings.label})
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedCarryOverBoostNumbers([])}
                          style={{ border: "1px solid #bbf7d0", borderRadius: 5, background: "#f0fdf4", color: "#166534", fontSize: 11, fontWeight: 700, padding: "2px 7px", cursor: "pointer" }}
                        >
                          Clear
                        </button>
                      </div>
                    )}
                  </div>
                    </div>

                  </section>
                </div>
              </div>
                </div>
              </InlineCollapsibleCard>

              <InlineCollapsibleCard
                id={ACTIVE_SETUP_PROVENANCE_TARGET_IDS.recencyLatestDraw}
                title="Recency & Latest Draw Rules"
                subtitle="Odd/even, selected/recent survivor weights, last-draw overlap, latest ±1/±2 targets, and repeat-window rules."
                collapsedSummary={`Last draw ${lastDrawOverlapRuleSummary} · SelHits ${rankingWeights.selHitsEnabled ? "on" : "off"} · RecentHits ${rankingWeights.recentHitsEnabled ? "on" : "off"} · ${latestNeighbourRuleLabel} ${latestNeighbourSupportEnabled ? "on" : "off"} · drought quotas ${droughtQuotaSummary} · latest ±1/±2 ${previousNeighbourConstraintNumbers.length || "off"} · repeat ${repeatUnionEnabled ? `last ${effectiveRepeatWindowSizeW}/M ${minFromRecentUnionM}` : "off"}`}
                defaultExpanded={false}
                expanded={recencyLatestDrawExpanded}
                onExpandedChange={setRecencyLatestDrawExpanded}
              >
                <div className="windfall-influences-grid">

              {/* Composition and recency-only generation controls */}
              <div className="windfall-influence-card">
                <h3 className="windfall-influence-card__title">Composition & Recency</h3>
                <p className="windfall-influence-card__subtitle">
                  Odd/even, last-draw overlap, latest-draw neighbour targets, and repeat-window rules.
                </p>
                <label>
                  <input type="checkbox" checked={useTrickyRule} onChange={(e) => setUseTrickyRule(e.target.checked)} style={{ marginRight: 6 }} />
                  Tricky Rule (reject 0:8 and 8:0)
                </label>
                <div
                  id={GENERATION_SETUP_SUMMARY_TARGET_IDS.ratios}
                  tabIndex={-1}
                  style={{ marginTop: 6 }}
                >
                  <b>Odd/Even ratios</b> (disable Tricky to use):
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginTop: 6 }}>
                    <button
                      type="button"
                      onClick={handleSelectAllRatios}
                      disabled={useTrickyRule || ratioOptionValues.length === 0 || allVisibleRatiosSelected}
                      title={useTrickyRule ? "Turn off Tricky Rule before selecting odd/even ratios" : "Select all odd/even ratios currently observed in the active window"}
                      style={{
                        minHeight: 30,
                        padding: "4px 9px",
                        border: "1px solid #cbd5e1",
                        borderRadius: 8,
                        background: useTrickyRule || ratioOptionValues.length === 0 || allVisibleRatiosSelected ? "#f1f5f9" : "#fff",
                        color: useTrickyRule || ratioOptionValues.length === 0 || allVisibleRatiosSelected ? "#94a3b8" : "#174ea6",
                        fontWeight: 800,
                        cursor: useTrickyRule || ratioOptionValues.length === 0 || allVisibleRatiosSelected ? "not-allowed" : "pointer",
                        fontSize: 12,
                      }}
                    >
                      Select all observed
                    </button>
                    <span style={{ fontSize: 11, color: "#64748b" }}>{selectedRatios.length}/{ratioOptionValues.length} selected</span>
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 6 }}>
                    {ratioOptions.map(({ ratio, count, percent }) => {
                      const selected = selectedRatios.includes(ratio);
                      const activeShare = activeOddEvenRatioShares[ratio] ?? 0;
                      const target = activeOddEvenRatioQuotas[ratio] ?? 0;
                      return (
                        <label
                          key={ratio}
                          title={`${ratio}: WFMQYH source ${count} draws (${percent}%); ${selected ? `active share ${activeShare.toFixed(1)}%, quota target ${target}/${oddEvenQuotaRequested}` : "not selected"}`}
                          style={{ opacity: useTrickyRule ? 0.4 : 1 }}
                        >
                          <input type="checkbox" checked={selected} disabled={useTrickyRule} onChange={() => handleRatioToggle(ratio)} style={{ marginRight: 6 }} />
                          {ratio}{selected ? ` · ${activeShare.toFixed(1)}% · ${target}/${oddEvenQuotaRequested} rows` : ""}
                        </label>
                      );
                    })}
                  </div>
                  <div aria-live="polite" style={{ marginTop: 6, fontSize: 11, color: "#64748b", lineHeight: 1.4 }}>
                    {rwr45Enabled
                      ? useTrickyRule ? "Ratio selections are paused by Tricky Rule; RwR45 uses original random coverage."
                        : selectedRatios.length ? "RwR45 honors these quotas across 7 rows (all 8 numbers per row); shares are rounded to whole rows. Coverage relaxation and post-filter shortfalls are reported in Trace."
                          : "No ratios selected: RwR45 uses original random coverage unless a selected-number terminal template is active."
                      : selectedRatios.length
                        ? `Selected shares rebalance to 100% of Count (${numCandidates}); final filters can still cause quota shortfalls.`
                        : "No odd/even quota is active."}
                  </div>
                </div>
                <div
                  style={{
                    marginTop: 8,
                    padding: "8px 10px",
                    border: `1px solid ${strictDroughtQuotaMode !== "off" || empiricalDroughtQuotaMode !== "off" ? "#c4b5fd" : "#e5e7eb"}`,
                    borderRadius: 6,
                    background: strictDroughtQuotaMode !== "off" || empiricalDroughtQuotaMode !== "off" ? "#f5f3ff" : "#fafafa",
                    display: "grid",
                    gap: 8,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                    <div style={{ fontSize: 12, fontWeight: 900 }}>Drought quota counts</div>
                    <InfoHelp label="Drought quota counts help">
                      Default-off generation quotas. Strict drought 6+ uses the current strict drought-break shortlist; empirical hazard uses the current smoothed empirical hazard shortlist. Manual modes use your chosen minimum count. Advised modes use no-lookahead replay evidence, stay capped at a low-count minimum of 1, and only apply when the replay beats an equal-size random baseline enough to justify it. These are hard quotas, not win probabilities.
                    </InfoHelp>
                  </div>
                  <div id={GENERATION_SETUP_SUMMARY_TARGET_IDS.droughtGovernor} tabIndex={-1}>
                    <DroughtEvidenceGovernorControls
                      profile={droughtEvidenceGovernorProfile}
                      onModeChange={setDroughtEvidenceGovernorMode}
                      onSettingsChange={setDroughtEvidenceGovernorSettings}
                    />
                  </div>
                  <div style={{ color: "#475569", fontSize: 12, lineHeight: 1.45 }}>
                    Quota overlap: {droughtQuotaOverlapNumbers.length ? droughtQuotaOverlapNumbers.join(", ") : "none"}. A number in both lists can satisfy both quota families, but still occupies one candidate slot.
                  </div>
                  <label><input type="checkbox" checked={droughtQuotaBoostEnabled} onChange={(e) => setDroughtQuotaBoostEnabled(e.target.checked)} /> Add rank weighting to active drought quotas (2x first to 1.125x eighth)</label>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 10 }}>
                    <div style={{ display: "grid", gap: 7, padding: 8, border: "1px solid #ddd6fe", borderRadius: 8, background: "#fff" }}>
                      <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 12, fontWeight: 800, flexWrap: "wrap" }}>
                        Strict drought 6+
                        <select
                          value={strictDroughtQuotaMode}
                          onChange={(event) => setStrictDroughtQuotaMode(event.target.value as StrictDroughtQuotaControlMode)}
                          style={{ minHeight: 30, borderRadius: 8, border: "1px solid #cbd5e1", padding: "3px 8px", fontWeight: 800 }}
                        >
                          <option value="off">Off</option>
                          <option value="advised">SDSR-advised</option>
                          <option value="manual">Manual minimum</option>
                        </select>
                      </label>
                      {strictDroughtQuotaMode === "manual" && (
                        <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 12, fontWeight: 700, flexWrap: "wrap" }}>
                          Minimum:
                          <input
                            type="number"
                            min={0}
                            max={8}
                            value={strictDroughtQuotaManualMin}
                            onChange={(event) => {
                              const value = Number(event.target.value);
                              const safe = Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
                              setStrictDroughtQuotaManualMin(Math.min(safe, 8));
                            }}
                            style={{ width: 60 }}
                          />
                          <span style={{ color: "#6b21a8", fontSize: 11, fontWeight: 800 }}>
                            {strictDroughtQuotaEligibleNumbers.length} eligible now
                          </span>
                        </label>
                      )}
                      <div style={{ color: "#475569", fontSize: 11, lineHeight: 1.45 }}>
                        {strictDroughtQuotaMode === "off"
                          ? <>Off. Current eligible top {STRICT_DROUGHT_QUOTA_TOP_K}: {strictDroughtQuotaEligibleNumbers.length ? strictDroughtQuotaEligibleNumbers.join(", ") : "none after active exclusions"}.</>
                          : strictDroughtQuotaMode === "advised"
                            ? <>{strictDroughtQuotaAdvice.traceLabel}. Effective minimum {strictDroughtQuotaEffectiveMin}. {strictDroughtQuotaAdvice.reason}</>
                            : <>Manual minimum {strictDroughtQuotaEffectiveMin}. Current eligible strict shortlist: {strictDroughtQuotaEligibleNumbers.length ? strictDroughtQuotaEligibleNumbers.join(", ") : "none after active exclusions"}.</>}
                      </div>
                      {strictDroughtQuotaEffectiveMin > strictDroughtQuotaEligibleNumbers.length && <p role="alert">Generation blocked: requested {strictDroughtQuotaEffectiveMin}, only {strictDroughtQuotaEligibleNumbers.length} eligible. Change the request or exclusions.</p>}
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, color: "#334155", fontSize: 11 }}>
                        <span style={{ fontWeight: 800 }}>Replay</span>
                        <span>{strictDroughtQuotaAdvice.sourceLabel}</span>
                        <span>Trials {strictDroughtQuotaAdvice.trials}</span>
                        <span>1-3 {formatDroughtQuotaPct(strictDroughtQuotaAdvice.oneToThreeHitRate)}</span>
                        <span>Random {formatDroughtQuotaPct(strictDroughtQuotaAdvice.expectedRandomOneToThreeHitRate)}</span>
                      </div>
                      <DroughtQuotaCountReplayRows rows={strictDroughtQuotaAdvice.countSummaries} />
                    </div>
                    <div style={{ display: "grid", gap: 7, padding: 8, border: "1px solid #bae6fd", borderRadius: 8, background: "#fff" }}>
                      <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 12, fontWeight: 800, flexWrap: "wrap" }}>
                        Empirical hazard
                        <select
                          value={empiricalDroughtQuotaMode}
                          onChange={(event) => setEmpiricalDroughtQuotaMode(event.target.value as StrictDroughtQuotaControlMode)}
                          style={{ minHeight: 30, borderRadius: 8, border: "1px solid #cbd5e1", padding: "3px 8px", fontWeight: 800 }}
                        >
                          <option value="off">Off</option>
                          <option value="advised">Hazard-advised</option>
                          <option value="manual">Manual minimum</option>
                        </select>
                      </label>
                      {empiricalDroughtQuotaMode === "manual" && (
                        <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 12, fontWeight: 700, flexWrap: "wrap" }}>
                          Minimum:
                          <input
                            type="number"
                            min={0}
                            max={8}
                            value={empiricalDroughtQuotaManualMin}
                            onChange={(event) => {
                              const value = Number(event.target.value);
                              const safe = Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
                              setEmpiricalDroughtQuotaManualMin(Math.min(safe, 8));
                            }}
                            style={{ width: 60 }}
                          />
                          <span style={{ color: "#0369a1", fontSize: 11, fontWeight: 800 }}>
                            {empiricalDroughtQuotaEligibleNumbers.length} eligible now
                          </span>
                        </label>
                      )}
                      <div style={{ color: "#475569", fontSize: 11, lineHeight: 1.45 }}>
                        {empiricalDroughtQuotaMode === "off"
                          ? <>Off. Current eligible top {STRICT_DROUGHT_QUOTA_TOP_K}: {empiricalDroughtQuotaEligibleNumbers.length ? empiricalDroughtQuotaEligibleNumbers.join(", ") : "none after active exclusions"}.</>
                          : empiricalDroughtQuotaMode === "advised"
                            ? <>{empiricalDroughtQuotaAdvice.traceLabel}. Effective minimum {empiricalDroughtQuotaEffectiveMin}. {empiricalDroughtQuotaAdvice.reason}</>
                            : <>Manual minimum {empiricalDroughtQuotaEffectiveMin}. Current eligible empirical shortlist: {empiricalDroughtQuotaEligibleNumbers.length ? empiricalDroughtQuotaEligibleNumbers.join(", ") : "none after active exclusions"}.</>}
                      </div>
                      {empiricalDroughtQuotaEffectiveMin > empiricalDroughtQuotaEligibleNumbers.length && <p role="alert">Generation blocked: requested {empiricalDroughtQuotaEffectiveMin}, only {empiricalDroughtQuotaEligibleNumbers.length} eligible. Change the request or exclusions.</p>}
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, color: "#334155", fontSize: 11 }}>
                        <span style={{ fontWeight: 800 }}>Replay</span>
                        <span>{empiricalDroughtQuotaAdvice.sourceLabel}</span>
                        <span>Trials {empiricalDroughtQuotaAdvice.trials}</span>
                        <span>1-3 {formatDroughtQuotaPct(empiricalDroughtQuotaAdvice.oneToThreeHitRate)}</span>
                        <span>Random {formatDroughtQuotaPct(empiricalDroughtQuotaAdvice.expectedRandomOneToThreeHitRate)}</span>
                      </div>
                      <DroughtQuotaCountReplayRows rows={empiricalDroughtQuotaAdvice.countSummaries} />
                    </div>
                  </div>
                </div>
                <div
                  style={{
                    marginTop: 8,
                    padding: "8px 10px",
                    border: `1px solid ${previousNeighbourConstraintNumbers.length ? "#86efac" : "#e5e7eb"}`,
                    borderRadius: 6,
                    background: previousNeighbourConstraintNumbers.length ? "#f0fdf4" : "#fafafa",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                    <div style={{ fontSize: 13, fontWeight: 800 }}>Latest Draw ±1/±2 Constraint Builder</div>
                    <InfoHelp label="Latest draw ±1/±2 constraint builder help">
                      Shows the most recent draw in the active WFMQYH window and lets you choose exact -2, -1, +1, or +2 target numbers. By default each selected target is passed into generation as a required forced number, and a candidate holds only eight, so the pooled forced total is capped at eight across every panel that contributes one. Tick \"Require the count, not these exact numbers\" to send the quantity instead: how many of your targets sit within +/-1 and how many within +/-2, leaving the generator to choose which numbers satisfy it. A count is not a list, so the eight-slot cap stops applying. Either way this is user-directed, not an automatic prediction.
                    </InfoHelp>
                  </div>
                  <div style={{ marginTop: 5, color: "#64748b", fontSize: 11, lineHeight: 1.45 }}>
                    Default off until one or more target numbers are selected. Selected targets are combined with Number Trends forced numbers before candidate generation.
                  </div>
                  {(() => {
                    const forcedCount = generationForcedNumbers.length;
                    const atLimit = forcedCount >= 8;
                    const otherHolders = forcedInclusionSources
                      .filter((source) => source.label !== "Latest draw ±1/±2 builder" && source.numbers.length > 0)
                      .map((source) => `${source.label} ${source.numbers.length}`);
                    const ticked = previousNeighbourConstraintNumbers.length;
                    const { pm1, pm2 } = previousNeighbourCountRequirement;
                    return (
                      <div
                        data-testid="previous-neighbour-forced-budget"
                        style={{
                          marginTop: 8, padding: "7px 9px", borderRadius: 8, fontSize: 11, lineHeight: 1.5,
                          border: `1px solid ${atLimit && !previousNeighbourCountRequirementActive ? "#f0b429" : "#dbe4ee"}`,
                          background: atLimit && !previousNeighbourCountRequirementActive ? "#fffaf0" : "#fbfdff",
                          color: "#475569",
                        }}
                      >
                        {previousNeighbourCountRequirementActive ? (
                          <div>
                            <strong style={{ color: "#0f172a" }}>Asking for a count, not these numbers.</strong>{" "}
                            {ticked} ticked {ticked === 1 ? "target becomes" : "targets become"} a requirement of{" "}
                            <strong>{pm1} within ±1</strong> and <strong>{pm2} within ±2</strong> of the latest draw, with the
                            generator choosing which. They are not forced inclusions while this is on, so the eight-slot
                            limit does not apply and you can tick as many as you like.
                          </div>
                        ) : (
                          <div>
                            <strong style={{ color: atLimit ? "#92400e" : "#0f172a" }}>{forcedCount} of 8 forced</strong>
                            {" — "}
                            {atLimit
                              ? "full. Every ticked target is a forced inclusion, a candidate holds eight numbers, and a ninth disables Generate in Generated Candidates."
                              : "every ticked target is a forced inclusion, and a candidate holds only eight numbers."}
                            {otherHolders.length > 0 && (
                              <> Other panels hold slots too: {otherHolders.join(", ")}.</>
                            )}
                          </div>
                        )}
                        <label style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 6, cursor: ticked > 0 ? "pointer" : "not-allowed", opacity: ticked > 0 ? 1 : 0.55 }}>
                          <input
                            type="checkbox"
                            disabled={ticked === 0}
                            checked={previousNeighbourCountRequirementEnabled}
                            onChange={(event) => setPreviousNeighbourCountRequirementEnabled(event.currentTarget.checked)}
                          />
                          <span>Require the count, not these exact numbers</span>
                        </label>
                        {previousNeighbourCountRequirementEnabled && ticked > 0 && !latestNeighbourSupportEnabled && (
                          <div style={{ marginTop: 5, color: "#92400e", fontWeight: 700 }}>
                            Latest-draw neighbour support is switched off, so this count is not reaching the generator.
                            Turn that on for the requirement to apply.
                          </div>
                        )}
                      </div>
                    );
                  })()}
                  <div
                    data-testid="latest-neighbour-atlas-reference"
                    style={{
                      marginTop: 8,
                      padding: "8px 10px",
                      border: "1px solid #bfdbfe",
                      borderRadius: 8,
                      background: "#f7fbff",
                      color: "#334155",
                      fontSize: 11,
                      lineHeight: 1.45,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                      <strong style={{ color: "#0f172a", fontSize: 12 }}>Shared Neighbour Atlas reference</strong>
                      <span style={{ color: "#1d4ed8", fontWeight: 850 }}>Observe-only</span>
                    </div>
                    {previousNeighbourAtlasEvidence ? (
                      <>
                        <div style={{ marginTop: 4 }}>
                          {previousNeighbourAtlasEvidence.historySourceLabel} · {previousNeighbourAtlasEvidence.scope === "mains" ? "mains only" : "mains + supps"} · lookback {previousNeighbourAtlasEvidence.lookbackDraws} · target D{previousNeighbourAtlasEvidence.targetDrawOrdinal ?? "?"}{previousNeighbourAtlasEvidence.targetMonthExpectedDrawCount ? ` of ${previousNeighbourAtlasEvidence.targetMonthExpectedDrawCount}` : ""}.
                        </div>
                        <div>
                          Current cloud: {previousNeighbourAtlasEvidence.currentCloud?.targetCount ?? 0} unique targets; {previousNeighbourAtlasEvidence.currentCloud?.ambiguousTargetNumbers.length ?? 0} ambiguous. {previousNeighbourAtlasEvidence.ordinalEvidence ? `${previousNeighbourAtlasEvidence.ordinalEvidence.sampleQuality} sample · ${previousNeighbourAtlasEvidence.ordinalEvidence.trials} comparable D${previousNeighbourAtlasEvidence.targetDrawOrdinal ?? "?"} transitions · lift ${previousNeighbourAtlasEvidence.ordinalEvidence.lift === null ? "n/a" : `x${previousNeighbourAtlasEvidence.ordinalEvidence.lift.toFixed(2)}`}.` : "No matching draw-ordinal sample."}
                        </div>
                      </>
                    ) : (
                      <div style={{ marginTop: 4 }}>Atlas evidence is not available yet.</div>
                    )}
                    <div style={{ marginTop: 4, color: "#64748b" }}>
                      This card supplies context only. It does not select builder targets, force numbers, or change Latest support.
                    </div>
                  </div>
                  <div
                    id={GENERATION_SETUP_SUMMARY_TARGET_IDS.latestNeighbour}
                    tabIndex={-1}
                    style={{
                      marginTop: 8,
                      padding: "8px 10px",
                      border: `1px solid ${latestNeighbourSupportEnabled ? "#93c5fd" : "#e5e7eb"}`,
                      borderRadius: 6,
                      background: latestNeighbourSupportEnabled ? "#eff6ff" : "#fafafa",
                      display: "grid",
                      gap: 6,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, fontWeight: 800 }}>
                        <input
                          type="checkbox"
                          checked={latestNeighbourSupportEnabled}
                          disabled
                          title="Set by the one ±1/±2 switch in Previous ±1/±2 Neighbour Diagnostics."
                          onChange={(event) => setLatestNeighbourSupportEnabled(event.target.checked)}
                        />
                        Latest support ({latestNeighbourRuleLabel})
                        <span style={{ fontSize: 11, fontWeight: 600, color: "#6b7280" }}>· set in Previous ±1/±2 Neighbour Diagnostics</span>
                        <InfoHelp label="Latest draw support help">
                          Default off. Windfall screens the latest real draw's neighbours for exclusions, recent streaks and monthly terminal-family drought. The first two modes require at least one eligible neighbour; Separate counts requires exactly the specified counts. Trace records the mode, eligible targets and rejections.
                        </InfoHelp>
                      </label>
                      <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 800, color: "#334155" }}>
                        Mode
                        <select
                          value={latestNeighbourCountSettings.enabled ? "exact" : latestNeighbourSupportMode}
                          onChange={(event) => {
                            const exact = event.target.value === "exact";
                            setLatestNeighbourCountSettings(current => ({ ...current, enabled: exact }));
                            setLatestNeighbourSupportMode(exact ? "pm1pm2" : normalizeLatestNeighbourSupportMode(event.target.value));
                          }}
                          disabled={!latestNeighbourSupportEnabled}
                          style={{
                            minHeight: 30,
                            borderRadius: 8,
                            border: "1px solid #cbd5e1",
                            padding: "3px 8px",
                            background: latestNeighbourSupportEnabled ? "#fff" : "#f1f5f9",
                            color: latestNeighbourSupportEnabled ? "#0f172a" : "#94a3b8",
                            fontWeight: 800,
                          }}
                        >
                          <option value="pm1">±1 only</option>
                          <option value="pm1pm2">±1 and ±2</option>
                          <option value="exact">Separate counts</option>
                        </select>
                      </label>
                    </div>
                    {latestNeighbourCountSettings.enabled ? <>
                      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                        {(["pm1", "pm2"] as const).map((key, index) => <HigField key={key} label={`Exact ±${index + 1} count`}>
                          <select value={latestNeighbourCountSettings[key]} disabled={!latestNeighbourSupportEnabled}
                            onChange={event => {
                              const count = Number(event.currentTarget.value);
                              setLatestNeighbourCountSettings(current => ({ ...current, [key]: count }));
                            }}>
                            {Array.from({ length: 9 }, (_, n) => <option key={n} value={n}>{n}</option>)}
                          </select>
                        </HigField>)}
                      </div>
                      <div>Counts cover all eight numbers. A shared neighbour counts toward both totals and takes one slot. The 3x neighbour boost is not used in this mode.</div>
                      {latestNeighbourExactPreview && <div role="status">
                        Eligible: ±1 {latestNeighbourExactPreview.availability.pm1} · ±2 {latestNeighbourExactPreview.availability.pm2} · both {latestNeighbourExactPreview.availability.both} · neither {latestNeighbourExactPreview.availability.neither}
                      </div>}
                      {latestNeighbourExactPreview?.error && <div role="alert">{latestNeighbourExactPreview.error}</div>}
                    </> : <label title="Set by the one ±1/±2 switch in Previous ±1/±2 Neighbour Diagnostics."><input type="checkbox" checked={latestNeighbourBoostEnabled} disabled onChange={(e) => setLatestNeighbourBoostEnabled(e.target.checked)} /> Add 3x sampling boost to eligible neighbour targets</label>}
                    <NeighbourProfileDistributionPanel
                      enabled={latestNeighbourProfileQuotasEnabled}
                      onEnabledChange={setLatestNeighbourProfileQuotasEnabled}
                      countScope={latestNeighbourCountScope}
                      onCountScopeChange={setLatestNeighbourCountScope}
                      plan={latestNeighbourProfilePlan}
                      requested={numCandidates}
                      disabledReason={latestNeighbourProfileDisabledReason}
                    />
                    <InfoHelp label="Neighbour eligibility and weighting">Uses {latestNeighbourSupportModeLabel(latestNeighbourSupportMode)} from the latest active draw. Fixed screens: streak above 7 in the latest 10 draws; drought above 6 with clustered undrawn terminal companions, except at month end. Quota alone is neutral weighting (1x). The optional 3x boost compounds with other weights; it is not a probability.</InfoHelp>
                  </div>
                  {userExclusionReminder && (
                    <div role="status" style={{ marginTop: 6, color: "#475569", fontSize: 11, lineHeight: 1.45 }}>
                      {userExclusionReminder}. Excluded numbers cannot be selected as ±1/±2 required targets.
                    </div>
                  )}
                  <div
                    aria-label="Latest draw ±1/±2 legend"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: 8,
                      marginTop: 8,
                      color: "#475569",
                      fontSize: 11,
                      lineHeight: 1.35,
                    }}
                  >
                    <span style={{ fontWeight: 800, color: "#334155" }}>Legend</span>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <span aria-hidden="true" style={{ width: 14, height: 14, borderRadius: 4, border: "1px solid #d7dde8", background: "#fff" }} />
                      White = valid unselected target
                    </span>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <span aria-hidden="true" style={{ width: 14, height: 14, borderRadius: 4, border: "1px solid #f59e0b", background: "#fffbeb" }} />
                      Duplicate target
                    </span>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <span aria-hidden="true" style={{ width: 14, height: 14, borderRadius: 4, border: "1px solid #15803d", background: "#dcfce7" }} />
                      Selected required target
                    </span>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <span aria-hidden="true" className="windfall-previous-neighbour-target-value">17</span>
                      Magenta number = generated ± value
                    </span>
                    <span>Dash/grey = outside 1-45 or forced-number limit reached</span>
                  </div>
                  {previousNeighbourConstraintRows.length ? (
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))", gap: 6, marginTop: 8 }}>
                      {previousNeighbourConstraintRows.map((row) => (
                        <div key={row.source} style={{ display: "grid", gridTemplateColumns: "34px repeat(4, minmax(42px, 1fr))", gap: 4, alignItems: "center" }}>
                          <span style={{
                            display: "inline-flex",
                            justifyContent: "center",
                            alignItems: "center",
                            height: 28,
                            borderRadius: 999,
                            border: "1px solid #cbd5e1",
                            background: "#fff",
                            fontSize: 12,
                            fontWeight: 800,
                          }}>
                            {row.source}
                          </span>
                          {row.targetOptions.map((target) => {
                            const isSelected = target.value != null && previousNeighbourConstraintNumberSet.has(target.value);
                            const duplicate = target.value != null && row.duplicateTargets.includes(target.value);
                            const isUserExcluded = target.value != null && selectionUnavailableSet.has(target.value);
                            const wouldOverflow = target.value != null && !isSelected && !generationForcedNumbers.includes(target.value) && generationForcedNumbers.length >= 8;
                            const disabled = target.value == null || wouldOverflow || isUserExcluded;
                            return (
                              <button
                                key={target.label}
                                type="button"
                                disabled={disabled}
                                onClick={() => target.value != null && togglePreviousNeighbourTarget(target.value)}
                                aria-pressed={isSelected}
                                aria-label={isUserExcluded ? `Number ${target.value} is unavailable because it is excluded` : undefined}
                                title={isUserExcluded ? `Clear the active exclusion or turn off the rule before selecting ${target.value}.` : undefined}
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  gap: 3,
                                  minHeight: 30,
                                  borderRadius: 8,
                                  border: `1px solid ${isSelected ? "#15803d" : duplicate ? "#f59e0b" : "#d7dde8"}`,
                                  background: isSelected ? "#dcfce7" : duplicate ? "#fffbeb" : isUserExcluded ? "#f1f5f9" : "#fff",
                                  color: disabled ? "#94a3b8" : "#111827",
                                  fontSize: 12,
                                  fontWeight: 800,
                                  cursor: disabled ? "not-allowed" : "pointer",
                                }}
                              >
                                <span>{target.label}</span>
                                <span className={target.value != null ? "windfall-previous-neighbour-target-value" : undefined}>
                                  {target.value ?? "-"}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ marginTop: 8, color: "#64748b", fontSize: 12 }}>
                      No valid latest draw is available for ±1/±2 target selection.
                    </div>
                  )}
                  <div style={{ marginTop: 8, color: "#334155", fontSize: 12 }}>
                    <b>Required ±1/±2 targets</b> ({previousNeighbourConstraintNumbers.length}): {previousNeighbourConstraintNumbers.length ? previousNeighbourConstraintNumbers.join(", ") : "none"}
                    {previousNeighbourConstraintNumbers.length ? (
                      <button
                        type="button"
                        onClick={() => setPreviousNeighbourConstraintNumbers([])}
                        style={{
                          marginLeft: 8,
                          minHeight: 28,
                          borderRadius: 8,
                          border: "1px solid #cfd6e2",
                          background: "#fff",
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        Clear
                      </button>
                    ) : null}
                  </div>
                  {previousNeighbourLatestDraw ? (
                    <div
                      style={{
                        marginTop: 8,
                        padding: "8px 10px",
                        borderTop: "1px solid #e2e8f0",
                        background: "#fff",
                        borderRadius: 6,
                        color: "#334155",
                        fontSize: 12,
                        display: "grid",
                        gap: 6,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 11,
                          fontWeight: 800,
                          textTransform: "uppercase",
                          letterSpacing: 0.4,
                          color: "#475569",
                        }}
                      >
                        Latest draw used
                      </div>
                      <div>
                        <b>Date</b>: {previousNeighbourLatestDraw.date || "Unknown"}
                      </div>
                      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                        <b>Latest main numbers</b>
                        {previousNeighbourLatestDraw.main.map((number) => (
                          <span
                            key={`latest-main-${number}`}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              minWidth: 26,
                              minHeight: 24,
                              padding: "0 7px",
                              borderRadius: 999,
                              border: "1px solid #cbd5e1",
                              background: "#f8fafc",
                              color: "#0f172a",
                              fontWeight: 800,
                              fontVariantNumeric: "tabular-nums",
                            }}
                          >
                            {number}
                          </span>
                        ))}
                      </div>
                      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                        <b>Latest supp numbers</b>
                        {previousNeighbourLatestDraw.supp.length ? previousNeighbourLatestDraw.supp.map((number) => (
                          <span
                            key={`latest-supp-${number}`}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              minWidth: 26,
                              minHeight: 24,
                              padding: "0 7px",
                              borderRadius: 999,
                              border: "1px solid #d7b955",
                              background: "#fffbeb",
                              color: "#713f12",
                              fontWeight: 800,
                              fontVariantNumeric: "tabular-nums",
                            }}
                          >
                            {number}
                          </span>
                        )) : (
                          <span style={{ color: "#64748b" }}>none</span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div style={{ marginTop: 8, color: "#64748b", fontSize: 12 }}>
                      Latest draw used: none in active window.
                    </div>
                  )}
                  {generationForcedOverflow ? (
                    <div style={{ marginTop: 6, color: "#b91c1c", fontSize: 12, fontWeight: 700 }}>
                      Combined forced numbers total {generationForcedNumbers.length}; an 8-number candidate cannot contain more than 8.
                    </div>
                  ) : null}
                </div>
                <div
                  aria-label="Last draw match bias and repeat pool controls"
                  style={{
                    marginTop: 10,
                    padding: "10px 12px",
                    border: "1px solid rgba(239, 68, 68, 0.5)",
                    borderRadius: 8,
                    background: "rgba(254, 242, 242, 0.5)",
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 800, color: "#991b1b" }}>
                    Latest-draw overlap controls
                  </div>
                  <div style={{ marginTop: 8, display: "flex", flexWrap: "wrap", gap: "8px 14px", alignItems: "center" }}>
                    <label title="Choose how strictly each candidate must overlap with the immediate previous draw.">
                      <span style={{ fontWeight: 900, textDecoration: "underline", textUnderlineOffset: "2px" }}>Last draw</span> overlap rule:
                      <select
                        value={lastDrawOverlapRuleMode}
                        onChange={(e) => {
                          const selectedMode = e.target.value as LastDrawOverlapRuleMode;
                          if (selectedMode === "customRange") return;
                          const nextMode = selectedMode;
                          const nextCount = nextMode === "atLeast" && lastDrawOverlapRuleCount === 0
                            ? 1
                            : lastDrawOverlapRuleCount;
                          applyLastDrawOverlapRule(nextMode, nextCount);
                        }}
                        style={{ marginLeft: 6 }}
                      >
                        {lastDrawOverlapRuleMode === "customRange" && (
                          <option value="customRange">Custom range</option>
                        )}
                        {lastDrawOverlapModeOptions.map((option) => (
                          <option key={option.value} value={option.value}>{option.label}</option>
                        ))}
                      </select>
                    </label>
                    <label title="The number of matches to compare against the immediate previous draw.">
                      Count:
                      <select
                        value={lastDrawOverlapRuleCount}
                        onChange={(e) => {
                          if (lastDrawOverlapRuleMode === "customRange") return;
                          applyLastDrawOverlapRule(lastDrawOverlapRuleMode, Number(e.target.value));
                        }}
                        disabled={lastDrawOverlapRuleMode === "off" || lastDrawOverlapRuleMode === "customRange"}
                        style={{ marginLeft: 6, opacity: lastDrawOverlapRuleMode === "off" || lastDrawOverlapRuleMode === "customRange" ? 0.45 : 1 }}
                      >
                        {lastDrawOverlapCountOptions.map((v) => (
                          <option key={v} value={v}>{v}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div style={{ marginTop: 4, color: "#64748b", fontSize: 11, lineHeight: 1.45 }}>
                    Active strict rule: <strong>{lastDrawOverlapRuleSummary}</strong>. Off means no hard latest-draw overlap filter. Exactly 0 is the clean no-repeat setting.
                    {" "}<span style={{ fontWeight: 900, textDecoration: "underline", textUnderlineOffset: "2px" }}>Last draw</span> match bias below is only a soft weighting strength.
                    {lastDrawOverlapRuleMode === "customRange" ? " This saved state uses a legacy min/max range; choose a mode above to normalize it." : ""}
                  </div>
                  <div style={{ marginTop: 8 }}>
                    <label title="Soft last-draw overlap strength. With minimum matches at 0 it penalizes latest-draw numbers; with minimum matches above 0 it favours higher overlap among candidates that pass the minimum.">
                      <span style={{ fontWeight: 900, textDecoration: "underline", textUnderlineOffset: "2px" }}>Last draw</span> match bias:
                      <input type="number" min={0} max={5} step={0.1} value={recentMatchBias} onChange={(e) => setRecentMatchBias(Number(e.target.value))} style={{ width: 70, marginLeft: 6 }} />
                    </label>
                    <span style={{ marginLeft: 6, color: "#b91c1c", fontSize: 11, fontWeight: 700 }}>
                      max 5
                    </span>
                    <div style={{ marginTop: 4, color: "#64748b", fontSize: 11, lineHeight: 1.45 }}>
                      0 is off. This is a local generation bias, not a WFMQYH control.
                    </div>
                  </div>
                  <div style={{ marginTop: 8 }}>
                    <label title="Within the active WFMQYH history, build a pool from every number seen in the newest W real draws.">
                      Look back over <span style={{ fontWeight: 900, textDecoration: "underline", textUnderlineOffset: "2px" }}>newest draws</span>:
                      <input type="number" min={0} max={Math.max(realHistory.length, repeatWindowSizeW)} value={repeatWindowSizeW} onChange={(e) => { setRepeatWindowAuto(false); setRepeatWindowSizeW(Math.max(0, Math.trunc(Number(e.target.value)) || 0)); }} style={{ width: 70, marginLeft: 6 }} />
                    </label>
                    <label style={{ marginLeft: 10 }}><input type="checkbox" checked={repeatWindowAuto} onChange={(e) => setRepeatWindowAuto(e.target.checked)} /> Use current-month default</label>
                    <label style={{ marginLeft: 10 }}>
                      Minimum candidate numbers from that pool:
                      <input
                        type="number"
                        aria-label="Minimum candidate numbers from newest-draw pool"
                        min={0}
                        max={8}
                        value={minFromRecentUnionM}
                        onChange={(e) => {
                          const value = Number(e.target.value);
                          const safeValue = Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
                          setMinFromRecentUnionM(Math.min(safeValue, 8));
                        }}
                        style={{ width: 60, marginLeft: 6 }}
                      />
                    </label>
	                    <span style={{ color: "#991b1b", fontSize: 11, fontWeight: 800 }}>
	                      {repeatUnionInputMax} available slots
	                    </span>
	                    <div style={{ marginTop: 4, color: "#475569", fontSize: 11, lineHeight: 1.45 }}>
                      Default follows the latest observed month: {latestObservedMonthDrawCount
                        ? <>{latestObservedMonthDrawCount.monthLabel} has {latestObservedMonthDrawCount.drawCount} completed draw{latestObservedMonthDrawCount.drawCount === 1 ? "" : "s"}{repeatWindowDefaultFromLatestMonth !== latestObservedMonthDrawCount.drawCount ? `; active WFMQYH caps this to ${repeatWindowDefaultFromLatestMonth}` : ""}.</>
                        : <>no dated real month is available, so the active WFMQYH size is used.</>}
	                    </div>
	                    <div style={{ marginTop: 4, color: "#475569", fontSize: 11, lineHeight: 1.45 }}>
	                      Unique numbers in this newest-draw pool: <strong>{repeatUnionUniqueCount}</strong>. Requests can be 0-8; the current compatible maximum is <strong>{repeatUnionCandidateMax}</strong>. Larger requests are retained but block generation.
	                    </div>
	                    {repeatUnionMonthlyFeasibility && repeatUnionMonthlyFeasibility.maxFeasibleHits < repeatUnionRawCandidateMax && (
	                      <div style={{ marginTop: 4, color: "#991b1b", fontSize: 11, fontWeight: 800, lineHeight: 1.45 }}>
	                        Monthly/stage bucket counts require at least {repeatUnionMonthlyFeasibility.requiredOutsideRepeat} number{repeatUnionMonthlyFeasibility.requiredOutsideRepeat === 1 ? "" : "s"} outside this newest-draw pool, so the repeat-pool minimum cannot be higher than {repeatUnionMonthlyFeasibility.maxFeasibleHits}.
	                      </div>
	                    )}
	                    <div style={{ marginTop: 4, color: "#64748b", fontSize: 11, lineHeight: 1.45 }}>
                      {repeatUnionEnabled
                        ? <>Builds a pool from every number seen in the newest {effectiveRepeatWindowSizeW} active WFMQYH draw{effectiveRepeatWindowSizeW === 1 ? "" : "s"}. Each candidate must contain at least {minFromRecentUnionM} number{minFromRecentUnionM === 1 ? "" : "s"} from that pool.</>
                        : <>Off because the minimum is 0. If the minimum is raised above 0, the pool will use the newest {effectiveRepeatWindowSizeW} active WFMQYH draw{effectiveRepeatWindowSizeW === 1 ? "" : "s"}.</>}
                      {" "}It never uses the oldest draws first and does not change WFMQYH.
                    </div>
                  </div>
                </div>
                <RankingWeightsPanel
                  weights={rankingWeights}
                  setWeights={setRankingWeights}
                  scope="recency"
                  title="SelHits / RecentHits Survivor Weights"
                  selectedNumberCount={userSelectedNumbers.length}
                />
              </div>
                </div>
              </InlineCollapsibleCard>

              <InlineCollapsibleCard
                id={ACTIVE_SETUP_PROVENANCE_TARGET_IDS.filtersDistance}
                title="Hard Filters"
                subtitle="Strict post-generation filters only."
                collapsedSummary={`Entropy ${entropyEnabled ? entropyThreshold : "off"} · Hamming ${hammingEnabled ? hammingThreshold : "off"} · Jaccard ${jaccardEnabled ? `${Math.round(jaccardThreshold * 100)}%` : "off"} · Rdy filters ${readinessHardFilterSummary}`}
                defaultExpanded={false}
                expanded={hardFiltersExpanded}
                onExpandedChange={setHardFiltersExpanded}
              >
                <div className="windfall-influences-grid">

              {/* Strict post-generation filters */}
              <div className="windfall-influence-card">
                {/* Entropy and distance filters */}
                <div>
                  <h3 className="windfall-influence-card__title">Entropy & Distance</h3>
                  <p className="windfall-influence-card__subtitle">
                    Strict filters applied after candidates are created.
                  </p>
                  <div style={{ display: "grid", gap: 4, marginBottom: 8, color: "#4b5563", fontSize: 12, lineHeight: 1.35 }}>
                    <span>Entropy preview: {previewStats.entropy}/100 candidates pass</span>
                    <span>Hamming preview: {previewStats.hamming}/100 candidates pass</span>
                    <span>Jaccard preview: {previewStats.jaccard}/100 candidates pass</span>
                  </div>
                  <div className="windfall-core-filter-grid">
                    <label className="windfall-core-filter-control">
                      <span className="windfall-core-filter-control__label">
                        <input type="checkbox" checked={entropyEnabled} onChange={(e) => setEntropyEnabled(e.target.checked)} />
                        Entropy (threshold {entropyThreshold})
                      </span>
                      <HigSlider className="windfall-core-filter-control__range" min={0} max={6} step={0.1} value={entropyThreshold} onCommit={setEntropyThreshold} />
                    </label>
                    <label className="windfall-core-filter-control">
                      <span className="windfall-core-filter-control__label">
                        <input type="checkbox" checked={hammingEnabled} onChange={(e) => setHammingEnabled(e.target.checked)} />
                        Hamming (min {hammingThreshold})
                      </span>
                      <HigSlider className="windfall-core-filter-control__range" min={0} max={8} step={1} value={hammingThreshold} onCommit={setHammingThreshold} />
                    </label>
                    <label className="windfall-core-filter-control">
                      <span className="windfall-core-filter-control__label">
                        <input type="checkbox" checked={jaccardEnabled} onChange={(e) => setJaccardEnabled(e.target.checked)} />
                        Jaccard (max {Math.round(jaccardThreshold * 100)}%)
                      </span>
                      <HigSlider className="windfall-core-filter-control__range" min={0} max={1} step={0.01} value={jaccardThreshold} onCommit={setJaccardThreshold} />
                    </label>
                  </div>

                  <div
                    id={GENERATION_SETUP_SUMMARY_TARGET_IDS.readinessFilters}
                    tabIndex={-1}
                    style={{ borderTop: "1px dashed #ddd", marginTop: 12, paddingTop: 10 }}
                  >
                    <h4 style={{ margin: "0 0 4px", color: "#0f172a", fontSize: 13 }}>Readiness component hard filters</h4>
                    <p className="windfall-influence-card__subtitle" style={{ margin: "0 0 10px" }}>
                      Optional lower-bound filters for the same IDM, Conv, and OGA components used by Rdy. Defaults are OFF and 0%; turning a rule off resets its threshold to 0%.
                    </p>
                    <div className="windfall-core-filter-grid">
                      {READINESS_HARD_FILTER_KEYS.map((key) => {
                        const rule = readinessHardFilters[key];
                        const copy = READINESS_HARD_FILTER_COPY[key];
                        return (
                          <label key={key} className="windfall-core-filter-control">
                            <span className="windfall-core-filter-control__label" title={copy.help}>
                              <input
                                type="checkbox"
                                checked={rule.enabled}
                                onChange={(event) => setReadinessHardFilters((previous) => ({
                                  ...previous,
                                  [key]: {
                                    ...previous[key],
                                    enabled: event.target.checked,
                                    thresholdPercent: event.target.checked ? previous[key].thresholdPercent : 0,
                                  },
                                }))}
                              />
                              {copy.label} ({rule.thresholdPercent}%)
                            </span>
                            <HigSlider
                              className="windfall-core-filter-control__range"
                              min={0}
                              max={100}
                              step={5}
                              value={rule.thresholdPercent}
                              disabled={!rule.enabled}
                              onCommit={(value) => setReadinessHardFilters((previous) => ({
                                ...previous,
                                [key]: {
                                  ...previous[key],
                                  thresholdPercent: clampPercent(value, 0),
                                },
                              }))}
                            />
                            <span style={{ color: "#64748b", fontSize: 11, fontWeight: 600, lineHeight: 1.35 }}>
                              {copy.help}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>{/* end core filters */}
                </div>
              </InlineCollapsibleCard>

              <InlineCollapsibleCard
                title="Active Setup Summary"
                subtitle="A plain-language audit trail of active forced numbers, exclusions, and generation inputs."
                collapsedSummary={`Forced ${generationForcedNumbers.length} · exclusions ${allExclusions.length} · SDE1 ${knobs.enableSDE1 ? "on" : "off"} · HC3 ${knobs.enableHC3 ? "on" : "off"}`}
                defaultExpanded={false}
                expanded={activeSetupSummaryExpanded}
                onExpandedChange={setActiveSetupSummaryExpanded}
              >
            <div className="windfall-influence-provenance" aria-label="Generation provenance summary">
              <EffectiveSettings ledger={effectiveSettingsLedger} status={settingsPersistence.status} error={settingsPersistence.error} />
              <div className="windfall-influence-provenance__header">Provenance</div>
              <div className="windfall-influence-provenance__grid">
                {activeSetupProvenanceGroups.map((group) => (
                  <section key={group.title} className="windfall-influence-provenance__group" aria-label={group.title}>
                    <button
                      type="button"
                      className="windfall-influence-provenance__title windfall-influence-provenance__title-button"
                      onClick={() => navigateToActiveSetupProvenanceTarget(group.target)}
                      aria-label={`${group.targetLabel} for ${group.title}`}
                      title={group.targetLabel}
                    >
                      <span>{group.title}</span>
                      <span className="windfall-influence-provenance__title-arrow" aria-hidden="true">›</span>
                    </button>
                    <dl className="windfall-influence-provenance__items">
                      {group.items.map((item) => (
                        <div key={item.label} className="windfall-influence-provenance__item">
                          <dt className="windfall-influence-provenance__label">{item.label}</dt>
                          <dd className="windfall-influence-provenance__value">{item.value}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                ))}
              </div>
            </div>
            {/* Forced and Excluded reporting */}
            <div
              id={GENERATION_SETUP_SUMMARY_TARGET_IDS.forcedExcluded}
              className="windfall-influence-report"
              tabIndex={-1}
            >
              {renderNumberConstraintSummary(true)}
            </div>
              </InlineCollapsibleCard>
            </div>
          </CollapsibleSection>

      <CollapsibleSection
        panelId="paste-weighted-candidate-generator"
        title={<b>Paste-Weighted Candidate Generator</b>}
        summaryHint="Paste rows, weight numbers, generate six-number candidates"
        defaultOpen={false}
      >
        <div style={{ marginTop: 8 }}>
          <PasteWeightedCandidatesPanel
            generationForcedNumbers={generationForcedNumbers}
            onSimulateCandidate={handleSimulatePasteWeightedCandidate}
            onGeneratedCandidatesChange={setPasteWeightedPortfolioCandidates}
            keptGeneratedRows={keptGeneratedCandidateRows}
            forcedNumbers={pasteWeightedForcedNumbers}
            excludedNumbers={allExclusions}
            onToggleForcedNumber={togglePasteWeightedForcedNumber}
            activeSimulatedKey={simulatedKeyForOrigin("paste-weighted")}
            fullHistory={realHistory}
            activeHistory={realFilteredHistory}
            activeWindowLabel={historyWindowName}
            stageIdealDrawState={stageIdealDrawState}
            monthlyBucketSets={monthlyBucketSetsAlways ?? monthlyConstraintPayload?.buckets ?? null}
            monthlyAcceptanceNeeds={monthlyConstraintPayload?.constraints ?? null}
            monthlyTransitionInfluenceProfile={monthlyBucketTransitionGovernorProfile}
            monthlyTransitionBypassed={rwr45Enabled}
            onEditMonthlyTransitionInfluence={navigateToMonthlyTransitionEvidence}
            terminalDigitBoost={terminalDigitBoost}
            onTrace={appendGenerationTrace}
          />
        </div>
      </CollapsibleSection>

      <CollapsibleSection
        panelId="portfolio-compression"
        title={<b>Portfolio Compression / 12-Game Distiller</b>}
        summaryHint="Paste portfolio rows, count unique numbers, distil a top-six core"
        defaultOpen={false}
      >
        <div style={{ marginTop: 8 }}>
          <PortfolioCompressionPanel
            userSelectedNumbers={userSelectedNumbers}
            keptGeneratedRows={keptGeneratedCandidateRows}
            monthEndCarryOverBiasEnabled={monthEndCarryOverBiasEnabled}
            monthEndCarryOverWeights={monthEndCarryOverWeightsForGeneration}
            terminalDigitBoost={terminalDigitBoost}
            hotColdRows={portfolioHotColdRows}
            onTrace={appendGenerationTrace}
            hotColdScopeLabel={hotColdScopeLabel}
            onEditHotColdSettings={navigateToHotColdSettings}
            windowShapeRows={portfolioWindowShapeRows}
            adjacentComboHistory={realFilteredHistory}
            monthlyBuckets={dgaEffectiveMonthlyBuckets}
            backtestHistory={realHistory}
            onSimulateCore={handleSimulatePortfolioCore}
            activeSimulatedKey={simulatedKeyForOrigin("portfolio-core")}
            activeConcentrationSimulatedKey={simulatedKeyForOrigin("portfolio-concentration")}
            onSimulateSourceRow={handleSimulatePortfolioSourceRow}
            activeSourceRowSimulatedKey={simulatedKeyForOrigin("portfolio-source-row")}
            candidateSources={[
              {
                id: "generated-candidates",
                label: "Generated Candidates",
                candidates: candidates.map((candidate) => ([
                  ...candidate.main,
                  ...candidate.supp,
                ])),
              },
              {
                id: "paste-weighted-candidates",
                label: "Paste-Weighted Candidates",
                candidates: pasteWeightedPortfolioCandidates.map((candidate) => ([
                  ...candidate.main,
                  ...candidate.supp,
                ])),
              },
            ]}
          />
        </div>
      </CollapsibleSection>

      <CollapsibleSection panelId="generated-candidates" title={<b>Generated Candidates</b>} defaultOpen={false}>
        <div style={{ padding: 32, fontFamily: "sans-serif" }}>
          {latestOutputCapture ? <div role="status" style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 12, fontSize: 12, color: "#31506b" }}>
            <strong>Latest output receipt: {latestOutputCapture.rows.length} rows · stored locally</strong>
            <InfoHelp label="Latest output receipt help">The latest main-generator output and its original settings are retained automatically. The next successful output replaces this temporary receipt. Paste Games can link an exact six-number match to it. Start a Capture Session to retain several runs. Saved journal receipts are independent of this temporary copy.</InfoHelp>
            <HigButton size="compact" variant="quiet" onClick={() => {
              if (!saveLatestOutputCapture(null)) { showToast("The local receipt could not be cleared. It remains available."); return; }
              setLatestOutputCapture(null);
              showToast("Temporary latest output receipt cleared. Saved journal and Capture Session records are unchanged.");
            }}>Clear latest receipt</HigButton>
          </div> : null}
          <GeneratedCandidatesPanel
            terminalDigitBoost={terminalDigitBoost}
            onTrace={appendGenerationTrace}
            undrawnNumbersReminder={<UndrawnNumbersReminder
              history={realHistory}
              targetDrawDate={planningDrawContext.targetDrawDate}
              drawOrdinal={planningDrawContext.targetDrawOrdinal}
              selectedNumbers={userSelectedNumbers}
              excludedNumbers={selectionUnavailableNumbers}
              onAddNumbers={addSharedUserSelectedNumbers}
            />}
            monthlyOriginPlanningControls={monthlyOriginEnabled ? <MonthlyOriginTargetControls planning={monthlyOriginPlanning} onChange={setMonthlyOriginTargetMode} busy={isGenerating || isBatching || isBatchSessionRunning} /> : undefined}
            generationPreflight={generationPreflight}
            forcedRemovalNotice={forcedRemovalNotice}
            onDismissForcedRemovalNotice={() => setForcedRemovalNotice([])}
            onReviewGenerationConflict={navigateToGenerationSetupSummaryTarget}
            rwR45Composition={rwR45Composition}
            onGenerate={handleGenerate}
            onResetGenerationSetup={resetGenerationSetup}
            onStopGenerate={handleStopGenerate}
            candidates={candidates}
            quotaWarning={quotaWarning}
            isGenerating={isGenerating || isBucketMixBatchRunning}
            numCandidates={numCandidates}
            setNumCandidates={setNumCandidates}
            rwr45Enabled={rwr45Enabled}
            setRwr45Enabled={setRwr45Enabled}
            useSelectedTerminalShape={useSelectedTerminalShape}
            useSelectedTerminalRuns={useSelectedTerminalRuns}
            onUseSelectedTerminalShapeChange={setUseSelectedTerminalShape}
            onUseSelectedTerminalRunsChange={setUseSelectedTerminalRuns}
            selectedTerminalStatus={selectedTerminalStatus}
            monthlyTransitionWatchProfile={monthlyBucketTransitionWatchProfile}
            monthlyTransitionInfluenceProfile={monthlyBucketTransitionGovernorProfile}
            monthlyTransitionTargetDrawOrdinal={planningDrawContext.targetDrawOrdinal}
            onReviewMonthlyTransitionEvidence={navigateToMonthlyTransitionEvidence}
            neighbourAtlasEvidence={previousNeighbourAtlasEvidence}
            generationSessionActive={generationSessionActive}
            generationSessionCount={generationSessionRows.length}
            onStartGenerationSession={handleStartGenerationSession}
            onEndGenerationSession={handleEndGenerationSession}
            onClearGenerationSession={handleClearGenerationSession}
            onExportGenerationSession={handleExportGenerationSession}
            predictionCaptureSession={predictionCaptureSession}
            predictionCaptureStorageState={predictionCaptureStorageState}
            predictionCaptureStorageMessage={predictionCaptureStorageMessage}
            lineNumberSources={lineNumberSources}
            onStartPredictionCapture={handleStartPredictionCapture}
            onEndPredictionCapture={handleEndPredictionCapture}
            onClearPredictionCapture={handleClearPredictionCapture}
            onReplacePredictionCapture={handleReplacePredictionCapture}
            onSavePredictionCapture={handleSavePredictionCapture}
            onPredictionCaptureOutputAction={recordPredictionCaptureOutput}
            userSelectedNumbers={userSelectedNumbers}
            setUserSelectedNumbers={setUserSelectedNumbers}
            excludedNumbers={selectionUnavailableNumbers}
            onSelectCandidate={setSelectedCandidateIdx}
            onSimulateCandidate={handleSimulateCandidate}
            onKeepCandidate={handleKeepGeneratedCandidate}
            selectedCandidateIdx={selectedCandidateIdx}
            mostRecentDraw={realFilteredHistory[realFilteredHistory.length - 1] || null}
            manualSimSelected={manualSimSelected}
            setManualSimSelected={setManualSimSelected}
            manualNextDrawDate={manualPrizeCheckNextDraw.targetDate ?? undefined}
            manualSaveDisabledReason={manualPrizeCheckSaveDisabledReason ?? undefined}
            isSavingManualAsNextDraw={isSavingManualPrizeCheckAsDraw}
            onSaveManualAsNextDraw={handleSaveManualPrizeCheckAsNextDraw}
            activeOGABand={activeOGABand}
            forcedNumbers={generationForcedNumbers}
            forcedInclusionSources={forcedInclusionSources}
            numberConstraintSummary={renderNumberConstraintSummary()}
            onReviewForcedInclusions={() => navigateToGenerationSetupSummaryTarget("forcedExcluded")}
            activeSimCandidateIdx={simCandidateIdx ?? -1}
            simSourceKind={simSource}
            batchSize={batchSize}
            setBatchSize={setBatchSize}
            onRunBatch={handleRunBatchFrequencies}
            batchFreq={batchFreq}
            isBatching={isBatching}
            batchSummary={batchSummary}
            batchSessionRuns={batchSessionRuns}
            setBatchSessionRuns={setBatchSessionRuns}
            onRunBatchSession={handleRunBatchSession}
            isBatchSessionRunning={isBatchSessionRunning}
            batchSessionProgress={batchSessionProgress}
            batchSessionTopSeries={batchSessionTopSeries}
            batchSessionAggregate={batchSessionAggregate}
            onSimulateNumbers={handleSimulatePickSixManual}
            monthlyAvgBuckets={monthlyAvgBuckets}
            monthlyBuckets={monthlyBucketSetsAlways ?? monthlyConstraintPayload?.buckets}
            monthlyIdealDrawState={monthlyIdealDrawState}
            idmTargetComposition={activeReadinessIdmTarget?.composition ?? null}
            idmTargetSourceLabel={activeReadinessIdmTarget?.sourceLabel}
            idmTargetDetail={activeReadinessIdmTarget?.detail}
            stageIdealDrawState={stageIdealDrawState}
            historyForOGA={realFilteredHistory}
            fullHistory={realHistory}
            ogaRefScores={pastOGAScoresRef}
            ogaSpokeCount={ogaSpokeCount}
            attemptMultiplier={attemptMultiplier}
            onAttemptMultiplierChange={setAttemptMultiplier}
            overgenFactor={overgenFactor}
            onOvergenFactorChange={setOvergenFactor}
            rdyWeights={effectiveRdyWeights}
            enableOGA={knobs.enableOGA}
            ratioOptions={ratioOptions}
            exportSettings={({
              rwr45Enabled,
              selectedTerminalRule: selectedTerminalTemplate.rule,
              terminalShapeQuotaOptions,
              monthlyOriginProfile: monthlyOriginRecord,
              excludedNumbers: effectiveExcludedNumbers,
              hc3Exclusions,
              sde1Exclusions,
              enableHC3: knobs.enableHC3,
              enableSDE1: knobs.enableSDE1,
              selectedOddEvenRatios: selectedRatios,
              trendRatioFilter: {
                lookback: trendLookback,
                threshold: trendThreshold,
                allowedRatios: [...allowedTrendRatios],
                coveragePercent: trendRatioCoveragePercent,
              },
              lambdaEnabled,
              lambda,
              selectedBoostEnabled,
              selectedBoostFactor,
              monthlyBoostPenalize: monthlyConstraintPayload?.boostPenalize ?? false,
              monthlyConstructiveEnabled,
              monthlyConstructiveConstraints: monthlyConstraintPayload?.constraints,
              minRecentMatches,
              maxLastDrawMatchesEnabled,
              maxLastDrawMatchesValue,
              recentMatchBias,
              previousNeighbourConstraintNumbers: [...previousNeighbourConstraintNumbers],
              previousNeighbourCountRequirementEnabled,
              latestNeighbourSupportEnabled,
              latestNeighbourSupportMode,
              latestNeighbourExactCounts,
              entropyEnabled,
              entropyThreshold,
              hammingEnabled,
              hammingThreshold,
              jaccardEnabled,
              jaccardThreshold,
            } as ExportSettings)}
          />


          <div style={{ width: "100%", marginBottom: 68 }}>
            <OGAHistogram
              ogaScores={pastOGAScoresRef}
              candidateOGA={(currentCandidate as any)?.ogaScore}
              candidatePercentile={(currentCandidate as any)?.ogaPercentile}
            />
          </div>

          <div style={{ marginTop: 12 }}>
            <CollapsibleSection panelId="pick-six" title={<b>Pick Six</b>} defaultOpen={false} summaryHint="28 combos of 6 from 8" deferContentWhileCollapsed>
              <PickSixPanel
                source={pickSixSource}
                onSourceChange={setPickSixSource}
                manualValues={pickSixManual}
                onManualValuesChange={setPickSixManual}
                manualSimNumbers={manualSimSelected.slice(0, 8)}
                dgaSimNumbers={dgaSimNumbers}
                onSimulateManual={handleSimulatePickSixManual}
              />
            </CollapsibleSection>
          </div>
          
        </div>
        
      </CollapsibleSection>

      <WorkflowAnchor
        id="workflow-dga"
        title="Diamond Grid Analysis"
        summary="Inspect spatial, simulated, and monthly-bucket views without changing the source draw history."
        favoritePanelId="diamond-grid-analysis"
        collapsible={true}
        expanded={dgaSectionOpen}
        controlsId={dgaWorkflowBodyId}
        onExpandedChange={setDgaSectionOpen}
      />

      <CollapsibleSection
        title="Diamond Grid Analysis"
        defaultOpen={false}
        chrome="bodyOnly"
        favoriteable={false}
        open={dgaSectionOpen}
        bodyId={dgaWorkflowBodyId}
      >
        <div style={{ width: "100%", marginTop: 18, marginBottom: 10 }}>
          <InlineCollapsibleCard
            title="DGA heatmap"
            subtitle={`${realFilteredHistory.length} real draw${realFilteredHistory.length === 1 ? "" : "s"} in the active window · heatmap view and simulation strip`}
            collapsedSummary="Shows the DGA heatmap with a view selector for temperature or monthly bucket-state mode, plus legend controls and the aligned simulation strip."
            defaultExpanded={false}
            expanded={dgaHeatmapExpanded}
            onExpandedChange={setDgaHeatmapExpanded}
            keepMounted={true}
            collapsedLabel={`Show heatmap (${realFilteredHistory.length} real draw${realFilteredHistory.length === 1 ? "" : "s"}) ▼`}
          >
            <div style={{ padding: "10px 12px 12px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 6, flexWrap: "wrap" }}>
                <h4 style={{ margin: 0 }}>{dgaHeatmapTitle}</h4>
                <label style={{ fontSize: 13 }}>
                  View:
                  <select
                    value={dgaHeatmapView}
                    onChange={(e) => setDgaHeatmapView(e.target.value as DgaHeatmapViewMode)}
                    style={{ marginLeft: 6 }}
                    title="Switch between temperature and monthly bucket-state views"
                  >
                    <option value="temperature">Temperature</option>
                    <option value="monthlyBucketState">Monthly bucket state</option>
                  </select>
                </label>
                {!isMonthlyBucketHeatmapView ? (
                  <label style={{ fontSize: 13 }}>
                    Metric:
                    <select
                      value={tempMetric}
                      onChange={(e) => setTempMetric(normalizeTemperatureMetricMode(e.target.value))}
                      style={{ marginLeft: 6 }}
                      title="EMA • Recency • Hybrid"
                    >
                      <option value="hybrid">Hybrid (EMA + Recency)</option>
                      <option value="ema">EMA only</option>
                      <option value="recency">Recency only</option>
                    </select>
                  </label>
                ) : (
                  <>
                    <label style={{ fontSize: 13 }}>
                      Temp badge:
                      <select
                        value={monthlyBucketTemperatureOverlayMode}
                        onChange={(e) => setMonthlyBucketTemperatureOverlayMode(normalizeTemperatureOverlayMode(e.target.value))}
                        style={{ marginLeft: 6 }}
                        title="Add observe-only temperature letters inside Monthly Bucket State cells"
                      >
                        <option value="off">Off</option>
                        <option value="compact">Compact H/W/N/C</option>
                        <option value="detailed">Detailed letters</option>
                      </select>
                    </label>
                    <label style={{ fontSize: 13, opacity: monthlyBucketTemperatureOverlayMode === "off" ? 0.62 : 1 }}>
                      Badge metric:
                      <select
                        value={monthlyBucketTemperatureMetric}
                        onChange={(e) => setMonthlyBucketTemperatureMetric(normalizeTemperatureMetricMode(e.target.value, "recency"))}
                        style={{ marginLeft: 6 }}
                        title="Choose the temperature metric used by the observe-only badges"
                        disabled={monthlyBucketTemperatureOverlayMode === "off"}
                      >
                        <option value="recency">Recency only</option>
                        <option value="ema">EMA only</option>
                        <option value="hybrid">Hybrid (EMA + Recency)</option>
                      </select>
                    </label>
                  </>
                )}
                <label style={{ fontSize: 13 }}>
                  {isMonthlyBucketHeatmapView ? "Bucket letters:" : "Letters:"}
                  <input type="checkbox" checked={showHeatmapLetters} onChange={e => setShowHeatmapLetters(e.target.checked)} style={{ marginLeft: 6 }} title="Overlay letter codes" />
                </label>
                <label style={{ fontSize: 13 }}>
                  Hover labels:
                  <input
                    type="checkbox"
                    checked={showHeatmapHoverLabels}
                    onChange={(e) => setShowHeatmapHoverLabels(e.target.checked)}
                    style={{ marginLeft: 6 }}
                    title="Show or hide the text labels in the heatmap hover card. The heatmap spark-line setting is separate."
                  />
                </label>
                {isMonthlyBucketHeatmapView ? (
                  <label style={{ fontSize: 13 }}>
                    Heatmap hover spark-line:
                    <input
                      type="checkbox"
                      checked={showMbsHoverSparkline}
                      onChange={(e) => setShowMbsHoverSparkline(e.target.checked)}
                      style={{ marginLeft: 6 }}
                      title="Show or hide the small spark-line inside the Monthly Bucket State Heatmap hover card. This does not affect the lower Monthly Bucket State grid."
                    />
                  </label>
                ) : null}
                <span style={{ fontSize: 12, color: "#64748b" }}>{dgaHeatmapSubtitle}</span>
              </div>

              <div style={{ width: "100%", marginTop: 8, marginBottom: 6 }}>
                <HeatmapLegendBar
                  labels={dgaHeatmapBucketLabels}
                  counts={dgaHeatmapLegendCounts}
                  total={dgaHeatmapLegendTotal}
                  colors={dgaHeatmapBucketColors}
                  hiddenIndexes={activeDgaHeatmapHiddenBucketIndexes}
                  onToggleIndex={isMonthlyBucketHeatmapView ? undefined : handleDgaTemperatureLegendToggle}
                  onShowAll={() => setHiddenDgaTemperatureBuckets([])}
                  filterHint="Temperature filter: click bands to hide/show cells."
                />
              </div>

              <div style={{ width: "100%", overflowX: "auto" }}>
                <div style={{ display: "inline-flex", alignItems: "flex-start", gap: 12, position: "relative" }}>
                  <div style={{ display: "inline-block" }}>
                    <TemperatureHeatmap
                      history={realHistory}
                      displayHistory={isMonthlyBucketHeatmapView ? dgaMonthlyBucketHeatmapHistory : undefined}
                      alpha={0.25}
                      cellSize={DGA_CELL_SIZE}
                      gutter={DGA_HEATMAP_GUTTER}
                      showLegend={false}
                      metric={activeHeatmapTemperatureMetric}
                      buckets={dgaHeatmapBucketLabels.length}
                      bucketStops={isMonthlyBucketHeatmapView ? undefined : bucketStops}
                      bucketLabels={dgaHeatmapBucketLabels}
                      bucketColors={dgaHeatmapBucketColors}
                      bucketIndexSeries={dgaHeatmapBucketIndexSeries}
                      hybridWeight={0.6}
                      emaNormalize="per-number"
                      enforcePeaks={true}
                      onHoverNumber={setFocusNumber}
                      showLegendCounts={false}
                      hazardHistory={realFilteredHistory}
                      activeWindowStart={dgaHeatmapActiveWindow?.start}
                      activeWindowEnd={dgaHeatmapActiveWindow?.end}
                      highlightedColumns={dgaHeatmapHighlightedColumns}
                      hiddenBucketIndexes={activeDgaHeatmapHiddenBucketIndexes}
                      showBucketLetters={showHeatmapLetters}
                      bucketLetters={dgaHeatmapBucketLetters}
                      temperatureOverlayMode={isMonthlyBucketHeatmapView ? monthlyBucketTemperatureOverlayMode : "off"}
                      temperatureOverlayMetricLabel={isMonthlyBucketHeatmapView ? formatTemperatureMetricLabel(monthlyBucketTemperatureMetric) : undefined}
                      showHoverLabel={showHeatmapHoverLabels}
                      showDrawSlotAxis={isMonthlyBucketHeatmapView}
                      showNextDrawColumn={!isMonthlyBucketHeatmapView}
                      nextDrawNumbers={!isMonthlyBucketHeatmapView ? dgaStripSelectedNumbers : []}
                      showHoverSparkline={!isMonthlyBucketHeatmapView || showMbsHoverSparkline}
                    />
                  </div>
                  {/* Vertical simulation selections aligned to heatmap rows */}
                  <div style={{ position: "sticky", right: 0, top: 0 }}>
                    <DGASimulateStrip
                      forcedNumbers={generationForcedNumbers}
                      pullForcedInclusions={dgaStripPullControl}
                      onReviewForcedInclusions={() => navigateToGenerationSetupSummaryTarget("forcedExcluded")}
                      selectedNumbers={dgaStripSelectedNumbers}
                      cellSize={DGA_CELL_SIZE}
                      monthlyBuckets={dgaEffectiveMonthlyBuckets}
                      scoringNumberDiagnostics={dgaScoringNumberDiagnostics}
                      suppSuggestion={dgaSuppSuggestion}
                      excludedNumbers={selectionUnavailableNumbers}
                      hoveredNumber={dgaHoveredNumber}
                      onHoverNumber={(value) => setDgaHoveredNumber(value)}
                      onChange={handleDgaStripChange}
                      includeHeaderSpacer={false}
                      topOffsetPx={DGA_HEATMAP_GUTTER}
                      testIdPrefix="dga-heatmap-sim-strip"
                    />
                  </div>
                </div>
              </div>
            </div>
          </InlineCollapsibleCard>

          <div ref={dgaGridRef} style={{ marginTop: 12 }}>
            <InlineCollapsibleCard
              title="DGA grid"
              subtitle={dgaGrid.length > 0
                ? `${dgaGrid.length} rows · ${dgaDrawLabels.length} historical draw${dgaDrawLabels.length === 1 ? "" : "s"} · simulate strip and DGA tools`
                : "No grid data loaded yet"}
              collapsedSummary="Shows the main DGA draw grid, simulate strip, and the grid’s highlight / diamond tools. Existing DGA grid settings stay in place while this panel is hidden."
              defaultExpanded={false}
              expanded={dgaGridExpanded}
              onExpandedChange={setDgaGridExpanded}
              keepMounted={true}
              collapsedLabel={`Show grid (${dgaDrawLabels.length} draw${dgaDrawLabels.length === 1 ? "" : "s"}) ▼`}
            >
              <div style={{ padding: "10px 12px 12px" }}>
                {highlightMsg && (
                  <div style={{ color: "#c00", marginTop: 2, marginBottom: 12 }}>{highlightMsg}</div>
                )}

                <div
                  data-testid="dga-neighbour-atlas-overlay-control"
                  style={{
                    marginBottom: 10,
                    padding: "8px 10px",
                    border: "1px solid #bfdbfe",
                    borderRadius: 8,
                    background: "#f7fbff",
                    display: "grid",
                    gap: 5,
                    color: "#334155",
                    fontSize: 12,
                  }}
                >
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 850, flexWrap: "wrap" }}>
                    <input
                      type="checkbox"
                      checked={showDgaNeighbourAtlasOverlay}
                      disabled={!previousNeighbourAtlasEvidence?.currentCloud}
                      onChange={(event) => setShowDgaNeighbourAtlasOverlay(event.currentTarget.checked)}
                    />
                    Neighbour Atlas next-column overlay
                  </label>
                  <div style={{ color: "#64748b", fontSize: 11, lineHeight: 1.45 }}>
                    {previousNeighbourAtlasEvidence?.currentCloud
                      ? `${showDgaNeighbourAtlasOverlay ? "On" : "Off"} · A marks ${previousNeighbourAtlasEvidence.currentCloud.targetCount} current Atlas target${previousNeighbourAtlasEvidence.currentCloud.targetCount === 1 ? "" : "s"} from ${previousNeighbourAtlasEvidence.historySourceLabel}, lookback ${previousNeighbourAtlasEvidence.lookbackDraws}. Visual only; it does not select, simulate, score, or force a number.`
                      : "Unavailable until the shared Neighbour Atlas has published a current target cloud. Visual only; it never changes the DGA or generation."}
                  </div>
                </div>

                <div
                  style={{ display: "grid", gap: 4, padding: 8, borderRadius: 6, border: "1px solid #dbe3ef",
                    background: "#f6fdf8", fontSize: 12 }}
                >
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 850, flexWrap: "wrap" }}>
                    <input
                      type="checkbox"
                      checked={showDgaConstraintTargets}
                      disabled={previousNeighbourConstraintNumbers.length === 0}
                      onChange={(event) => setShowDgaConstraintTargets(event.currentTarget.checked)}
                    />
                    Latest Draw ±1/±2 builder targets
                  </label>
                  <div style={{ color: "#64748b", fontSize: 11, lineHeight: 1.45 }}>
                    {previousNeighbourConstraintNumbers.length
                      ? `${showDgaConstraintTargets ? "On" : "Off"} · green marks the ${previousNeighbourConstraintNumbers.length} target${previousNeighbourConstraintNumbers.length === 1 ? "" : "s"} you ticked in the builder: ${previousNeighbourConstraintNumbers.join(", ")}. Each is marked at both ends of its row: a bar on the number at the left edge, which stays put as you scroll, and a ring on the Next column cell. The body of the row is left clear. Where a target is also an Atlas cloud member the green takes precedence. Visual only; it changes nothing.`
                      : "No builder targets selected yet. Tick a ±1/±2 target in the Latest Draw builder and it appears here with a green ring."}
                  </div>
                </div>

                <div className="windfall-dga-mirror-control" aria-label="DGA strip to Latest Draw ±1/±2 mirror">
                  <button
                    type="button"
                    className={`windfall-dga-mirror-control__button${mirrorDgaStripToPreviousNeighbour ? " is-active" : ""}`}
                    aria-pressed={mirrorDgaStripToPreviousNeighbour}
                    onClick={() => setMirrorDgaStripToPreviousNeighbour((current) => !current)}
                  >
                    {mirrorDgaStripToPreviousNeighbour ? "Mirroring strip to ±1/±2 builder" : "Mirror strip to ±1/±2 builder"}
                  </button>
                  <div className="windfall-dga-mirror-control__status">
                    <b>{mirrorDgaStripToPreviousNeighbour ? "On" : "Off"}</b>
                    {" · "}
                    {mirrorDgaStripToPreviousNeighbour
                      ? dgaStripSelectedNumbers.length
                        ? `Mirroring ${dgaStripPreviousNeighbourMatches.length} valid target${dgaStripPreviousNeighbourMatches.length === 1 ? "" : "s"}: ${dgaStripPreviousNeighbourMatches.length ? dgaStripPreviousNeighbourMatches.join(", ") : "none"}. Invalid for this builder: ${dgaStripInvalidPreviousNeighbourTargets.length ? dgaStripInvalidPreviousNeighbourTargets.join(", ") : "none"}.`
                        : "Select numbers in the DGA simulation strip to mirror matching ±1/±2 targets."
                      : "DGA strip simulates only. Turn on to copy only valid latest-draw ±1/±2 targets into the constraint builder."}
                  </div>
                </div>

                {dgaGrid.length > 0 ? (
                  <DGAVisualizer
                    guideBandSize={GROUP_SIZE_BY_MODE[groupBiasMode]}
                    grid={dgaGrid}
                    diamonds={dgaDiamonds}
                    predictions={dgaPredictions}
                    drawLabels={dgaDrawLabels}
                    numberLabels={Array.from({ length: 45 }, (_, i) => String(i + 1))}
                    activeDrawIndices={dgaActiveColumns}
                    drawDates={dgaDrawDates}
                    highlights={highlights}
                    setHighlights={setHighlights}
                    controlsPosition="above"
                    focusNumber={focusNumber}
                    focusedCol={focusedDgaCol}
                    onColumnClick={(col) => setFocusedDgaCol((prev) => (prev === col ? null : col))}
                    cellSize={DGA_CELL_SIZE}
                    gridToolbar={(
                      // A permanent slot directly above the grid. It is disabled rather than
                      // absent when there is nowhere to return from, because an affordance that
                      // only sometimes exists cannot tell the user which of the two it is.
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span
                          data-testid="dga-candidate-stepper"
                          style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                        >
                          <HigButton
                            size="compact"
                            disabled={candidates.length < 2}
                            aria-label={candidates.length < 2
                              ? "Step back to the previous generated candidate; needs at least two candidates"
                              : `Simulate the previous generated candidate in the DGA grid, ${stepCandidateLabel}`}
                            title={candidates.length < 2
                              ? "Needs at least two generated candidates to step through."
                              : "Simulate the previous generated candidate without leaving the grid. Wraps around at the start."}
                            onClick={stepToPreviousCandidate}
                          >
                            Previous
                          </HigButton>
                          <HigButton
                            size="compact"
                            disabled={candidates.length < 2}
                            aria-label={candidates.length < 2
                              ? "Step to the next generated candidate; needs at least two candidates"
                              : `Simulate the next generated candidate in the DGA grid, ${stepCandidateLabel}`}
                            title={candidates.length === 0
                              ? "Generate candidates first."
                              : candidates.length === 1
                                ? "Only one candidate was generated, so there is nothing to step through."
                                : "Simulate the next generated candidate without leaving the grid. Wraps around at the end."}
                            onClick={stepToNextCandidate}
                          >
                            Next
                          </HigButton>
                          <span style={{ fontSize: 11, color: "#546e7a", whiteSpace: "nowrap" }}>
                            {candidates.length === 0
                              ? "no candidates generated"
                              : simSourceIsGeneratedCandidate
                                ? stepCandidateLabel
                                : `${candidates.length} candidate${candidates.length === 1 ? "" : "s"} ready`}
                          </span>
                        </span>
                        <HigButton
                          size="compact"
                          variant="secondary"
                          disabled={simScrollOriginY === null}
                          onClick={scrollBackToOrigin}
                          title={simScrollOriginY === null
                            ? "Nothing to return from yet. A Simulate in DGA action records where you were and arms this. Scrolling here yourself does not, and a page reload clears it."
                            : "Return to where you pressed Simulate"}
                        >
                          ↑ Back
                        </HigButton>
                        {simScrollOriginY === null && <span style={{ fontSize: 11, color: "#64748b", lineHeight: 1.3 }}>
                          Armed when you Simulate in DGA
                        </span>}
                      </div>
                    )}
                    gridSidecar={(
                      <DGASimulateStrip
                        forcedNumbers={generationForcedNumbers}
                        pullForcedInclusions={dgaStripPullControl}
                        onReviewForcedInclusions={() => navigateToGenerationSetupSummaryTarget("forcedExcluded")}
                        selectedNumbers={dgaStripSelectedNumbers}
                        cellSize={DGA_CELL_SIZE}
                        monthlyBuckets={dgaEffectiveMonthlyBuckets}
                        scoringNumberDiagnostics={dgaScoringNumberDiagnostics}
                        suppSuggestion={dgaSuppSuggestion}
                        excludedNumbers={selectionUnavailableNumbers}
                        hoveredNumber={dgaHoveredNumber}
                        onHoverNumber={(value) => setDgaHoveredNumber(value)}
                        onChange={handleDgaStripChange}
                        includeHeaderSpacer={false}
                        topOffsetPx={0}
                        testIdPrefix="dga-grid-sim-strip"
                      />
                    )}
                    atlasOverlayNumbers={dgaNeighbourAtlasOverlayNumbers}
                    atlasOverlayLabels={dgaNeighbourAtlasOverlayLabels}
                    showAtlasOverlay={showDgaNeighbourAtlasOverlay}
                    constraintTargetNumbers={previousNeighbourConstraintNumbers}
                    showConstraintTargets={showDgaConstraintTargets}
                  />
                ) : (
                  <i>No grid data available.</i>
                )}
              </div>
            </InlineCollapsibleCard>
          </div>

          <div style={{ marginTop: 12 }}>
            <DgaAutoSuppLearningAuditPanel
              history={realHistory}
              activeHistory={realFilteredHistory}
              selectedNumbers={dgaStripSelectedNumbers}
              onReviewFullFieldAudit={handleViewSupplementaryRoleAudit}
            />
          </div>

          <div style={{ marginTop: 12 }}>
            <InlineCollapsibleCard
              title="DGA constellation diagnostic"
              subtitle="Observe-only local diagonal and orbit-cell density check"
              collapsedSummary="Measures whether a chosen DGA centre cell has unusually dense exact diagonals or nearby local cells against historical number baselines."
              defaultExpanded={false}
              keepMounted={true}
              collapsedLabel="Show constellation diagnostic ▼"
            >
              <div style={{ padding: "10px 12px 12px" }}>
                <DGAConstellationDiagnosticPanel history={realHistory} />
              </div>
            </InlineCollapsibleCard>
          </div>

          <div style={{ marginTop: 12 }}>
            <InlineCollapsibleCard
              title="Number set co-occurrence"
              subtitle="How often a chosen set of numbers has been drawn together, beside what chance expects"
              collapsedSummary="Counts the real draws containing every number of a chosen set of 2 to 6, and shows the exact expected count beside it, because a bare count reads as a pattern when it is not one."
              defaultExpanded={false}
              keepMounted={true}
              collapsedLabel="Show number set co-occurrence ▼"
            >
              <div style={{ padding: "10px 12px 12px" }}>
                <NumberSetCoOccurrencePanel history={realHistory} />
              </div>
            </InlineCollapsibleCard>
          </div>

          <div style={{ marginTop: 12, marginBottom: 12 }}>
            <DgaBlankSpacePanel history={realHistory} activeHistory={realFilteredHistory} asOfDate={planningDrawContext.todayIso} />
          </div>

          <DGAMonthlyBucketStateGrid
            timeline={dgaMonthlyBucketTimeline}
            currentMonthLabel={dgaEffectiveMonthLabel}
            cellSize={DGA_CELL_SIZE}
            hoveredNumber={dgaHoveredNumber}
            onHoverNumber={(value) => setDgaHoveredNumber(value)}
            selectedNumbers={dgaStripSelectedNumbers}
            cellOpacity={dgaMonthlyBucketStateOpacity}
            onCellOpacityChange={(value) => setDgaMonthlyBucketStateOpacity(clampDgaMonthlyBucketStateOpacity(value))}
          />
        </div>
      </CollapsibleSection>

      <CollapsibleSection
        panelId="next-hot-blocks"
        title={<b>Next Hot Blocks</b>}
        summaryHint="Observed block heat/drift and block exclusions"
        defaultOpen={false}
      >
        <div style={{ width: "100%", marginTop: 8, marginBottom: 10 }}>
          <NextHotBlocksPanel
            history={realFilteredHistory}
            excludedNumbers={effectiveExcludedNumbers}
            setExcludedNumbers={setExcludedNumbers}
            numberConflictLedger={numberConflictLedger}
            onClearAutoExclusions={() => setAutoExcludeUnselected(false)}
          />
        </div>
      </CollapsibleSection>

      <CollapsibleSection
        panelId="tattslotto-ticket-grid-replay"
        title={<b>Tattslotto Ticket Grid Replay</b>}
        summaryHint="Observed 9x5 ticket-grid replay with pattern overlays"
        defaultOpen={false}
        deferContentWhileCollapsed
      >
        <div style={{ width: "100%", marginTop: 8, marginBottom: 10 }}>
          <TattslottoTicketGridReplayPanel
            history={realFilteredHistory}
            candidateSources={[
              {
                id: "generated-candidates",
                label: "Generated Candidates",
                candidates: candidates.map((candidate) => ({
                  main: candidate.main,
                  supp: candidate.supp,
                })),
              },
              {
                id: "paste-weighted-candidates",
                label: "Paste-Weighted Candidates",
                candidates: pasteWeightedPortfolioCandidates.map((candidate) => ({
                  main: candidate.main,
                  supp: candidate.supp,
                })),
              },
            ]}
          />
        </div>
      </CollapsibleSection>

      <WorkflowAnchor
        id="workflow-patterns"
        title="Patterns"
        summary="Explore empirical undrawn and carry-over behavior with explicit window and mains/supplementary context."
      />

      <TracePanel lines={trace} onClear={() => setTrace([])} />

      <CollapsibleSection panelId="undrawn-patterns" title={<b>Undrawn Patterns (Empirical)</b>} defaultOpen={false} summaryHint="Mains vs mains+supps toggle" deferContentWhileCollapsed>
        <UndrawnPatternsPanel
          history={realFilteredHistory}
          windowLabel={historyWindowName}
          loadedDrawCount={realHistory.length}
        />
      </CollapsibleSection>
    </div>
    </PanelFavoritesProvider>
  );

  // Snapshot helpers used by Presets
  function buildSnapshot(options: { includePanelFavorites?: boolean; includeDerivedPredictionEvidence?: boolean; includeReceipt?: boolean } = {}): AppPresetSnapshot {
    const includePanelFavorites = options.includePanelFavorites ?? true;
    const includeDerivedPredictionEvidence = options.includeDerivedPredictionEvidence ?? false;
    const sortedSnapshotNumbers = (numbers: number[]) => numbers.slice().sort((left, right) => left - right);
    const zpaSelected = getSavedSelectedZones() ?? Array(9).fill(true);
    const zpaNorm = getSavedNormalizeMode() ?? "all";
    const zpaGroups = getSavedGroups() ?? custom;
    const snapshot: AppPresetSnapshot = {
      rwr45Enabled,
      maxLastDrawMatchesEnabled,
      maxLastDrawMatchesValue,
      mrbEnabled,
      mrbIncludeSupp,
      mrbBucketBoosts: { ...mrbBucketBoosts },
      batchSize,
      batchSessionRuns,
      octagonalTop,
      batesParams: { ...batesParams },
      pickSixSource,
      pickSixManual: [...pickSixManual],
      generationContext: options.includeReceipt === false ? undefined : {
        monthlyConstraints: monthlyConstraintPayload,
        monthlyBuckets: monthlyBucketSetsAlways,
        appliedBucketMixTarget,
        monthlyIdealDrawState,
        stageIdealDrawState,
        stageExpectedDrawCount,
        ratioOptions,
        terminalShapeQuotaOptions,
        terminalRunRuleOptions,
        savedZoneWeights,
        scoringGenerationProfile: activeScoringGenerationProfile,
        drawBucketPatternInfluenceRows,
        monthlyRepeatBiasWeights: monthlyRepeatBiasResult?.weights ?? null,
        monthEndCarryOverWeights: monthEndCarryOverWeightsForGeneration,
        generationSessionActive,
        priorSessionMainKeys: generationSessionActive ? generationSessionRows.map(row => row.main.slice().sort((a, b) => a - b).join("-")) : [],
        storedSessionRowCount: generationSessionRows.length,
        previousNeighbourAtlasScope, previousNeighbourAtlasLookback, previousNeighbourAtlasHistorySource,
        temperatureAlpha: 0.25, temperatureHybridWeight: 0.6,
        allForcedNumbers: generationForcedNumbers, allExcludedNumbers: allExclusions,
      },
      effectiveSettingsLedger,
      lastWorkerGenerationSeed: getGenerationSeed(),
      drawWindowMode,
      rangeFrom,
      rangeTo,
      windowEnabled,
      windowMode,
      customDrawCount,
      knobs: { ...knobs },
      entropyEnabled,
      entropyThreshold,
      hammingEnabled,
      hammingThreshold,
      jaccardEnabled,
      jaccardThreshold,
      lambdaEnabled,
      lambda,
      gpwfEnabled,
      gpwf_window_size,
      gpwf_bias_factor,
      gpwf_floor,
      gpwf_scale_multiplier,
      selectedRatios: [...selectedRatios],
      selectedTerminalControls: { useShape: useSelectedTerminalShape, useRuns: useSelectedTerminalRuns },
      monthlyOriginControls: { enabled: monthlyOriginEnabled, scope: monthlyOriginScope, targetMode: monthlyOriginTargetMode },
      monthlyOriginProfile: monthlyOriginRecord,
      selectedTerminalRule: selectedTerminalTemplate.rule,
      terminalShapeQuotaEnabled,
      terminalShapeAllocationBasis: terminalShapeQuotaOptions.allocationBasis,
      selectedTerminalShapes: [...selectedTerminalShapes],
      terminalRunShapeLinkEnabled,
      terminalShapeIndependentSettings: { enabled: independentTerminalShapeQuotaEnabled, selectedShapes: [...independentSelectedTerminalShapes], allocationBasis: independentTerminalShapeAllocationBasis, selectionMode: terminalShapeSelectionMode },
      terminalShapeLinkEvidence: terminalShapeLinkEvidence ? {
        modelVersion: terminalShapeLinkEvidence.modelVersion, sourceDraws: terminalShapeLinkEvidence.sourceDraws,
        matchingDraws: terminalShapeLinkEvidence.matchingDraws, mode: terminalRunMode, selectedRuns: [...selectedTerminalRuns],
        rows: terminalShapeOptions.filter((row) => row.count > 0).map((row) => ({ ...row })), error: terminalShapeLinkEvidence.error,
      } : undefined,
      terminalRunRuleEnabled,
      terminalRunMode,
      terminalRunUseAllObserved,
      terminalRunAllocationBasis,
      terminalRunManualSettings: { mode: manualTerminalRunMode, selectedRuns: [...manualSelectedTerminalRuns], allocationBasis: manualTerminalRunAllocationBasis },
      selectedTerminalRuns: [...selectedTerminalRuns],
      terminalRunEvidence: {
        modelVersion: TERMINAL_RUN_RULE_VERSION,
        validDraws: terminalRunHistoryEvidence.draws,
        rows: terminalRunHistoryEvidence.options.filter((row) => selectedTerminalRuns.includes(row.run)).map((row) => ({
          run: row.run, count: row.count, occurrencePercent: row.percent, exactRandomPercent: row.expectedPercent,
          candidateTarget: terminalRunRuleEnabled ? terminalRunMode === "requireAll" ? numCandidates : buildTerminalRunQuotas(numCandidates, terminalRunRuleOptions)[row.run] ?? null : null,
        })),
      },
      useTrickyRule,
      excludedNumbers: [...excludedNumbers],
      hotColdForcedNumbers: [...hotColdForcedNumbers],
      hotColdRankingSettings: { ...hotColdRankingSettings },
      hotColdExcludedNumbers: [...hotColdExcludedNumbers],
      droughtBreakSelectedNumbers: [...droughtBreakSelectedNumbers],
      pasteWeightedForcedNumbers: [...pasteWeightedForcedNumbers],
      signalConfluenceForcedNumbers: [...signalConfluenceForcedNumbers],
      trendLookback,
      trendThreshold,
      allowedTrendRatios: [...allowedTrendRatios],
      trendSelectedNumbers: [...trendSelectedNumbers],
      rankingWeights: { ...rankingWeights },
      weightedTargets: { ...weightedTargets },
      applyZoneBias,
      zoneGamma,
      zpa: {
        selectedZones: [...zpaSelected],
        normalizeMode: zpaNorm,
        groups: zpaGroups,
      },
      ttp: {},
      mainZeroSetEnabled,
      mainZeroSetCount: maxMainZeroSetCount,
      mainZeroSetMode,
      mainOneSetEnabled,
      mainOneSetCount: maxMainOneSetCount,
      mainOneSetMode,
      mainTwoSetEnabled,
      mainTwoSetCount: maxMainTwoSetCount,
      mainTwoSetMode,
      mainThreeSetEnabled,
      mainThreeSetCount: maxMainThreeSetCount,
      mainThreeSetMode,
      mainFourSetEnabled,
      mainFourSetCount: maxMainFourSetCount,
      mainFourSetMode,
      mainFiveSetEnabled,
      mainFiveSetCount: maxMainFiveSetCount,
      mainFiveSetMode,
      mainSixSetEnabled,
      mainSixSetCount: maxMainSixSetCount,
      mainSixSetMode,
      mainSevenSetEnabled,
      mainSevenSetCount: maxMainSevenSetCount,
      mainSevenSetMode,
      mainEightSetEnabled,
      mainEightSetCount: maxMainEightSetCount,
      mainEightSetMode,
      mainNineSetEnabled,
      mainNineSetCount: maxMainNineSetCount,
      mainNineSetMode,
      mainBucketBoosts: { ...mainBucketBoosts },
      mainDecadeBiases: { ...mainDecadeBiases },
      mirrorDgaStripToPreviousNeighbour,
      mainGroupBiasMode: groupBiasMode,
      mainGroupBiases: { ...mainGroupBiases },
      terminalDigitBoost,
      digitWidthConstraintEnabled,
      digitWidthSingleDigitPercent,
      digitWidthScope: digitWidthConstraintScope,
      repeatedTerminalFamiliesEnabled,
      repeatedTerminalFamiliesMode,
      repeatedTerminalFamiliesCount,
      repeatedTerminalFamiliesScope,
      attemptMultiplier,
      overgenFactor,
      scoringGenerationInfluence,
      droughtEvidenceGovernorMode,
      droughtEvidenceGovernorSettings: normalizeDroughtEvidenceGovernorSettings(droughtEvidenceGovernorSettings),
      monthlyBucketTransitionGovernorMode,
      drawBucketPatternInfluenceEnabled,
      d1TerminalMomentumSgiEnabled,
      d1TerminalMomentumInternalStrength: d1TerminalMomentumGenerationProfile.internalStrength,
      d1TerminalMomentumStageMode: d1TerminalMomentumGenerationProfile.stageMode,
      d1TerminalMomentumMonthLabel: d1TerminalMomentumGenerationProfile.monthLabel,
      d1TerminalMomentumTargetDrawNumber: d1TerminalMomentumGenerationProfile.targetDrawNumber,
      d1TerminalMomentumTraceLabel: d1TerminalMomentumGenerationProfile.traceLabel,
      d1TerminalMomentumActiveDigits: d1TerminalMomentumGenerationProfile.digits.map((digit) => digit.digit),
      monthlyConstructiveEnabled,
      acceptanceNeedsEnabled,
      acceptanceNeedsCounts: monthlyConstructiveEnabled && monthlyConstraintPayload
        ? monthlyConstraintPayload.constraints
        : acceptanceNeedsCounts,
      acceptanceNeedsHardExclude,
      bucketCoveragePlannerEnabled,
      bucketCoveragePlannerIgnoreUndrawn,
      selectedBoostEnabled,
      selectedBoostFactor,
      ogaSpokeCount,
      numCandidates,
      autoExcludeUnselected,
      forceUserSelectedNumbers,
      userSelectedNumbers: [...userSelectedNumbers],
      manualSimSelected: [...manualSimSelected],
      minRecentMatches,
      recentMatchBias,
      previousNeighbourConstraintNumbers: [...previousNeighbourConstraintNumbers],
      previousNeighbourCountRequirementEnabled,
      latestNeighbourSupportEnabled,
      latestNeighbourSupportMode,
      latestNeighbourCountSettings,
      latestNeighbourProfileQuotasEnabled,
      latestNeighbourCountScope,
      suppExcludedNumbers,
      strictDroughtQuotaMode,
      strictDroughtQuotaManualMin,
      empiricalDroughtQuotaMode,
      empiricalDroughtQuotaManualMin,
      repeatWindowSizeW,
      repeatWindowAuto,
      minFromRecentUnionM,
      sumFilter: { ...sumFilter },
      patternConstraintMode,
      patternBoostFactor,
      patternSumTolerance,
      selectedWindowPatterns: [...selectedWindowPatterns],
      insightsEnabled,
      dgaHeatmapView,
      tempMetric,
      monthlyBucketTemperatureOverlayMode,
      monthlyBucketTemperatureMetric,
      showHeatmapLetters,
      showHeatmapHoverLabels,
      showMbsHoverSparkline,
      dgaMonthlyBucketStateOpacity,
      ogaRefMode,
      enableOGAForecastBias,
      ogaBaselineMode,
      ogaPreferredBand,
      ogaPreferredDeciles: [...ogaPreferredDeciles],
      traceVerbose,
      monthEndCarryOverBiasEnabled: monthEndCarryOverManualEnabled,
      monthEndCarryOverAutoEnabled,
      latestNeighbourBoostEnabled,
      droughtQuotaBoostEnabled,
      monthEndCarryOverStrength,
      monthEndCarryOverIncludeMonthEndUndrawn,
      monthEndCarryOverIncludeBoundaryRepeats,
      selectedCarryOverBoostNumbers: [...selectedCarryOverBoostNumbers],
      selectedCarryOverBoostMode,
      rdyWeights: normalizeRdyWeights(rdyWeights),
      rdyWeightOffState: { ...rdyWeightOffState },
      readinessHardFilters: normalizeReadinessHardFilters(readinessHardFilters),
    };

    if (includePanelFavorites) {
      snapshot.favoritePanelIds = [...favoritePanelIds];
    }

    if (includeDerivedPredictionEvidence) {
      const droughtBreakShortlistTop = 8;
      const strictDroughtShortlist = computeStrictDroughtShortlist(realFilteredHistory, realHistory, {
        threshold: STRICT_DROUGHT_DEFAULT_THRESHOLD,
      }).rows.slice(0, droughtBreakShortlistTop).map((row) => row.number);
      const empiricalDroughtHazardShortlist = computeDroughtHazard(realFilteredHistory)
        .byNumber
        .slice()
        .sort((left, right) => right.p - left.p || right.k - left.k || left.number - right.number)
        .slice(0, droughtBreakShortlistTop)
        .map((row) => row.number);
      snapshot.autoExcludedFromSelection = sortedSnapshotNumbers(autoExcludedFromSelection);
      snapshot.mainConstraintAutoExcludedNumbers = sortedSnapshotNumbers(mainConstraintAutoExclusions.excludedNumbers);
      snapshot.effectiveExcludedNumbers = sortedSnapshotNumbers(effectiveExcludedNumbers);
      snapshot.generationForcedNumbers = sortedSnapshotNumbers(generationForcedNumbers);
      snapshot.generationExcludedNumbers = sortedSnapshotNumbers(generationExcludedNumbers);
      snapshot.allExcludedNumbers = sortedSnapshotNumbers(allExclusions);
      if (dgaSuppSuggestion) {
        snapshot.dgaSuggestedMainNumbers = sortedSnapshotNumbers(dgaSuppSuggestion.main);
        snapshot.dgaSuggestedSuppNumbers = sortedSnapshotNumbers(dgaSuppSuggestion.supp);
        snapshot.dgaSuggestedSuppPair = sortedSnapshotNumbers(dgaSuppSuggestion.selectedPair);
        snapshot.dgaSuggestedSuppPairActiveCount = dgaSuppSuggestion.selectedPairEvidence.activePairSuppCount;
        snapshot.dgaSuggestedSuppPairFullCount = dgaSuppSuggestion.selectedPairEvidence.fullPairSuppCount;
        snapshot.dgaSuggestedSuppPairActiveDrawCount = dgaSuppSuggestion.selectedPairEvidence.activeDrawCount;
        snapshot.dgaSuggestedSuppPairFullDrawCount = dgaSuppSuggestion.selectedPairEvidence.fullDrawCount;
        snapshot.dgaSuggestedSuppPairActiveGap = dgaSuppSuggestion.selectedPairEvidence.activeLastPairSuppGap;
        snapshot.dgaSuggestedSuppPairFullGap = dgaSuppSuggestion.selectedPairEvidence.fullLastPairSuppGap;
        snapshot.dgaSuppPairActiveCoverage = dgaSuppSuggestion.pairCoverage.activeObservedPairs;
        snapshot.dgaSuppPairFullCoverage = dgaSuppSuggestion.pairCoverage.fullObservedPairs;
        snapshot.dgaSuppPairTotalCoverage = dgaSuppSuggestion.pairCoverage.totalPairs;
      }
      snapshot.sde1Exclusions = sortedSnapshotNumbers(sde1Exclusions);
      snapshot.hc3Exclusions = sortedSnapshotNumbers(hc3Exclusions);
      snapshot.droughtBreakStrictShortlistNumbers = sortedSnapshotNumbers(strictDroughtShortlist);
      snapshot.droughtBreakEmpiricalHazardNumbers = sortedSnapshotNumbers(empiricalDroughtHazardShortlist);
      snapshot.droughtBreakShortlistTop = droughtBreakShortlistTop;
      snapshot.droughtBreakStrictThreshold = STRICT_DROUGHT_DEFAULT_THRESHOLD;
      snapshot.strictDroughtQuotaEffectiveMin = strictDroughtQuotaEffectiveMin;
      snapshot.strictDroughtQuotaEligibleNumbers = sortedSnapshotNumbers(strictDroughtQuotaEligibleNumbers);
      snapshot.strictDroughtQuotaAdviceShouldApply = strictDroughtQuotaAdvice.shouldApplyQuota;
      snapshot.strictDroughtQuotaAdviceRecommendedMin = strictDroughtQuotaAdvice.recommendedMinCount;
      snapshot.strictDroughtQuotaAdviceConfidence = strictDroughtQuotaAdvice.confidence;
      snapshot.strictDroughtQuotaAdviceSource = strictDroughtQuotaAdvice.source;
      snapshot.strictDroughtQuotaAdviceSourceLabel = strictDroughtQuotaAdvice.sourceLabel;
      snapshot.strictDroughtQuotaAdviceReason = strictDroughtQuotaAdvice.reason;
      snapshot.strictDroughtQuotaAdviceTraceLabel = strictDroughtQuotaAdvice.traceLabel;
      snapshot.strictDroughtQuotaAdviceTrials = strictDroughtQuotaAdvice.trials;
      snapshot.strictDroughtQuotaAdviceAverageHits = strictDroughtQuotaAdvice.averageHits;
      snapshot.strictDroughtQuotaAdviceExpectedRandomAverageHits = strictDroughtQuotaAdvice.expectedRandomAverageHits;
      snapshot.strictDroughtQuotaAdviceOneToThreeHitRate = strictDroughtQuotaAdvice.oneToThreeHitRate;
      snapshot.strictDroughtQuotaAdviceExpectedRandomOneToThreeHitRate = strictDroughtQuotaAdvice.expectedRandomOneToThreeHitRate;
      snapshot.strictDroughtQuotaAdviceOneToThreeLift = strictDroughtQuotaAdvice.oneToThreeLift;
      snapshot.strictDroughtQuotaAdviceZeroHitRate = strictDroughtQuotaAdvice.zeroHitRate;
      snapshot.strictDroughtQuotaAdviceExpectedRandomZeroHitRate = strictDroughtQuotaAdvice.expectedRandomZeroHitRate;
      snapshot.empiricalDroughtQuotaEffectiveMin = empiricalDroughtQuotaEffectiveMin;
      snapshot.empiricalDroughtQuotaEligibleNumbers = sortedSnapshotNumbers(empiricalDroughtQuotaEligibleNumbers);
      snapshot.empiricalDroughtQuotaAdviceShouldApply = empiricalDroughtQuotaAdvice.shouldApplyQuota;
      snapshot.empiricalDroughtQuotaAdviceRecommendedMin = empiricalDroughtQuotaAdvice.recommendedMinCount;
      snapshot.empiricalDroughtQuotaAdviceConfidence = empiricalDroughtQuotaAdvice.confidence;
      snapshot.empiricalDroughtQuotaAdviceSourceLabel = empiricalDroughtQuotaAdvice.sourceLabel;
      snapshot.empiricalDroughtQuotaAdviceReason = empiricalDroughtQuotaAdvice.reason;
      snapshot.empiricalDroughtQuotaAdviceTraceLabel = empiricalDroughtQuotaAdvice.traceLabel;
      snapshot.empiricalDroughtQuotaAdviceTrials = empiricalDroughtQuotaAdvice.trials;
      snapshot.empiricalDroughtQuotaAdviceAverageHits = empiricalDroughtQuotaAdvice.averageHits;
      snapshot.empiricalDroughtQuotaAdviceExpectedRandomAverageHits = empiricalDroughtQuotaAdvice.expectedRandomAverageHits;
      snapshot.empiricalDroughtQuotaAdviceOneToThreeHitRate = empiricalDroughtQuotaAdvice.oneToThreeHitRate;
      snapshot.empiricalDroughtQuotaAdviceExpectedRandomOneToThreeHitRate = empiricalDroughtQuotaAdvice.expectedRandomOneToThreeHitRate;
      snapshot.empiricalDroughtQuotaAdviceOneToThreeLift = empiricalDroughtQuotaAdvice.oneToThreeLift;
      snapshot.empiricalDroughtQuotaAdviceZeroHitRate = empiricalDroughtQuotaAdvice.zeroHitRate;
      snapshot.empiricalDroughtQuotaAdviceExpectedRandomZeroHitRate = empiricalDroughtQuotaAdvice.expectedRandomZeroHitRate;
      snapshot.droughtEvidenceGovernorActive = droughtEvidenceGovernorProfile.active;
      snapshot.droughtEvidenceGovernorSummaryLabel = droughtEvidenceGovernorProfile.summaryLabel;
      snapshot.droughtEvidenceGovernorActiveFamilies = [...droughtEvidenceGovernorProfile.activeFamilies];
      snapshot.droughtEvidenceGovernorBoostedNumbers = sortedSnapshotNumbers(droughtEvidenceGovernorProfile.boostedNumbers);
      snapshot.droughtEvidenceGovernorTraceLabel = droughtEvidenceGovernorProfile.traceLabel;
      snapshot.droughtEvidenceGovernorNumberMultipliers = { ...droughtEvidenceGovernorProfile.numberMultipliers };
      snapshot.monthlyBucketTransitionGovernorActive = monthlyBucketTransitionGovernorProfile.active && !rwr45Enabled;
      snapshot.monthlyBucketTransitionGovernorSummaryLabel = monthlyTransitionDisplaySummary;
      snapshot.monthlyBucketTransitionGovernorInternalStrength = rwr45Enabled ? "off" : monthlyBucketTransitionGovernorProfile.internalStrength;
      snapshot.monthlyBucketTransitionGovernorBoostedNumbers = rwr45Enabled ? [] : sortedSnapshotNumbers(monthlyBucketTransitionGovernorProfile.boostedNumbers);
      snapshot.monthlyBucketTransitionGovernorTraceLabel = rwr45Enabled && monthlyBucketTransitionGovernorProfile.userEnabled
        ? `Monthly Bucket Transition Governor ${monthlyTransitionDisplaySummary}; no monthly-transition weights applied.`
        : monthlyBucketTransitionGovernorProfile.traceLabel;
      snapshot.monthlyBucketTransitionGovernorNumberMultipliers = rwr45Enabled ? {} : { ...monthlyBucketTransitionGovernorProfile.numberMultipliers };
      snapshot.selectionInsightsSnapshot = buildSelectionInsightsSnapshot({
        enabled: insightsEnabled,
        selected: selectionInsightsAnchorNumbers,
        windowLabel: historyWindowName,
        windowHistory: realFilteredHistory,
        allHistory: realHistory,
        maxRows: 12,
      });
      if (previousNeighbourAtlasEvidence) {
        snapshot.neighbourAtlasEvidence = previousNeighbourAtlasEvidence;
      }
    }

    if (options.includeReceipt === false) {
      delete snapshot.generationContext;
      return snapshot;
    }
    return attachAutomaticSetupContext(snapshot, {
      history: [setupHistoryScope("Active WFMQYH", realFilteredHistory), setupHistoryScope("All real history", realHistory), setupHistoryScope(baselineHistoryScopeLabel, baselineHistory)],
      target: { date: planningDrawContext.targetDrawDate, month: planningDrawContext.targetMonthLabel,
        ordinal: planningDrawContext.targetDrawOrdinal, monthLength: planningDrawContext.targetMonthExpectedDrawCount },
    });
  }

  /**
   * Put every generation control back as it shipped, keeping the things the user chose that
   * are not generation settings: their selected numbers, their manual exclusions and the
   * active WFMQYH window. Forced numbers contributed by other panels are cleared, because
   * those are exactly the state that lingers unnoticed into a later run.
   */
  function resetGenerationSetup() {
    const pristine = pristineSetupRef.current;
    if (!pristine) return;
    applySnapshot({
      ...pristine,
      userSelectedNumbers: [...userSelectedNumbers],
      excludedNumbers: [...excludedNumbers],
      drawWindowMode,
      rangeFrom,
      rangeTo,
      windowEnabled,
      windowMode,
      customDrawCount,
    });
    setTraceMaybe((t) => [...t, "[TRACE] Generation setup reset to the shipped defaults."
      + ` Kept: ${userSelectedNumbers.length} user selected number${userSelectedNumbers.length === 1 ? "" : "s"},`
      + ` ${excludedNumbers.length} manual exclusion${excludedNumbers.length === 1 ? "" : "s"},`
      + ` and the active ${windowMode} window.`
      + " Cleared: every quota, filter, weighting and boost, plus forced numbers contributed by"
      + " other panels. History and saved presets are untouched."]);
    showToast("Generation setup reset. Your selected numbers, exclusions and window were kept.");
  }

  function applySnapshot(s: AppPresetSnapshot) {
    terminalSimpleSetup.clear();
    setRwr45Enabled(s.rwr45Enabled === true);
    setMaxLastDrawMatchesEnabled(s.maxLastDrawMatchesEnabled === true);
    setMaxLastDrawMatchesValue(Math.max(0, Math.min(8, Math.round(s.maxLastDrawMatchesValue ?? 3))));
    setMrbEnabled(s.mrbEnabled === true);
    setMrbIncludeSupp(s.mrbIncludeSupp !== false);
    if (s.mrbBucketBoosts) setMrbBucketBoosts(current => ({ ...current, ...s.mrbBucketBoosts }));
    if (typeof s.batchSize === "number") setBatchSize(s.batchSize);
    if (typeof s.batchSessionRuns === "number") setBatchSessionRuns(s.batchSessionRuns);
    if (typeof s.octagonalTop === "number") setOctagonalTop(s.octagonalTop);
    if (s.batesParams) setBatesParams(s.batesParams);
    if (s.pickSixSource) setPickSixSource(s.pickSixSource);
    if (s.pickSixManual) setPickSixManual(s.pickSixManual);
    setUseSelectedTerminalShape(!!s.selectedTerminalControls?.useShape);
    setMonthlyOriginEnabled(!!s.monthlyOriginControls?.enabled);
    setMonthlyOriginScope(s.monthlyOriginControls?.scope ?? "target");
    setMonthlyOriginTargetMode(normalizeMonthlyOriginTargetMode(s.monthlyOriginControls?.targetMode));
    setUseSelectedTerminalRuns(!!s.selectedTerminalControls?.useRuns);
    restoredSettingsLedgerRef.current = s.effectiveSettingsLedger ?? null;
    settingsPersistence.setStatus("Restored setup; subsequent edits use current controls");
    setDrawWindowMode(s.drawWindowMode);
    setRangeFrom(s.rangeFrom);
    setRangeTo(s.rangeTo);
    setWindowEnabled(s.windowEnabled);
    setWindowMode(s.windowMode as any);
    setCustomDrawCount(s.customDrawCount);
    setKnobs(prev => ({ ...prev, ...s.knobs }));
    setEntropyEnabled(s.entropyEnabled);
    setEntropyThreshold(s.entropyThreshold);
    setHammingEnabled(s.hammingEnabled);
    setHammingThreshold(s.hammingThreshold);
    setJaccardEnabled(s.jaccardEnabled);
    setJaccardThreshold(s.jaccardThreshold);
    setLambdaEnabled(s.lambdaEnabled);
    setLambda(s.lambda);
    setGPWFEnabled(s.gpwfEnabled);
    setGPWFWindowSize(s.gpwf_window_size);
    setGPWFBiasFactor(s.gpwf_bias_factor);
    setGPWFFloor(s.gpwf_floor);
    setGPWFScaleMultiplier(s.gpwf_scale_multiplier);
    setSelectedRatios(s.selectedRatios);
    setTerminalShapeQuotaEnabled(s.terminalShapeIndependentSettings?.enabled ?? !!s.terminalShapeQuotaEnabled);
    setSelectedTerminalShapes(s.terminalShapeIndependentSettings?.selectedShapes ?? s.selectedTerminalShapes ?? []);
    setTerminalShapeAllocationBasis(s.terminalShapeIndependentSettings?.allocationBasis ?? s.terminalShapeAllocationBasis ?? "history");
    setTerminalShapeSelectionMode(normalizeTerminalShapeSelectionMode(s.terminalShapeIndependentSettings?.selectionMode));
    setTerminalRunShapeLinkEnabled(!!s.terminalRunShapeLinkEnabled);
    setTerminalRunRuleEnabled(!!s.terminalRunRuleEnabled);
    setTerminalRunUseAllObserved(!!s.terminalRunUseAllObserved);
    setTerminalRunMode(s.terminalRunManualSettings?.mode ?? (s.terminalRunMode === "requireAll" ? "requireAll" : "allocation"));
    setSelectedTerminalRuns(s.terminalRunManualSettings?.selectedRuns ?? s.selectedTerminalRuns ?? []);
    setTerminalRunAllocationBasis(s.terminalRunManualSettings?.allocationBasis ?? (s.terminalRunAllocationBasis === "equal" ? "equal" : "history"));
    setUseTrickyRule(s.useTrickyRule);
    setExcludedNumbers(s.excludedNumbers);
    setHotColdForcedNumbers(normalizeHotColdGenerationNumbers(s.hotColdForcedNumbers));
    setHotColdRankingSettings(normalizeHotColdRankingSettings(s.hotColdRankingSettings));
    setHotColdExcludedNumbers(normalizeHotColdGenerationNumbers(s.hotColdExcludedNumbers));
    setDroughtBreakSelectedNumbers(normalizeHotColdGenerationNumbers(s.droughtBreakSelectedNumbers).slice(0, MAX_DROUGHT_BREAK_FORCED_NUMBERS));
    setPasteWeightedForcedNumbers(normalizeHotColdGenerationNumbers(s.pasteWeightedForcedNumbers));
    setSignalConfluenceForcedNumbers(normalizeHotColdGenerationNumbers(s.signalConfluenceForcedNumbers));
    setRankingWeights({
          oga: s.rankingWeights?.oga ?? 0.7,
          selHitsEnabled: s.rankingWeights?.selHitsEnabled ?? false,
          sel: s.rankingWeights?.sel ?? 0.2,
          recentHitsEnabled: s.rankingWeights?.recentHitsEnabled ?? false,
          recent: s.rankingWeights?.recent ?? 0.1,
          selBonusThreshold: s.rankingWeights?.selBonusThreshold ?? 3,
          selBonusWeight: s.rankingWeights?.selBonusWeight ?? 0,
    });
    setWeightedTargets(s.weightedTargets);
    setApplyZoneBias(s.applyZoneBias);
    setZoneGamma(s.zoneGamma);
    const legacyMainDiv5Enabled = s.mainDiv5Enabled ?? (typeof s.mainDiv5Count === "number" || s.requireDiv5 === true);
    const legacyMainDiv5Count = typeof s.mainDiv5Count === "number"
      ? s.mainDiv5Count
      : s.requireDiv5
        ? 1
        : 0;
    const savedMainZeroSetMode = normalizeMainDigitCountMode(s.mainZeroSetMode);
    const savedMainOneSetMode = normalizeMainDigitCountMode(s.mainOneSetMode);
    const savedMainTwoSetMode = normalizeMainDigitCountMode(s.mainTwoSetMode);
    const savedMainThreeSetMode = normalizeMainDigitCountMode(s.mainThreeSetMode);
    const savedMainFourSetMode = normalizeMainDigitCountMode(s.mainFourSetMode);
    const savedMainFiveSetMode = normalizeMainDigitCountMode(s.mainFiveSetMode);
    const savedMainSixSetMode = normalizeMainDigitCountMode(s.mainSixSetMode);
    const savedMainSevenSetMode = normalizeMainDigitCountMode(s.mainSevenSetMode);
    const savedMainEightSetMode = normalizeMainDigitCountMode(s.mainEightSetMode);
    const savedMainNineSetMode = normalizeMainDigitCountMode(s.mainNineSetMode);
    setMainZeroSetMode(savedMainZeroSetMode);
    setMainOneSetMode(savedMainOneSetMode);
    setMainTwoSetMode(savedMainTwoSetMode);
    setMainThreeSetMode(savedMainThreeSetMode);
    setMainFourSetMode(savedMainFourSetMode);
    setMainFiveSetMode(savedMainFiveSetMode);
    setMainSixSetMode(savedMainSixSetMode);
    setMainSevenSetMode(savedMainSevenSetMode);
    setMainEightSetMode(savedMainEightSetMode);
    setMainNineSetMode(savedMainNineSetMode);
    setMainZeroSetEnabled((s.mainZeroSetEnabled ?? legacyMainDiv5Enabled) && savedMainZeroSetMode !== "off");
    setMaxMainZeroSetCount(Math.max(0, Math.min(4, s.mainZeroSetCount ?? legacyMainDiv5Count)));
    setMainOneSetEnabled((s.mainOneSetEnabled ?? typeof s.mainOneSetCount === "number") && savedMainOneSetMode !== "off");
    setMaxMainOneSetCount(Math.max(0, Math.min(5, s.mainOneSetCount ?? 0)));
    setMainTwoSetEnabled((s.mainTwoSetEnabled ?? typeof s.mainTwoSetCount === "number") && savedMainTwoSetMode !== "off");
    setMaxMainTwoSetCount(Math.max(0, Math.min(5, s.mainTwoSetCount ?? 0)));
    setMainThreeSetEnabled((s.mainThreeSetEnabled ?? typeof s.mainThreeSetCount === "number") && savedMainThreeSetMode !== "off");
    setMaxMainThreeSetCount(Math.max(0, Math.min(5, s.mainThreeSetCount ?? 0)));
    setMainFourSetEnabled((s.mainFourSetEnabled ?? typeof s.mainFourSetCount === "number") && savedMainFourSetMode !== "off");
    setMaxMainFourSetCount(Math.max(0, Math.min(5, s.mainFourSetCount ?? 0)));
    setMainFiveSetEnabled((s.mainFiveSetEnabled ?? legacyMainDiv5Enabled) && savedMainFiveSetMode !== "off");
    setMaxMainFiveSetCount(Math.max(0, Math.min(5, s.mainFiveSetCount ?? legacyMainDiv5Count)));
    setMainSixSetEnabled((s.mainSixSetEnabled ?? typeof s.mainSixSetCount === "number") && savedMainSixSetMode !== "off");
    setMaxMainSixSetCount(Math.max(0, Math.min(4, s.mainSixSetCount ?? 0)));
    setMainSevenSetEnabled((s.mainSevenSetEnabled ?? typeof s.mainSevenSetCount === "number") && savedMainSevenSetMode !== "off");
    setMaxMainSevenSetCount(Math.max(0, Math.min(4, s.mainSevenSetCount ?? 0)));
    setMainEightSetEnabled((s.mainEightSetEnabled ?? typeof s.mainEightSetCount === "number") && savedMainEightSetMode !== "off");
    setMaxMainEightSetCount(Math.max(0, Math.min(4, s.mainEightSetCount ?? 0)));
    setMainNineSetEnabled((s.mainNineSetEnabled ?? typeof s.mainNineSetCount === "number") && savedMainNineSetMode !== "off");
    setMaxMainNineSetCount(Math.max(0, Math.min(4, s.mainNineSetCount ?? 0)));
    const nextMainBucketBoosts: MainBucketBoostState = {
      main0: { ...defaultMainBucketBoosts.main0 },
      main1: { ...defaultMainBucketBoosts.main1 },
      main2: { ...defaultMainBucketBoosts.main2 },
      main3: { ...defaultMainBucketBoosts.main3 },
      main4: { ...defaultMainBucketBoosts.main4 },
      main5: { ...defaultMainBucketBoosts.main5 },
      main6: { ...defaultMainBucketBoosts.main6 },
      main7: { ...defaultMainBucketBoosts.main7 },
      main8: { ...defaultMainBucketBoosts.main8 },
      main9: { ...defaultMainBucketBoosts.main9 },
    };
    Object.entries(s.mainBucketBoosts ?? {}).forEach(([bucketKey, boost]) => {
      if (!(bucketKey in nextMainBucketBoosts)) return;
      const bucketNumbers = generationConstraintNumberBuckets[bucketKey as GenerationConstraintBucketKey] ?? [];
      const hasSingleDigitNumbers = bucketNumbers.some((n) => n >= 1 && n <= 9);
      const hasTwoDigitNumbers = bucketNumbers.some((n) => n >= 10 && n <= 45);
      if (typeof boost === "number") {
        const numericBoost = Number.isFinite(boost) ? boost : Number(boost);
        const safeBoost = Math.max(0, Math.min(5, Number.isFinite(numericBoost) ? numericBoost : 0));
        nextMainBucketBoosts[bucketKey as GenerationConstraintBucketKey] = {
          singleDigit: hasSingleDigitNumbers ? safeBoost : 0,
          twoDigit: hasTwoDigitNumbers ? safeBoost : 0,
        };
        return;
      }
      if (!boost || typeof boost !== "object") return;
      const singleDigitBoost = typeof boost.singleDigit === "number" ? boost.singleDigit : Number(boost.singleDigit);
      const twoDigitBoost = typeof boost.twoDigit === "number" ? boost.twoDigit : Number(boost.twoDigit);
      nextMainBucketBoosts[bucketKey as GenerationConstraintBucketKey] = {
        singleDigit: hasSingleDigitNumbers ? Math.max(0, Math.min(5, Number.isFinite(singleDigitBoost) ? singleDigitBoost : 0)) : 0,
        twoDigit: hasTwoDigitNumbers ? Math.max(0, Math.min(5, Number.isFinite(twoDigitBoost) ? twoDigitBoost : 0)) : 0,
      };
    });
    setMainBucketBoosts(nextMainBucketBoosts);
    const nextMainDecadeBiases: Record<GenerationConstraintDecadeKey, number> = { ...defaultMainDecadeBiases };
    Object.entries(s.mainDecadeBiases ?? {}).forEach(([bucketKey, bias]) => {
      if (!(bucketKey in nextMainDecadeBiases)) return;
      const numericBias = typeof bias === "number" ? bias : Number(bias);
      nextMainDecadeBiases[bucketKey as GenerationConstraintDecadeKey] = Math.max(-5, Math.min(5, Number.isFinite(numericBias) ? numericBias : 0));
    });
    setMainDecadeBiases(nextMainDecadeBiases);
    const nextGroupBiasMode: GroupMode = s.mainGroupBiasMode === "fives" ? "fives" : "nines";
    const nextMainGroupBiases: Record<string, number> = defaultBiases(nextGroupBiasMode);
    Object.entries(s.mainGroupBiases ?? {}).forEach(([groupKey, bias]) => {
      if (!(groupKey in nextMainGroupBiases)) return;
      const numericBias = typeof bias === "number" ? bias : Number(bias);
      nextMainGroupBiases[groupKey] = Math.max(-5, Math.min(5, Number.isFinite(numericBias) ? numericBias : 0));
    });
    setTrendSelectedNumbers(Array.isArray(s.trendSelectedNumbers)
      ? s.trendSelectedNumbers.filter((n) => Number.isInteger(n) && n >= 1 && n <= 45)
      : []);
    setMirrorDgaStripToPreviousNeighbour(s.mirrorDgaStripToPreviousNeighbour === true);
    setGroupBiasMode(nextGroupBiasMode);
    setMainGroupBiases(nextMainGroupBiases);
    setDigitWidthConstraintEnabled(!!s.digitWidthConstraintEnabled);
    setDigitWidthSingleDigitPercent(Math.max(0, Math.min(100, Math.round((s.digitWidthSingleDigitPercent ?? 0) / 5) * 5)));
    setDigitWidthConstraintScope(s.digitWidthScope === "mainAndSupp" ? "mainAndSupp" : "main");
    const savedRepeatedTerminalScope = normalizeRepeatedTerminalDigitFamilyScope(s.repeatedTerminalFamiliesScope);
    setRepeatedTerminalFamiliesScope(savedRepeatedTerminalScope);
    setRepeatedTerminalFamiliesMode(normalizeRepeatedTerminalDigitFamilyMode(s.repeatedTerminalFamiliesMode));
    setRepeatedTerminalFamiliesCount(Math.max(
      0,
      Math.min(
        repeatedTerminalDigitFamilyMaxForScope(savedRepeatedTerminalScope),
        Math.round(Number.isFinite(s.repeatedTerminalFamiliesCount) ? s.repeatedTerminalFamiliesCount ?? 1 : 1),
      ),
    ));
    setRepeatedTerminalFamiliesEnabled(!!s.repeatedTerminalFamiliesEnabled);
    setAttemptMultiplier(s.attemptMultiplier ?? DEFAULT_ATTEMPT_MULTIPLIER);
    setOvergenFactor((s as any).overgenFactor ?? 50);
    setScoringGenerationInfluence(
      s.scoringGenerationInfluence === "light" || s.scoringGenerationInfluence === "normal" || s.scoringGenerationInfluence === "strong"
        ? s.scoringGenerationInfluence
        : "off",
    );
    setDroughtEvidenceGovernorMode(normalizeDroughtEvidenceGovernorMode(s.droughtEvidenceGovernorMode));
    setTerminalDigitBoost(normalizeTerminalDigitSelectionBoost(s.terminalDigitBoost));
    setDroughtEvidenceGovernorSettings(normalizeDroughtEvidenceGovernorSettings(s.droughtEvidenceGovernorSettings));
    setMonthlyBucketTransitionGovernorMode(normalizeMonthlyBucketTransitionGovernorMode(s.monthlyBucketTransitionGovernorMode));
    setDrawBucketPatternInfluenceEnabled(!!s.drawBucketPatternInfluenceEnabled);
    setD1TerminalMomentumSgiEnabled(!!s.d1TerminalMomentumSgiEnabled);
    setStageExpectedDrawCount(normalizeStageExpectedDrawCount(s.stageExpectedDrawCount));
    setAcceptanceNeedsEnabled(s.acceptanceNeedsEnabled === true);
    if (s.acceptanceNeedsCounts) setAcceptanceNeedsCounts(previous => ({ ...previous, ...s.acceptanceNeedsCounts }));
    setMonthlyConstructiveEnabled(s.monthlyConstructiveEnabled === true);
    setAcceptanceNeedsHardExclude(!!(s as any).acceptanceNeedsHardExclude);
    setBucketCoveragePlannerEnabled(!!s.bucketCoveragePlannerEnabled);
    setBucketCoveragePlannerIgnoreUndrawn(s.bucketCoveragePlannerIgnoreUndrawn !== false);
    setSelectedBoostEnabled(s.selectedBoostEnabled ?? false);
    setSelectedBoostFactor(s.selectedBoostFactor ?? 2);
    setOgaSpokeCount(s.ogaSpokeCount ?? 9);
    setNumCandidatesState(
      typeof s.numCandidates === "number"
        ? normalizeGeneratedCandidateCount(s.numCandidates, lastWindowDefaultNumCandidatesRef.current)
        : lastWindowDefaultNumCandidatesRef.current,
    );
    setAutoExcludeUnselected(!!s.autoExcludeUnselected);
    setForceUserSelectedNumbers(s.forceUserSelectedNumbers === true);
    setUserSelectedNumbers(s.userSelectedNumbers ?? []);
    setManualSimSelected(s.manualSimSelected ?? []);
    setMinRecentMatches(s.minRecentMatches ?? 0);
    setRecentMatchBias(s.recentMatchBias ?? 0);
    setTrendLookback(Math.max(1, Math.min(52, Math.round(s.trendLookback ?? 4))));
    setTrendThreshold(Math.max(0, Math.min(1, Number.isFinite(s.trendThreshold) ? s.trendThreshold : 0.02)));
    setAllowedTrendRatios(Array.from(new Set((s.allowedTrendRatios ?? []).filter((tag) => /^\d+-\d+-\d+$/.test(tag)))));
    setPreviousNeighbourConstraintNumbers(normalizePreviousNeighbourConstraintNumbers(s.previousNeighbourConstraintNumbers ?? []));
    setPreviousNeighbourCountRequirementEnabled(s.previousNeighbourCountRequirementEnabled === true);
    setLatestNeighbourSupportEnabled(!!s.latestNeighbourSupportEnabled);
    const neighbourCounts = normalizeLatestNeighbourCountSettings(s.latestNeighbourCountSettings);
    setLatestNeighbourCountSettings(neighbourCounts);
    setLatestNeighbourProfileQuotasEnabled(s.latestNeighbourProfileQuotasEnabled === true);
    setLatestNeighbourCountScope(s.latestNeighbourCountScope === "all8" ? "all8" : s.latestNeighbourCountScope === "mains" ? "mains" : "none");
    setSuppExcludedNumbers(Array.isArray(s.suppExcludedNumbers)
      ? s.suppExcludedNumbers.filter(n => Number.isInteger(n) && n >= 1 && n <= 45).sort((a, b) => a - b)
      : []);
    setLatestNeighbourSupportMode(neighbourCounts.enabled ? "pm1pm2" : normalizeLatestNeighbourSupportMode(s.latestNeighbourSupportMode));
    setStrictDroughtQuotaMode(
      s.strictDroughtQuotaMode === "manual" || s.strictDroughtQuotaMode === "advised"
        ? s.strictDroughtQuotaMode
        : "off",
    );
    setStrictDroughtQuotaManualMin(Math.max(0, Math.min(8, Math.round(s.strictDroughtQuotaManualMin ?? 1))));
    setEmpiricalDroughtQuotaMode(
      s.empiricalDroughtQuotaMode === "manual" || s.empiricalDroughtQuotaMode === "advised"
        ? s.empiricalDroughtQuotaMode
        : "off",
    );
    setEmpiricalDroughtQuotaManualMin(Math.max(0, Math.min(8, Math.round(s.empiricalDroughtQuotaManualMin ?? 1))));
    setRepeatWindowSizeW(s.repeatWindowSizeW ?? 12);
    setRepeatWindowAuto(s.repeatWindowAuto ?? false);
    setMinFromRecentUnionM(s.minFromRecentUnionM ?? 0);
    setSumFilter(s.sumFilter ?? { enabled: false, min: 0, max: 0, includeSupp: true });
    setPatternConstraintModeode(s.patternConstraintMode ?? 'boost');
    setPatternBoostFactor(s.patternBoostFactor ?? 0.15);
    setPatternSumTolerance(s.patternSumTolerance ?? 0);
    setSelectedWindowPatterns(s.selectedWindowPatterns ?? []);
    setInsightsEnabled(s.insightsEnabled ?? false);
    setDgaHeatmapView(s.dgaHeatmapView === 'monthlyBucketState' ? 'monthlyBucketState' : 'temperature');
    setTempMetric(normalizeTemperatureMetricMode(s.tempMetric));
    setMonthlyBucketTemperatureOverlayMode(normalizeTemperatureOverlayMode(s.monthlyBucketTemperatureOverlayMode));
    setMonthlyBucketTemperatureMetric(normalizeTemperatureMetricMode(s.monthlyBucketTemperatureMetric, "recency"));
    setShowHeatmapLetters(s.showHeatmapLetters ?? false);
    setShowHeatmapHoverLabels(s.showHeatmapHoverLabels ?? true);
    setShowMbsHoverSparkline(s.showMbsHoverSparkline ?? true);
    setDgaMonthlyBucketStateOpacity(clampDgaMonthlyBucketStateOpacity(s.dgaMonthlyBucketStateOpacity ?? 1));
    setOgaRefMode(s.ogaRefMode ?? 'window');
    setEnableOGAForecastBias(s.enableOGAForecastBias ?? false);
    setOGABaselineMode(s.ogaBaselineMode ?? 'window');
    setOGAPreferredBand(s.ogaPreferredBand ?? 'auto');
    setOGAPreferredDeciles(s.ogaPreferredDeciles ?? []);
    setTraceVerbose(s.traceVerbose ?? true);
    setMonthEndCarryOverStrength(normalizeMonthEndCarryOverStrength(s.monthEndCarryOverStrength));
    setMonthEndCarryOverIncludeMonthEndUndrawn(s.monthEndCarryOverIncludeMonthEndUndrawn ?? true);
    setMonthEndCarryOverIncludeBoundaryRepeats(s.monthEndCarryOverIncludeBoundaryRepeats ?? true);
    setMonthEndCarryOverBiasEnabled(s.monthEndCarryOverBiasEnabled === true);
    setMonthEndCarryOverAutoEnabled(s.monthEndCarryOverAutoEnabled === true);
    setLatestNeighbourBoostEnabled(s.latestNeighbourBoostEnabled === true);
    setDroughtQuotaBoostEnabled(s.droughtQuotaBoostEnabled === true);
    setSelectedCarryOverBoostNumbers(
      Array.from(new Set((s.selectedCarryOverBoostNumbers ?? []).filter((number) => Number.isInteger(number) && number >= 1 && number <= 45)))
        .sort((left, right) => left - right)
    );
    setSelectedCarryOverBoostMode(normalizeSelectedCarryOverBoostMode(s.selectedCarryOverBoostMode));
    setRdyWeights(normalizeRdyWeights(s.rdyWeights));
    setRdyWeightOffState(normalizeRdyWeightOffState(s.rdyWeightOffState));
    setReadinessHardFilters(normalizeReadinessHardFilters(s.readinessHardFilters));
    if (Array.isArray(s.favoritePanelIds)) {
      setFavoritePanelIds(normalizeFavoritePanelIds(s.favoritePanelIds));
    }
  }
}

function WindfallApp(): JSX.Element {
  return (
    <ForcedNumbersProvider>
      <ZPASettingsProvider>
        <ErrorBoundary>
          <AppInner />
        </ErrorBoundary>
      </ZPASettingsProvider>
    </ForcedNumbersProvider>
  );
}

export default function App() {
  return <LotteryPlatformShell windfallExperience={<WindfallApp />} />;
}
