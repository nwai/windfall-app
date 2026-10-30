import { beforeEach, describe, expect, it } from "vitest";

import type { Draw } from "../types";
import {
  PREDICTION_JOURNAL_SELECTION_REASON_LABELS,
  buildPredictionJournalDraftFromSetup,
  buildPredictionJournalEntry,
  canEditPredictionJournalEntry,
  clearPredictionJournalEntries,
  computePredictionJournalStatus,
  loadPredictionJournalEntries,
  mergePredictionJournalEntries,
  parsePredictionJournalBackup,
  scorePredictionJournalEntry,
  savePredictionJournalEntries,
  serializePredictionJournalBackup,
} from "./predictionJournal";
import { buildPredictionCaptureBatch, parsePredictionCaptureRows } from "./predictionCapture";
import { buildPredictionJournalFindingsReport } from "./predictionJournalFindings";
import { analyzeMonthlyBucketOriginProfile, monthlyOriginSnapshot, resolveMonthlyOriginPlanning } from "./monthlyBucketOriginProfile";
import type { AppPresetSnapshot } from "./presets";

const draw = (date: string, main: number[], supp: number[] = []): Draw => ({ date, main, supp });

describe("predictionJournal", () => {
  beforeEach(() => {
    clearPredictionJournalEntries();
  });

  it("records the local monthly-profile experiment without backdating the journal entry", () => {
    const anchor = draw("10/26/26", [32,33,42,12,14,31], [13,3]);
    const planning = resolveMonthlyOriginPlanning([anchor], { targetDrawDate: "2026-10-30", targetMonthLabel: "2026-10", targetDrawOrdinal: 13, targetMonthExpectedDrawCount: 13 }, "afterHistory");
    const profile = analyzeMonthlyBucketOriginProfile([anchor], planning.target);
    const record = monthlyOriginSnapshot(profile, true, planning);
    const entry = buildPredictionJournalEntry({ latestDraw: anchor, targetKind: "nextDraw", now: "2026-10-29T00:00:00.000Z", inputs: {},
      setupSnapshot: { knobs: {}, monthlyOriginProfile: record } as AppPresetSnapshot });
    expect(entry.createdAt).toBe("2026-10-29T00:00:00.000Z");
    expect(entry.setupSnapshot?.monthlyOriginProfile?.planning?.configurationExperiment).toBe(true);
    expect(entry.setupSummary?.generation.join(" ")).toContain("known-result tuning is retrospective");
    expect(entry.setupSummary?.generation.join(" ")).toContain("profile target 2026-10-28; calendar target 2026-10-30");
  });

  it("round-trips shortlist mode and records pool coverage without predictive scores or invented number roles", () => {
    const anchor = draw("6/24/26", [10, 11, 12, 13, 14, 15], [16, 17]);
    const target = draw("6/26/26", [1, 2, 3, 4, 5, 6], [7, 8]);
    const entry = buildPredictionJournalEntry({ latestDraw: anchor, targetKind: "nextDraw", inputMode: "shortlist", reviewStatus: "reviewedByUser",
      inputs: { numbers: Array.from({ length: 20 }, (_, index) => index + 1), notes: "A pool, not a game", monthlyBuckets: { undrawn: 20 }, singleDouble: { single: 9, double: 11 }, terminalDigits: [0,1,2,3,4,5,6,7,8,9] } });
    expect(entry.inputs).toEqual({ numbers: Array.from({ length: 20 }, (_, index) => index + 1), notes: "A pool, not a game" });
    savePredictionJournalEntries([entry]);
    expect(loadPredictionJournalEntries()[0].inputMode).toBe("shortlist");
    const restored = parsePredictionJournalBackup(serializePredictionJournalBackup([entry])).entries[0];
    expect(restored.inputMode).toBe("shortlist");
    const scored = scorePredictionJournalEntry(restored, [anchor, target]);
    expect(scored.scores).toHaveLength(1);
    expect(scored.scores[0]).toMatchObject({ key: "shortlistCoverage", result: "recorded", hitCount: 8, predictedCount: 20, actualCount: 8 });
    expect(scored.scores[0].detail).toContain("not a played-game prize");
    expect(buildPredictionJournalFindingsReport([scored]).eligibleEntries).toBe(0);
    const converted = buildPredictionJournalEntry({ previousEntry: entry, latestDraw: anchor, targetKind: "nextDraw", inputMode: null, inputs: { numbers: [1,2,3,4,5,6,7,8] } });
    expect(converted.inputMode).toBeUndefined();
    expect(scorePredictionJournalEntry(converted, [anchor, target]).scores[0].result).toBe("hit");
  });

  it("preserves a multi-game Prediction Capture batch through journal backup and restore", () => {
    const captureBatch = buildPredictionCaptureBatch({
      externalRows: parsePredictionCaptureRows("1,2,3,4,5,6\n7,8,9,10,11,12"),
      externalInputSource: "manual",
      now: "2026-06-24T10:25:00.000Z",
    });
    const entry = buildPredictionJournalEntry({
      id: "prediction-capture-entry",
      now: "2026-06-24T10:30:00.000Z",
      latestDraw: draw("6/24/26", [1, 3, 5, 7, 9, 11], [13, 15]),
      targetKind: "nextDraw",
      reviewStatus: "reviewedByUser",
      inputs: { notes: "Two played games." },
      captureBatch,
    });

    const restored = parsePredictionJournalBackup(serializePredictionJournalBackup([entry], {
      exportedAt: "2026-06-24T11:00:00.000Z",
    })).entries[0];

    expect(restored.captureBatch?.games).toHaveLength(2);
    expect(restored.captureBatch?.sourceSummary.purchasedLines).toBe(2);
    expect(restored.captureBatch?.games.every((game) => game.provenance.status === "external")).toBe(true);
  });

  it("creates partial date-anchored predictions without requiring every field", () => {
    const entry = buildPredictionJournalEntry({
      id: "prediction-1",
      now: "2026-06-24T10:30:00.000Z",
      latestDraw: draw("6/24/26", [1, 3, 5, 7, 9, 11], [13, 15]),
      targetKind: "nextDraw",
      inputs: {
        oddEvenRatio: " 2 : 6 ",
        numbers: [3, 3, 46, 4, 1, Number.NaN],
        terminalDigits: [1, 1, 12, -1, 9],
        selectionReason: {
          version: 1,
          key: "dgaPattern",
          label: "Outdated label",
        },
        notes: "   Watching odd/even only.   ",
      },
    });

    expect(entry).toMatchObject({
      id: "prediction-1",
      createdAt: "2026-06-24T10:30:00.000Z",
      updatedAt: "2026-06-24T10:30:00.000Z",
      revision: 1,
      anchorLatestDrawDate: "6/24/26",
      targetKind: "nextDraw",
      inputs: {
        oddEvenRatio: "2:6",
        numbers: [3, 4, 1],
        terminalDigits: [1, 2, 9],
        selectionReason: {
          version: 1,
          key: "dgaPattern",
          label: PREDICTION_JOURNAL_SELECTION_REASON_LABELS.dgaPattern,
        },
        notes: "Watching odd/even only.",
      },
    });
    expect(entry.anchorDrawFingerprint).toContain("6/24/26");
  });
  it("freezes terminal run allocation policy separately from genuine historical observations", () => {
    const entry=buildPredictionJournalEntry({id:"manual-terminal-runs",now:"2026-10-10T00:00:00.000Z",
      latestDraw:draw("10/9/26",[28,33,36,15,40,18],[44,4]),targetKind:"nextDraw",inputs:{notes:"Test an unobserved run."},
      setupSnapshot:{terminalRunRuleEnabled:true,terminalRunMode:"allocation",terminalRunUseAllObserved:false,
        terminalRunAllocationBasis:"equal",selectedTerminalRuns:["0-1-2"],
        terminalRunManualSettings:{mode:"allocation",selectedRuns:["0-1-2"],allocationBasis:"equal"},
        terminalRunEvidence:{modelVersion:"TRQ-2",validDraws:13,rows:[{run:"0-1-2",count:0,occurrencePercent:0,exactRandomPercent:4.47,candidateTarget:4}]},
      } as any,
    });
    expect(entry.setupSummary?.generation).toContain("Exact terminal run rules: manual selection; allocation; equal user allocation, not historical support; 0-1-2; maximal circular runs only");
    const restored=parsePredictionJournalBackup(serializePredictionJournalBackup([entry])).entries[0];
    expect(restored.setupSnapshot?.terminalRunAllocationBasis).toBe("equal");
    expect(restored.setupSnapshot?.terminalRunEvidence?.rows[0].count).toBe(0);
    expect(restored.setupSnapshot?.terminalRunEvidence?.rows[0].occurrencePercent).toBe(0);
    expect(restored.setupSnapshot?.terminalRunManualSettings).toEqual(entry.setupSnapshot?.terminalRunManualSettings);
  });

  it("records user review status separately from scoring status", () => {
    const initial = buildPredictionJournalEntry({
      id: "prediction-reviewed",
      now: "2026-06-24T10:30:00.000Z",
      latestDraw: draw("6/24/26", [1, 3, 5, 7, 9, 11], [13, 15]),
      targetKind: "nextDraw",
      reviewStatus: "reviewedByUser",
      inputs: { notes: "Manually reviewed." },
    });

    expect(initial.reviewStatus).toBe("reviewedByUser");
    expect(initial.reviewedAt).toBe("2026-06-24T10:30:00.000Z");
    expect(initial.archivedAt).toBeUndefined();

    const edited = buildPredictionJournalEntry({
      previousEntry: initial,
      now: "2026-06-24T11:00:00.000Z",
      latestDraw: draw("6/24/26", [1, 3, 5, 7, 9, 11], [13, 15]),
      targetKind: "nextDraw",
      reviewStatus: "notReviewed",
      inputs: { notes: "Needs another look." },
    });

    expect(edited.reviewStatus).toBe("notReviewed");
    expect(edited.reviewedAt).toBeUndefined();
    expect(edited.revision).toBe(2);
  });

  it("rejects impossible aggregate odd/even ratios for multi-draw target windows", () => {
    const entry = buildPredictionJournalEntry({
      id: "prediction-aggregate-ratio",
      now: "2026-06-24T10:30:00.000Z",
      latestDraw: draw("6/24/26", [1, 3, 5, 7, 9, 11], [13, 15]),
      targetKind: "next3Draws",
      inputs: { oddEvenRatio: "12:12" },
    });

    expect(entry.inputs.oddEvenRatio).toBeUndefined();
  });

  it("scores draw-level odd/even ratios inside a Next 2 draws target window", () => {
    const history = [
      draw("6/22/26", [2, 4, 6, 8, 10, 12], [14, 16]),
      draw("6/24/26", [1, 3, 5, 7, 9, 11], [13, 15]),
      draw("6/26/26", [1, 3, 5, 2, 4, 6], [8, 10]),
      draw("6/29/26", [1, 3, 5, 7, 2, 4], [6, 8]),
    ];
    const entry = buildPredictionJournalEntry({
      id: "prediction-next-2-draw-level-ratio",
      now: "2026-06-24T10:30:00.000Z",
      latestDraw: history[1],
      targetKind: "next2Draws",
      inputs: { oddEvenRatio: "3:5" },
    });

    const scored = scorePredictionJournalEntry(entry, history);
    const oddEvenScore = scored.scores.find((score) => score.key === "oddEvenRatio");

    expect(scored.status).toBe("scored");
    expect(scored.targetDraws.map((target) => target.date)).toEqual(["6/26/26", "6/29/26"]);
    expect(oddEvenScore).toMatchObject({
      predicted: "3:5",
      actual: "3:5, 4:4",
      result: "hit",
      detail: "Draw-level ratio checked against each target draw in the window.",
    });
  });

  it("stays editable until the first target draw arrives, then locks", () => {
    const historyAtEntry = [
      draw("6/22/26", [2, 4, 6, 8, 10, 12], [14, 16]),
      draw("6/24/26", [1, 3, 5, 7, 9, 11], [13, 15]),
    ];
    const entry = buildPredictionJournalEntry({
      id: "prediction-2",
      now: "2026-06-24T10:30:00.000Z",
      latestDraw: historyAtEntry[1],
      targetKind: "nextDraw",
      inputs: { oddEvenRatio: "3:5" },
    });

    expect(canEditPredictionJournalEntry(entry, historyAtEntry)).toBe(true);
    expect(computePredictionJournalStatus(entry, historyAtEntry).status).toBe("pending");

    const historyWithNextDraw = [
      ...historyAtEntry,
      draw("6/26/26", [1, 7, 12, 14, 22, 34], [44, 45]),
    ];

    expect(canEditPredictionJournalEntry(entry, historyWithNextDraw)).toBe(false);
    expect(computePredictionJournalStatus(entry, historyWithNextDraw).status).toBe("scored");
  });

  it("scores only against draws after the anchor and uses prior monthly state for bucket mix", () => {
    const history = [
      draw("6/1/26", [1, 2, 3, 10, 20, 30], [40, 41]),
      draw("6/3/26", [4, 5, 6, 11, 21, 31], [42, 43]),
      draw("6/5/26", [1, 7, 12, 14, 22, 34], [44, 45]),
    ];
    const entry = buildPredictionJournalEntry({
      id: "prediction-3",
      now: "2026-06-03T10:30:00.000Z",
      latestDraw: history[1],
      targetKind: "nextDraw",
      inputs: {
        oddEvenRatio: "3:5",
        numbers: [1, 12, 20, 45],
        monthlyBuckets: { undrawn: 7, times1: 1 },
        singleDouble: { single: 2, double: 6 },
        sumRange: { min: 170, max: 190 },
        terminalDigits: [1, 4, 9],
      },
    });

    const scored = scorePredictionJournalEntry(entry, history);
    const byKey = new Map(scored.scores.map((score) => [score.key, score]));

    expect(scored.status).toBe("scored");
    expect(scored.targetDraws.map((target) => target.date)).toEqual(["6/5/26"]);
    expect(byKey.get("oddEvenRatio")).toMatchObject({ result: "hit", predicted: "3:5", actual: "3:5" });
    expect(byKey.get("numbers")).toMatchObject({ result: "partial", hitCount: 3, predictedCount: 4 });
    expect(byKey.get("numbers")?.detail).toContain("1, 12, 45");
    expect(byKey.get("monthlyBuckets")).toMatchObject({
      result: "hit",
      predicted: "Undrawn 7, 1x 1",
      actual: "Undrawn 7, 1x 1",
    });
    expect(byKey.get("singleDouble")).toMatchObject({ result: "hit", predicted: "2 single / 6 double", actual: "2 single / 6 double" });
    expect(byKey.get("sumRange")).toMatchObject({ result: "hit", predicted: "170-190", actual: "179" });
    expect(byKey.get("terminalDigits")).toMatchObject({ result: "partial", hitCount: 2, predictedCount: 3 });
  });

  it("captures the app setup snapshot and readable provenance summary at save time", () => {
    const setupSnapshot = {
      windowEnabled: true,
      windowMode: "Custom",
      customDrawCount: 13,
      selectedRatios: ["5:3", "4:4"],
      terminalShapeQuotaEnabled: true,
      selectedTerminalShapes: ["2+2+1+1+1+1"],
      terminalRunShapeLinkEnabled: true,
      terminalShapeIndependentSettings: { enabled: false, selectedShapes: ["3+2+2+1"] },
      terminalShapeLinkEvidence: { modelVersion: "TRSL-1", sourceDraws: 13, matchingDraws: 2, mode: "allocation",
        selectedRuns: ["2-3-4"], rows: [{ shape: "2+2+1+1+1+1", count: 2, percent: 100 }], error: null },
      terminalRunRuleEnabled: true,
      terminalRunMode: "allocation",
      selectedTerminalRuns: ["2-3-4"],
      terminalRunEvidence: { modelVersion: "TRQ-1", validDraws: 13, rows: [{ run: "2-3-4", count: 2,
        occurrencePercent: 2 / 13 * 100, exactRandomPercent: 4.5, candidateTarget: 8 }] },
      knobs: { enableSDE1: true, enableHC3: false },
      sumFilter: { enabled: true, min: 120, max: 220, includeSupp: true },
      scoringGenerationInfluence: "normal",
      droughtEvidenceGovernorMode: "manual",
      droughtEvidenceGovernorSummaryLabel: "Manual · strict · 1 boosted",
      droughtEvidenceGovernorSettings: { strictBuckets: ["undrawn"], empiricalBuckets: [], carryOverEnabled: false,
        strictMultiplier: 1.2, empiricalMultiplier: 1, numberOverrides: { 31: 1.17 } },
      droughtEvidenceGovernorNumberMultipliers: { 31: 1.17 },
      monthlyBucketTransitionGovernorMode: "normal",
      monthlyBucketTransitionGovernorSummaryLabel: "Manual normal · applied normal · 2 boosted",
      monthlyBucketTransitionGovernorNumberMultipliers: { 17: 1.25, 22: 1.25 },
      monthEndCarryOverBiasEnabled: true,
      monthEndCarryOverStrength: "strong",
      monthlyConstructiveEnabled: true,
      acceptanceNeedsEnabled: true,
      acceptanceNeedsCounts: {
        undrawn: 2,
        times1: 3,
        times2: 0,
        times3: 1,
        times4: 0,
        times5: 0,
        times6: 0,
        times7: 0,
        times8: 0,
      },
      acceptanceNeedsHardExclude: true,
      previousNeighbourConstraintNumbers: [12, 14],
      userSelectedNumbers: [1, 2, 3],
      excludedNumbers: [44],
      hotColdForcedNumbers: [10],
      hotColdExcludedNumbers: [20],
      droughtBreakSelectedNumbers: [31],
      generationForcedNumbers: [10, 31],
      allExcludedNumbers: [20, 44],
      sde1Exclusions: [44],
      droughtBreakStrictShortlistNumbers: [31, 33],
      droughtBreakEmpiricalHazardNumbers: [20, 31, 34],
      droughtBreakShortlistTop: 8,
      droughtBreakStrictThreshold: 6,
      strictDroughtQuotaMode: "advised",
      strictDroughtQuotaManualMin: 1,
      strictDroughtQuotaEffectiveMin: 2,
      strictDroughtQuotaEligibleNumbers: [31, 33, 34],
      strictDroughtQuotaAdviceShouldApply: true,
      strictDroughtQuotaAdviceRecommendedMin: 2,
      strictDroughtQuotaAdviceConfidence: "moderate",
      strictDroughtQuotaAdviceSource: "draw-ordinal",
      strictDroughtQuotaAdviceSourceLabel: "All D4 rows",
      strictDroughtQuotaAdviceReason: "All D4 rows: 25 no-lookahead trials, 1-3 hit rate 88.0% vs random 79.7% (8.3pp lift).",
      strictDroughtQuotaAdviceTraceLabel: "Strict drought quota advice: moderate · minimum 2 from current top 3 · All D4 rows",
      strictDroughtQuotaAdviceTrials: 25,
      strictDroughtQuotaAdviceAverageHits: 1.72,
      strictDroughtQuotaAdviceExpectedRandomAverageHits: 1.42,
      strictDroughtQuotaAdviceOneToThreeHitRate: 0.88,
      strictDroughtQuotaAdviceExpectedRandomOneToThreeHitRate: 0.797,
      strictDroughtQuotaAdviceOneToThreeLift: 0.083,
      strictDroughtQuotaAdviceZeroHitRate: 0.04,
      strictDroughtQuotaAdviceExpectedRandomZeroHitRate: 0.18,
      selectionInsightsSnapshot: {
        version: 1,
        enabled: true,
        selectedNumbers: [1, 2, 3],
        windowLabel: "Custom 13",
        windowDrawCount: 13,
        allDrawCount: 338,
        windowTopCompanionNumbers: [12, 14],
        allTopCompanionNumbers: [10, 12],
        predictedCompanionNumbers: [12, 10],
        predictedCompanions: [
          { number: 12, supportScore: 38.4, windowCount: 6, allCount: 82 },
        ],
      },
      favoritePanelIds: ["prediction-journal"],
    } as any;

    const entry = buildPredictionJournalEntry({
      id: "prediction-setup-1",
      now: "2026-06-24T10:30:00.000Z",
      latestDraw: draw("6/24/26", [1, 3, 5, 7, 9, 11], [13, 15]),
      targetKind: "nextDraw",
      inputs: { numbers: [20, 31, 44], notes: "Context matters." },
      setupSnapshot,
    });

    expect(entry.setupSnapshot).toEqual(setupSnapshot);
    expect(entry.setupSummary?.generation).toContain("Terminal shape quotas: 2+2+1+1+1+1");
    expect(entry.setupSummary?.generation).toContain("Terminal run / shape link: On; 2 matching real draws; each draw counted once; historical association only");
    setupSnapshot.terminalShapeLinkEvidence.rows[0].count = 9;
    expect(entry.setupSnapshot?.terminalShapeLinkEvidence?.rows[0].count).toBe(2);
    expect(entry.setupSummary?.generation).toContain("Exact terminal run rules: manual selection; allocation; real WFMQYH count shares; 2-3-4; maximal circular runs only");
    setupSnapshot.terminalRunEvidence.rows[0].count = 5;
    expect(entry.setupSnapshot?.terminalRunEvidence?.rows[0].count).toBe(2);
    expect(entry.setupSummary?.generation).toContain("Drought Evidence Governor: Manual · strict · 1 boosted");
    expect(entry.setupSummary?.generation).toContain("Monthly Bucket Transition Governor: Manual normal · applied normal · 2 boosted");
    expect(entry.provenance).toMatchObject({
      version: 1,
      selectedNumbers: [20, 31, 44],
      inclusionSources: {
        effectiveGenerationForced: [10, 31],
      },
      exclusionSources: {
        effectiveGeneration: [20, 44],
        sde1: [44],
      },
      droughtBreakShortlist: {
        scope: "mains+supps",
        strictThreshold: 6,
        shortlistTop: 8,
        strictDroughtShortlistNumbers: [31, 33],
        empiricalHazardShortlistNumbers: [20, 31, 34],
        selectedAnyShortlistNumbers: [20, 31],
        selectedOutsideShortlistNumbers: [44],
        selectedStrictDroughtNumbers: [31],
        selectedEmpiricalHazardNumbers: [20, 31],
        selectedBothNumbers: [31],
        anySelectedFromShortlist: true,
        allSelectedFromShortlist: false,
      },
      strictDroughtQuota: {
        mode: "advised",
        manualMin: 1,
        effectiveMin: 2,
        active: true,
        eligibleNumbers: [31, 33, 34],
        advice: {
          shouldApplyQuota: true,
          recommendedMinCount: 2,
          confidence: "moderate",
          source: "draw-ordinal",
          sourceLabel: "All D4 rows",
          trials: 25,
          oneToThreeHitRate: 0.88,
          expectedRandomOneToThreeHitRate: 0.797,
        },
      },
      selectionInsights: {
        enabled: true,
        selectedNumbers: [1, 2, 3],
        windowLabel: "Custom 13",
        windowDrawCount: 13,
        allDrawCount: 338,
        windowTopCompanionNumbers: [12, 14],
        allTopCompanionNumbers: [10, 12],
        predictedCompanionNumbers: [12, 10],
      },
    });
    expect(entry.provenance?.droughtBreakShortlist.classifications).toEqual([
      expect.objectContaining({ number: 20, category: "empirical-hazard", label: "Empirical hazard" }),
      expect.objectContaining({ number: 31, category: "strict-and-empirical", label: "Strict drought 6+ and empirical hazard" }),
      expect.objectContaining({ number: 44, category: "outside-shortlist", label: "Outside current drought-break shortlist" }),
    ]);
    expect(entry.setupSummary).toMatchObject({
      window: "WFMQYH Custom 13",
      oddEvenRatios: "5:3, 4:4",
      generation: expect.arrayContaining([
        "Numbers diagnostic influence: normal",
        "Strict drought quota: SDSR-advised min 2 (All D4 rows, 25 trials)",
        "Month-end carry-over: strong",
        "Use counts when constructing candidates: on",
        "Acceptance needs counts: 0x≥2 · 1x≥3 · 3x≥1",
        "Extra MiAN post-filter: hard exclude",
      ]),
      filters: expect.arrayContaining([
        "SDE1 on (1)",
        "HC3 off",
        "Sum filter: 120-220",
        "Previous +/- targets: 2",
      ]),
      selections: expect.arrayContaining([
        "User-selected strip: 3",
        "User exclusions: 1",
        "Hot/cold forced: 1",
        "Hot/cold excluded: 1",
        "Drought-break forced: 1",
        "Selection insights: predicted companions 12, 10",
      ]),
    });
  });

  it("builds a new prediction draft from the current app setup", () => {
    const draft = buildPredictionJournalDraftFromSetup({
      windowEnabled: true,
      windowMode: "Custom",
      customDrawCount: 13,
      selectedRatios: ["5:3"],
      useTrickyRule: false,
      knobs: { enableSDE1: true, enableHC3: false },
      userSelectedNumbers: [1, 2, 3],
      trendSelectedNumbers: [10],
      previousNeighbourConstraintNumbers: [12, 14],
      hotColdForcedNumbers: [20],
      droughtBreakSelectedNumbers: [31],
      selectedCarryOverBoostNumbers: [33, 34],
      excludedNumbers: [44],
      hotColdExcludedNumbers: [45],
      generationForcedNumbers: [10, 12, 14, 20, 31],
      generationExcludedNumbers: [44, 45],
      allExcludedNumbers: [44, 45],
      sde1Exclusions: [4, 6],
      droughtBreakStrictShortlistNumbers: [31, 33],
      droughtBreakEmpiricalHazardNumbers: [20, 31, 34],
      droughtBreakShortlistTop: 8,
      droughtBreakStrictThreshold: 6,
      strictDroughtQuotaMode: "advised",
      strictDroughtQuotaManualMin: 1,
      strictDroughtQuotaEffectiveMin: 2,
      strictDroughtQuotaEligibleNumbers: [31, 33, 34],
      strictDroughtQuotaAdviceShouldApply: true,
      strictDroughtQuotaAdviceRecommendedMin: 2,
      strictDroughtQuotaAdviceConfidence: "moderate",
      strictDroughtQuotaAdviceSource: "draw-ordinal",
      strictDroughtQuotaAdviceSourceLabel: "All D4 rows",
      strictDroughtQuotaAdviceReason: "All D4 rows: 25 no-lookahead trials, 1-3 hit rate 88.0% vs random 79.7% (8.3pp lift).",
      strictDroughtQuotaAdviceTraceLabel: "Strict drought quota advice: moderate · minimum 2 from current top 3 · All D4 rows",
      strictDroughtQuotaAdviceTrials: 25,
      strictDroughtQuotaAdviceAverageHits: 1.72,
      strictDroughtQuotaAdviceExpectedRandomAverageHits: 1.42,
      strictDroughtQuotaAdviceOneToThreeHitRate: 0.88,
      strictDroughtQuotaAdviceExpectedRandomOneToThreeHitRate: 0.797,
      strictDroughtQuotaAdviceOneToThreeLift: 0.083,
      strictDroughtQuotaAdviceZeroHitRate: 0.04,
      strictDroughtQuotaAdviceExpectedRandomZeroHitRate: 0.18,
      selectionInsightsSnapshot: {
        version: 1,
        enabled: true,
        selectedNumbers: [1, 2, 3],
        windowLabel: "Custom 13",
        windowDrawCount: 13,
        allDrawCount: 338,
        windowTopCompanionNumbers: [12, 14, 20],
        allTopCompanionNumbers: [10, 12, 31],
        predictedCompanionNumbers: [12, 10, 14],
        predictedCompanions: [
          { number: 12, supportScore: 38.4, windowCount: 6, allCount: 82 },
          { number: 10, supportScore: 35.1, windowCount: 4, allCount: 90 },
        ],
      },
      monthlyConstructiveEnabled: true,
      acceptanceNeedsEnabled: true,
      acceptanceNeedsCounts: {
        undrawn: 2,
        times1: 3,
        times2: 0,
        times3: 1,
        times4: 0,
        times5: 0,
        times6: 0,
        times7: 0,
        times8: 0,
      },
      scoringGenerationInfluence: "normal",
      selectedBoostEnabled: true,
      selectedBoostFactor: 4,
    } as any);

    expect(draft.targetKind).toBe("nextDraw");
    expect(draft.inputs.oddEvenRatio).toBe("5:3");
    expect(draft.inputs.numbers).toEqual([1, 2, 3, 10, 12, 14, 20, 31]);
    expect(draft.inputs.monthlyBuckets).toEqual({ undrawn: 2, times1: 3, times3: 1 });
    expect(draft.inputs.notes).toContain("New prediction draft created from the current app setup.");
    expect(draft.inputs.notes).toContain("Additional selected/forced numbers kept in this note only: 33, 34.");
    expect(draft.inputs.notes).toContain("SDE1: ON; exclusions 4, 6.");
    expect(draft.inputs.notes).toContain("HC3: OFF.");
    expect(draft.inputs.notes).toContain("Exclusion sources: user 44; hot/cold 45;");
    expect(draft.inputs.notes).toContain("Drought-break shortlist check: matched 20, 31; all selected from shortlist: no; Strict drought 6+: 31; Empirical hazard: 20, 31; outside shortlist: 1, 2, 3, 10, 12, 14.");
    expect(draft.inputs.notes).toContain("Strict drought quota watch: mode SDSR-advised; effective min 2; eligible 31, 33, 34; All D4 rows; trials 25; 1-3 hits 88.0% vs random 79.7%; confidence moderate; advice says apply quota.");
    expect(draft.inputs.notes).toContain("Selection Insights snapshot: anchors 1, 2, 3; window Custom 13 (13 draws) top companions 12, 14, 20; all-history (338 draws) top companions 10, 12, 31; Predicted companion shortlist 12, 10, 14; companion evidence is observe-only and not a calibrated probability.");
  });

  it("preserves DGA suggested supplementary roles when drafting from setup", () => {
    const draft = buildPredictionJournalDraftFromSetup({
      windowEnabled: true,
      windowMode: "H",
      customDrawCount: 13,
      selectedRatios: [],
      useTrickyRule: false,
      knobs: {},
      userSelectedNumbers: [1, 2, 3, 4, 5, 6, 7, 8],
      trendSelectedNumbers: [],
      previousNeighbourConstraintNumbers: [],
      hotColdForcedNumbers: [],
      droughtBreakSelectedNumbers: [],
      selectedCarryOverBoostNumbers: [],
      excludedNumbers: [],
      dgaSuggestedMainNumbers: [1, 2, 4, 6, 7, 8],
      dgaSuggestedSuppNumbers: [3, 5],
      dgaSuggestedSuppPair: [3, 5],
      dgaSuggestedSuppPairActiveCount: 1,
      dgaSuggestedSuppPairFullCount: 2,
      dgaSuggestedSuppPairActiveDrawCount: 13,
      dgaSuggestedSuppPairFullDrawCount: 344,
      dgaSuggestedSuppPairActiveGap: 4,
      dgaSuggestedSuppPairFullGap: 21,
      dgaSuppPairActiveCoverage: 3,
      dgaSuppPairFullCoverage: 8,
      dgaSuppPairTotalCoverage: 28,
    } as any);

    expect(draft.inputs.numbers).toEqual([1, 2, 4, 6, 7, 8, 3, 5]);
    expect(draft.inputs.oddEvenRatio).toBe("4:4");
    expect(draft.inputs.notes).toContain("DGA supplementary-role split copied: mains 1, 2, 4, 6, 7, 8; supps 3, 5.");
    expect(draft.inputs.notes).toContain("DGA supplementary-pair tie-break evidence: pair 3, 5; WFMQYH exact pair 1/13 · latest exact-pair gap 4; all-history exact pair 2/344 · latest exact-pair gap 21. Selected-8 pair coverage: WFMQYH 3/28, all-history 8/28. This is diagnostic evidence, not a probability.");
  });

  it("scores saved DGA Auto supps against the first target draw supplementary pair", () => {
    const setupSnapshot = {
      windowEnabled: true,
      windowMode: "H",
      customDrawCount: 13,
      selectedRatios: [],
      knobs: {},
      userSelectedNumbers: [1, 2, 3, 4, 5, 6, 7, 8],
      dgaSuggestedMainNumbers: [1, 2, 4, 6, 7, 8],
      dgaSuggestedSuppNumbers: [3, 5],
      dgaSuggestedSuppPair: [3, 5],
      dgaSuggestedSuppPairActiveCount: 1,
      dgaSuggestedSuppPairFullCount: 2,
      dgaSuggestedSuppPairActiveDrawCount: 13,
      dgaSuggestedSuppPairFullDrawCount: 344,
      dgaSuppPairActiveCoverage: 3,
      dgaSuppPairFullCoverage: 8,
      dgaSuppPairTotalCoverage: 28,
    } as any;
    const history = [
      draw("6/24/26", [10, 11, 12, 13, 14, 15], [16, 17]),
      draw("6/26/26", [1, 7, 12, 14, 22, 34], [3, 45]),
    ];
    const entry = buildPredictionJournalEntry({
      id: "prediction-dga-auto-supp",
      now: "2026-06-24T10:30:00.000Z",
      latestDraw: history[0],
      targetKind: "nextDraw",
      inputs: { numbers: [1, 2, 4, 6, 7, 8, 3, 5] },
      setupSnapshot,
      reviewStatus: "reviewedByUser",
    });

    const scored = scorePredictionJournalEntry(entry, history);
    const dgaScore = scored.scores.find((score) => score.key === "dgaAutoSupps");

    expect(entry.provenance?.dgaAutoSupps).toMatchObject({
      suppNumbers: [3, 5],
      mainNumbers: [1, 2, 4, 6, 7, 8],
      activePairCoverage: 3,
      totalPairCoverage: 28,
    });
    expect(dgaScore).toMatchObject({
      label: "DGA Auto supps",
      predicted: "3, 5",
      actual: "3, 45",
      result: "partial",
      hitCount: 1,
      predictedCount: 2,
      actualCount: 2,
    });
    expect(dgaScore?.detail).toContain("1/2 Auto-suggested supp matched");
  });

  it("freezes Neighbour Atlas evidence and replays it as a neutral first-draw audit", () => {
    const setupSnapshot = {
      windowEnabled: true,
      windowMode: "Custom",
      customDrawCount: 13,
      selectedRatios: [],
      knobs: {},
      userSelectedNumbers: [3, 12],
      neighbourAtlasEvidence: {
        version: 1,
        observeOnly: true,
        historySource: "baseline",
        historySourceLabel: "Baseline history",
        scope: "mains-plus-supps",
        lookbackDraws: 1,
        transitionCount: 30,
        validDraws: 31,
        excludedTargetDraws: 0,
        excludedTargetMonthLabels: [],
        targetDrawOrdinal: 8,
        overall: { averageUniqueHits: 3, averageExpectedUniqueHits: 2.8, averageDirectionalHits: 3.2, lift: 1.071 },
        composition: { oddLift: 1, evenLift: 1.1, oneDigitLift: 0.9, twoDigitLift: 1.1 },
        ordinalEvidence: {
          drawOrdinal: 8,
          label: "D8",
          trials: 3,
          sampleQuality: "Thin",
          averageUniqueHits: 3,
          averageExpectedUniqueHits: 2.8,
          lift: 1.071,
          atLeastOneRate: 1,
          atLeastThreeRate: 0.67,
          atLeastFourRate: 0.33,
          topPattern: "1/1/1/0",
          topPatternCount: 1,
        },
        currentCloud: {
          sourceDateLabel: "6/24/26",
          sourceNumbers: [10, 11, 12, 13, 14, 15, 16, 17],
          targetNumbers: [3, 12, 45],
          ambiguousTargetNumbers: [],
          targetCount: 3,
          oddTargetCount: 2,
          evenTargetCount: 1,
          oneDigitTargetCount: 1,
          twoDigitTargetCount: 2,
          numbers: [
            { number: 3, directions: ["-1"], ambiguous: false },
            { number: 12, directions: ["+1"], ambiguous: false },
            { number: 45, directions: ["+2"], ambiguous: false },
          ],
        },
        warnings: ["Thin evidence"],
      },
    } as any;
    const history = [
      draw("6/24/26", [10, 11, 12, 13, 14, 15], [16, 17]),
      draw("6/26/26", [1, 7, 12, 14, 22, 34], [3, 45]),
    ];
    const entry = buildPredictionJournalEntry({
      id: "prediction-neighbour-atlas",
      now: "2026-06-24T10:30:00.000Z",
      latestDraw: history[0],
      targetKind: "nextDraw",
      inputs: { numbers: [3, 12] },
      setupSnapshot,
      reviewStatus: "reviewedByUser",
    });
    const scored = scorePredictionJournalEntry(entry, history);
    const atlasScore = scored.scores.find((score) => score.key === "neighbourAtlasReplay");

    expect(entry.provenance?.neighbourAtlas?.selectedTargetNumbers).toEqual([3, 12]);
    expect(atlasScore).toMatchObject({
      label: "Neighbour Atlas replay",
      predicted: "3, 12, 45",
      actual: "1, 3, 7, 12, 14, 22, 34, 45",
      result: "recorded",
      hitCount: 3,
      predictedCount: 3,
      actualCount: 8,
    });
    expect(atlasScore?.detail).toContain("observe-only audit; not scored as a predictive hit or miss");
  });

  it("distinguishes Monthly Draws Summary construction from the extra MiAN post-filter", () => {
    const setupSnapshot = {
      windowEnabled: true,
      windowMode: "Custom",
      customDrawCount: 13,
      selectedRatios: [],
      knobs: {},
      scoringGenerationInfluence: "off",
      monthEndCarryOverBiasEnabled: false,
      monthlyConstructiveEnabled: true,
      acceptanceNeedsEnabled: false,
      acceptanceNeedsCounts: {
        undrawn: 2,
        times1: 1,
        times2: 0,
        times3: 0,
        times4: 0,
        times5: 0,
        times6: 0,
        times7: 0,
        times8: 0,
      },
    } as any;

    const entry = buildPredictionJournalEntry({
      id: "prediction-setup-constructive-only",
      now: "2026-06-24T10:30:00.000Z",
      latestDraw: draw("6/24/26", [1, 3, 5, 7, 9, 11], [13, 15]),
      targetKind: "nextDraw",
      inputs: { notes: "Use counts only." },
      setupSnapshot,
    });

    expect(entry.setupSummary?.generation).toEqual(expect.arrayContaining([
      "Use counts when constructing candidates: on",
      "Acceptance needs counts: 0x≥2 · 1x≥1",
      "Extra MiAN post-filter: off",
    ]));
    expect(entry.setupSummary?.generation).not.toContain("MiAN filter: off");
  });

  it("persists journal entries locally without treating malformed storage as real entries", () => {
    const entry = buildPredictionJournalEntry({
      id: "prediction-4",
      now: "2026-06-24T10:30:00.000Z",
      latestDraw: draw("6/24/26", [1, 3, 5, 7, 9, 11], [13, 15]),
      targetKind: "nextDraw",
      inputs: { notes: "Ratio only this time." },
    });

    savePredictionJournalEntries([entry]);
    expect(loadPredictionJournalEntries()).toEqual([entry]);

    window.localStorage.setItem("windfall:prediction-journal:v1", "not-json");
    expect(loadPredictionJournalEntries()).toEqual([]);
  });

  it("backs up origin metadata and safely merges imported journal entries", () => {
    const existing = buildPredictionJournalEntry({
      id: "prediction-backup-existing",
      now: "2026-06-24T10:30:00.000Z",
      latestDraw: draw("6/24/26", [1, 3, 5, 7, 9, 11], [13, 15]),
      targetKind: "nextDraw",
      inputs: { notes: "Original entry." },
    });
    const updated = buildPredictionJournalEntry({
      previousEntry: existing,
      now: "2026-06-24T11:00:00.000Z",
      latestDraw: draw("6/24/26", [1, 3, 5, 7, 9, 11], [13, 15]),
      targetKind: "nextDraw",
      inputs: { notes: "Updated entry." },
    });
    const added = buildPredictionJournalEntry({
      id: "prediction-backup-added",
      now: "2026-06-24T11:05:00.000Z",
      latestDraw: draw("6/24/26", [1, 3, 5, 7, 9, 11], [13, 15]),
      targetKind: "nextDraw",
      inputs: { notes: "Imported entry." },
    });

    const backup = serializePredictionJournalBackup([updated, added], {
      exportedAt: "2026-06-24T12:00:00.000Z",
      sourceOrigin: "http://localhost:5173",
    });
    const parsed = parsePredictionJournalBackup(backup);

    expect(parsed).toMatchObject({
      sourceOrigin: "http://localhost:5173",
      exportedAt: "2026-06-24T12:00:00.000Z",
      rejectedCount: 0,
      legacyArray: false,
    });
    expect(parsed.entries.map((entry) => entry.id)).toEqual([
      "prediction-backup-existing",
      "prediction-backup-added",
    ]);

    const merged = mergePredictionJournalEntries([existing], parsed.entries);
    expect(merged).toMatchObject({ addedCount: 1, updatedCount: 1, unchangedCount: 0 });
    expect(merged.entries.find((entry) => entry.id === existing.id)?.inputs.notes).toBe("Updated entry.");
  });

  it("accepts legacy raw-array exports and reports malformed imported rows", () => {
    const entry = buildPredictionJournalEntry({
      id: "prediction-backup-legacy",
      now: "2026-06-24T10:30:00.000Z",
      latestDraw: draw("6/24/26", [1, 3, 5, 7, 9, 11], [13, 15]),
      targetKind: "nextDraw",
      inputs: { notes: "Legacy export." },
    });

    const parsed = parsePredictionJournalBackup(JSON.stringify([entry, { id: "broken" }]));

    expect(parsed.legacyArray).toBe(true);
    expect(parsed.entries).toHaveLength(1);
    expect(parsed.rejectedCount).toBe(1);
    expect(() => parsePredictionJournalBackup("not-json")).toThrow("not valid JSON");
  });

  it("normalizes older saved entries as not reviewed when loading", () => {
    const legacyEntry = {
      id: "prediction-legacy",
      createdAt: "2026-06-24T10:30:00.000Z",
      updatedAt: "2026-06-24T10:30:00.000Z",
      revision: 1,
      anchorLatestDrawDate: "6/24/26",
      anchorDrawFingerprint: "6/24/26|main:1,3,5,7,9,11|supp:13,15",
      targetKind: "nextDraw",
      inputs: { notes: "Older saved shape." },
    };

    window.localStorage.setItem("windfall:prediction-journal:v1", JSON.stringify([legacyEntry]));

    expect(loadPredictionJournalEntries()).toMatchObject([
      {
        id: "prediction-legacy",
        reviewStatus: "notReviewed",
        reviewedAt: undefined,
        archivedAt: undefined,
      },
    ]);
  });
});
