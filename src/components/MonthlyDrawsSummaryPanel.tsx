import React, { useEffect, useMemo, useRef, useState } from "react";
import RwR45OutputSummary from "./RwR45OutputSummary";
import { HigButton, HigField, InfoHelp } from "./shared/HigControls";

import type { Draw } from "../types";

export const MONTHLY_DRAWS_STAGE_IDM_TARGET_ID = "monthly-draws-summary-stage-idm";
import {
  analyzeStageMatchAcceptancePlaybook,
  analyzeMonthlyDrawSummary,
  analyzeStageIdealDrawModel,
  bucketLabelForTimes,
  MONTHLY_BUCKET_KEYS,
  monthlyFrequencyConstraintsFromSelections,
  numbersFromMonthlySelections,
  projectMonthlyBucketCounts,
  pruneMonthlySelections,
  resolveMonthlyStageDrawContext,
  sampleMonthlyNumbers,
  type AppliedBucketMixTarget,
  type AvgBucketEntry,
  type MonthlyBucketKey,
  type MonthlyBucketSelections,
  type MonthlyBucketSets,
  type MonthlyConstraintPayload,
  type MonthlyDrawMonthRow,
  type MonthlyDrawSummary,
  type MonthlyFrequencyConstraints,
  type MonthlyFrequencyCount,
  type MonthlyIdealDrawState,
  type StageMatchAcceptancePlaybookRow,
  type StageIdealDrawState,
} from "../lib/monthlyDrawSummary";
import {
  formatUserExclusionReminder,
  normalizeUserExclusionLocks,
} from "../lib/userExclusionLocks";
import { MONTHLY_SELECTION_CEILING } from "../lib/monthlyDrawSummary";
import {
  selectStageMatchedMixes,
  type BucketMixBatchMix,
  type BucketMixBatchRequest,
} from "../lib/bucketMixBatchGeneration";
import {
  analyzeMonthlyBucketMixCombinatorics,
  formatBigInt,
  formatBucketMixCounts,
  getLatestDrawBucketOriginMix,
  sortMonthlyBucketMixRows,
  type MonthlyBucketMixCombinatoricsRow,
  type MonthlyBucketMixCounts,
  type MonthlyBucketMixSortDirection,
  type MonthlyBucketMixSortKey,
} from "../lib/monthlyBucketMixCombinatorics";
import {
  analyzeMonthlyBucketMixReplay,
  type BucketMixReplayRow,
  type BucketMixReplayScope,
} from "../lib/monthlyBucketMixReplay";
import type { Sde1Hc3ContextAdvice } from "../lib/sde1Hc3ContextAdvice";
import type { PreviousNeighbourAtlasEvidenceSnapshot } from "../lib/previousNeighbourAtlasEvidence";
import type { MonthlyBucketTransitionGovernorProfile } from "../lib/monthlyBucketTransitionGovernor";
import { MonthlyTransitionInfluenceSummary } from "./MonthlyTransitionInfluenceSummary";

export type {
  AvgBucketEntry,
  MonthlyBucketSelections,
  MonthlyBucketSets,
  MonthlyConstraintPayload,
  MonthlyFrequencyConstraints,
  AppliedBucketMixTarget,
  MonthlyIdealDrawState,
  StageIdealDrawState,
} from "../lib/monthlyDrawSummary";

interface MonthlyDrawsSummaryPanelProps {
  rwR45Composition?: import("../lib/generatedComposition").GeneratedCompositionSnapshot | null;
  history: Draw[];
  today?: Date;
  onConstraintsChange?: (payload: MonthlyConstraintPayload | null) => void;
  onUseSelectedNumbers?: (numbers: number[]) => void;
  constructiveFillEnabled?: boolean;
  onConstructiveFillChange?: (enabled: boolean) => void;
  /** Runs every Stage-path matching bucket mix and appends the candidates downstream. */
  onBatchGenerateBucketMixes?: (request: BucketMixBatchRequest) => void;
  bucketMixBatchRunning?: boolean;
  bucketMixBatchMessage?: string;
  /** Mixes finished so far while a batch is running. */
  bucketMixBatchProgress?: { completed: number; total: number } | null;
  onBucketInfoChange?: (info: { labels: Record<number, string> }) => void;
  onBucketSetsChange?: (buckets: MonthlyBucketSets) => void;
  onAvgBucketsChange?: (avgBuckets: AvgBucketEntry[]) => void;
  onIdealDrawStateChange?: (state: MonthlyIdealDrawState | null) => void;
  onStageIdealDrawStateChange?: (state: StageIdealDrawState | null) => void;
  /**
   * Stage IDM's expected month length, owned by App so Reset setup can clear it and a
   * preset can carry it. "none" switches Stage IDM off: the panel then publishes no state,
   * so nothing downstream receives target bucket counts from it.
   */
  stageExpectedDrawCount?: StageExpectedDrawCount;
  onStageExpectedDrawCountChange?: (value: StageExpectedDrawCount) => void;
  onAppliedBucketMixTargetChange?: (target: AppliedBucketMixTarget | null) => void;
  onSimulateNumbers?: (numbers: number[]) => void;
  excludedNumbers?: number[];
  sde1Hc3Advice?: Sde1Hc3ContextAdvice | null;
  neighbourAtlasEvidence?: PreviousNeighbourAtlasEvidenceSnapshot | null;
  monthlyTransitionInfluenceProfile?: MonthlyBucketTransitionGovernorProfile | null;
  monthlyTransitionBypassed?: boolean;
  onEditMonthlyTransitionInfluence?: () => void;
}

type DrawLimit = number | "all";
type SelectedByBucket = MonthlyBucketSelections;

const emptySelections = (): SelectedByBucket => ({
  undrawn: [],
  times1: [],
  times2: [],
  times3: [],
  times4: [],
  times5: [],
  times6: [],
  times7: [],
  times8: [],
});

const numberListSignature = (numbers: readonly number[]): string => numbers.join(",");

const bucketSetsSignature = (sets: MonthlyBucketSets): string => (
  MONTHLY_BUCKET_KEYS
    .map((key) => `${key}:${Array.from(sets[key]).sort((a, b) => a - b).join(",")}`)
    .join("|")
);

const bucketLabelsSignature = (labels: Record<number, string>): string => (
  Object.entries(labels)
    .sort(([left], [right]) => Number(left) - Number(right))
    .map(([number, label]) => `${number}:${label}`)
    .join("|")
);

const avgBucketsSignature = (rows: AvgBucketEntry[]): string => (
  rows.map((row) => `${row.times}:${row.avg}`).join("|")
);

const monthlySelectionsSignature = (selections: MonthlyBucketSelections): string => (
  MONTHLY_BUCKET_KEYS
    .map((key) => `${key}:${selections[key].join(",")}`)
    .join("|")
);

const monthlyConstraintPayloadSignature = (payload: MonthlyConstraintPayload | null): string => (
  payload
    ? [
      MONTHLY_BUCKET_KEYS.map((key) => `${key}:${payload.constraints[key]}`).join("|"),
      bucketSetsSignature(payload.buckets),
      monthlySelectionsSignature(payload.selectedNumbersByBucket ?? emptySelections()),
      payload.selectedNumberBiasEnabled ? "bias-on" : "bias-off",
    ].join("::")
    : "null"
);

const adviceToneStyles: Record<Sde1Hc3ContextAdvice["tone"], React.CSSProperties> = {
  strong: { background: "#f0fdf4", borderColor: "#86efac", color: "#166534" },
  moderate: { background: "#eff6ff", borderColor: "#bfdbfe", color: "#155a8a" },
  neutral: { background: "#f8fafc", borderColor: "#dbe3ec", color: "#334155" },
  caution: { background: "#fff7ed", borderColor: "#fed7aa", color: "#9a3412" },
  insufficient: { background: "#f8fafc", borderColor: "#dbe3ec", color: "#334155" },
};

const monthlyIdealDrawStateSignature = (state: MonthlyIdealDrawState | null): string => (
  state
    ? [
      state.effectiveMonthLabel,
      state.effectiveMonthIsSynthetic ? "synthetic" : "observed",
      numberListSignature(state.targetDistribution),
      numberListSignature(state.idealDrawBucketCounts),
      bucketSetsSignature(state.bucketSets),
    ].join("::")
    : "null"
);

/**
 * Stage IDM's expected month length. "none" is the shipped default and means Stage IDM is
 * off: the panel publishes no state, so nothing downstream takes target bucket counts from
 * it. "auto" lets it infer the month's length; a number pins it.
 */
export type StageExpectedDrawCount = number | "auto" | "none";

export const STAGE_EXPECTED_DRAW_COUNT_DEFAULT: StageExpectedDrawCount = "none";

export const normalizeStageExpectedDrawCount = (value: unknown): StageExpectedDrawCount => {
  if (value === "auto") return "auto";
  if (typeof value === "number" && Number.isInteger(value) && value > 0) return value;
  return "none";
};

const stageIdealDrawStateSignature = (state: StageIdealDrawState | null): string => (
  state
    ? [
      state.workingMonthLabel,
      state.expectedDrawCount,
      state.targetStageDrawCount,
      state.completedDrawCount,
      state.comparableMonthCount,
      state.expectedDrawCountSource,
      numberListSignature(state.currentDistribution),
      numberListSignature(state.targetDistribution),
      numberListSignature(state.idealDrawBucketCounts),
      state.warnings.join("|"),
      bucketSetsSignature(state.bucketSets),
    ].join("::")
    : "null"
);

const stageMatchPlaybookSignature = (rows: readonly StageMatchAcceptancePlaybookRow[] | null | undefined): string => (
  rows?.length
    ? rows
      .map((row) => [
        row.targetUndrawnCount,
        row.historicalMonthLabel,
        row.variantRank,
        row.scoreAfter,
        numberListSignature(row.acceptanceNeedsBucketCounts),
        numberListSignature(row.projectedDistribution),
      ].join(":"))
      .join("|")
    : "null"
);

const stageMatchRowKey = (row: StageMatchAcceptancePlaybookRow): string => (
  `${row.targetUndrawnCount}-${row.historicalMonthLabel}-${row.variantRank}`
);

const bucketMixCountsSignature = (counts: Record<MonthlyBucketKey, number>): string => (
  MONTHLY_BUCKET_KEYS.map((key) => counts[key] ?? 0).join("|")
);

const monthlyFrequencyConstraintsFromBucketMixCounts = (
  counts: Record<MonthlyBucketKey, number>,
): MonthlyFrequencyConstraints => (
  MONTHLY_BUCKET_KEYS.reduce<MonthlyFrequencyConstraints>((acc, key) => {
    const value = Number(counts[key] ?? 0);
    acc[key] = Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
    return acc;
  }, {
    undrawn: 0,
    times1: 0,
    times2: 0,
    times3: 0,
    times4: 0,
    times5: 0,
    times6: 0,
    times7: 0,
    times8: 0,
  })
);

const appliedBucketMixTargetSignature = (target: AppliedBucketMixTarget | null): string => (
  target
    ? [
      target.source,
      target.workingMonthLabel,
      target.expectedDrawCount,
      target.targetStageDrawCount,
      target.label,
      bucketMixCountsSignature(target.counts),
    ].join("::")
    : "null"
);

const bucketMeta: { key: MonthlyBucketKey; times: number; label: string }[] = MONTHLY_BUCKET_KEYS.map((key, index) => ({
  key,
  times: index,
  label: bucketLabelForTimes(index),
}));

const colorForTimes = (times: number): string => {
  const palette: Record<number, string> = {
    0: "#64748b",
    1: "#2563eb",
    2: "#16a34a",
    3: "#0891b2",
    4: "#ca8a04",
    5: "#ea580c",
    6: "#dc2626",
    7: "#be123c",
    8: "#7c3aed",
  };
  return palette[Math.min(Math.max(0, times), 8)] ?? "#334155";
};

const softColorForTimes = (times: number): string => {
  const palette: Record<number, string> = {
    0: "#f1f5f9",
    1: "#eff6ff",
    2: "#f0fdf4",
    3: "#ecfeff",
    4: "#fefce8",
    5: "#fff7ed",
    6: "#fef2f2",
    7: "#fff1f2",
    8: "#f5f3ff",
  };
  return palette[Math.min(Math.max(0, times), 8)] ?? "#f8fafc";
};

const textOnColorForTimes = (times: number): string => (
  times >= 2 && times <= 5 ? "#0f172a" : "#fff"
);

const panelStyle: React.CSSProperties = {
  width: "100%",
  maxWidth: "100%",
  display: "flex",
  flexDirection: "column",
  gap: 12,
};

const toolbarStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
  gap: 8,
  alignItems: "end",
};

const sectionStyle: React.CSSProperties = {
  border: "1px solid #e2e8f0",
  borderRadius: 8,
  background: "#fff",
  padding: 10,
};

const statGridStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
  gap: 8,
};

const controlLabelStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 4,
  fontSize: 12,
  color: "#475569",
  fontWeight: 700,
};

const selectStyle: React.CSSProperties = {
  minHeight: 34,
  border: "1px solid #cbd5e1",
  borderRadius: 6,
  background: "#fff",
  color: "#0f172a",
  padding: "5px 8px",
  fontSize: 13,
};

const bucketMixButtonStyle: React.CSSProperties = {
  minWidth: 80,
  height: 32,
  boxSizing: "border-box",
  whiteSpace: "nowrap",
  letterSpacing: 0,
};

const appliedBucketMixButtonStyle: React.CSSProperties = {
  ...bucketMixButtonStyle,
  borderColor: "#166534",
  background: "#15803d",
  color: "#fff",
};

const thStyle: React.CSSProperties = {
  textAlign: "left",
  padding: "7px 8px",
  borderBottom: "1px solid #dbe3ef",
  color: "#334155",
  fontSize: 12,
  whiteSpace: "nowrap",
};

const tdStyle: React.CSSProperties = {
  padding: "7px 8px",
  borderBottom: "1px solid #edf2f7",
  verticalAlign: "top",
  fontSize: 12,
  color: "#1e293b",
};

const undrawnInMonthCellStyle: React.CSSProperties = {
  ...tdStyle,
  textAlign: "center",
  verticalAlign: "middle",
};

const undrawnInMonthBadgeStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  minWidth: 34,
  height: 34,
  padding: "0 8px",
  borderRadius: 999,
  border: "2px solid #0f172a",
  background: "#fff",
  color: "#0f172a",
  fontWeight: 900,
  lineHeight: 1,
  fontVariantNumeric: "tabular-nums",
  boxSizing: "border-box",
};

const sameSelections = (a: SelectedByBucket, b: SelectedByBucket): boolean => (
  MONTHLY_BUCKET_KEYS.every((key) => (
    a[key].length === b[key].length && a[key].every((value, index) => value === b[key][index])
  ))
);

const formatSigned = (value: number): string => (value > 0 ? `+${value}` : String(value));

const formatDecimal = (value: number): string => (
  Number.isInteger(value) ? String(value) : value.toFixed(1)
);

const formatSharePercent = (share: number): string => {
  if (!Number.isFinite(share) || share <= 0) return "0%";
  const percent = share * 100;
  if (percent < 0.01) return "<0.01%";
  if (percent < 1) return `${percent.toFixed(2)}%`;
  return `${percent.toFixed(1)}%`;
};

const formatSignedPercentPoints = (value: number): string => {
  if (!Number.isFinite(value) || value === 0) return "0.0pp";
  const points = value * 100;
  return `${points > 0 ? "+" : ""}${points.toFixed(1)}pp`;
};

const formatAtlasLift = (value: number | null): string => (
  value === null || !Number.isFinite(value) ? "n/a" : `x${value.toFixed(2)}`
);

const formatReplayPValue = (value: number | null): string => {
  if (value === null || !Number.isFinite(value)) return "n/a";
  if (value < 0.001) return "<0.001";
  return value.toFixed(3);
};

const replayConfidenceLabel = (row: BucketMixReplayRow): string => {
  if (row.confidence === "fixed") return "fixed";
  if (row.confidence === "thin") return "thin";
  if (row.confidence === "watch") return "watch";
  return "usable";
};

const replayConfidenceColor = (row: BucketMixReplayRow): string => {
  if (row.confidence === "fixed") return "#64748b";
  if (row.confidence === "thin") return "#92400e";
  if (row.confidence === "watch") return "#155a8a";
  return "#166534";
};

const compareBigInt = (left: bigint, right: bigint): number => (
  left === right ? 0 : left > right ? 1 : -1
);

const bucketMixRowMatchesCounts = (
  row: MonthlyBucketMixCombinatoricsRow,
  counts: Record<MonthlyBucketKey, number> | null | undefined,
): boolean => (
  !!counts && MONTHLY_BUCKET_KEYS.every((key) => row.counts[key] === counts[key])
);

const formatCompactBucketMixCounts = (counts: Record<MonthlyBucketKey, number>): string => {
  const activeKeys = MONTHLY_BUCKET_KEYS.filter((key) => counts[key] > 0);
  return formatBucketMixCounts(counts as MonthlyBucketMixCounts, activeKeys.length ? activeKeys : MONTHLY_BUCKET_KEYS);
};

const StatCard: React.FC<{ label: string; value: string; detail?: string; tone?: "neutral" | "good" | "warn" | "bad" }> = ({
  label,
  value,
  detail,
  tone = "neutral",
}) => {
  const tones: Record<typeof tone, { border: string; background: string; color: string }> = {
    neutral: { border: "#dbe3ef", background: "#f8fafc", color: "#0f172a" },
    good: { border: "#bbf7d0", background: "#f0fdf4", color: "#166534" },
    warn: { border: "#fde68a", background: "#fffbeb", color: "#92400e" },
    bad: { border: "#fecaca", background: "#fef2f2", color: "#991b1b" },
  };
  const palette = tones[tone];
  return (
    <div style={{ border: `1px solid ${palette.border}`, background: palette.background, borderRadius: 8, padding: 10, minWidth: 0 }}>
      <div style={{ fontSize: 11, color: "#64748b", fontWeight: 700, textTransform: "uppercase" }}>{label}</div>
      <div style={{ fontSize: 20, lineHeight: 1.2, color: palette.color, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{value}</div>
      {detail && <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>{detail}</div>}
    </div>
  );
};

const BucketChip: React.FC<{ times: number; value: string | number; muted?: boolean; title?: string }> = ({
  times,
  value,
  muted = false,
  title,
}) => (
  <span
    title={title}
    style={{
      display: "inline-flex",
      alignItems: "center",
      gap: 5,
      minHeight: 24,
      borderRadius: 6,
      padding: "2px 7px",
      background: muted ? "#f1f5f9" : colorForTimes(times),
      color: muted ? "#64748b" : "#fff",
      fontWeight: 800,
      fontSize: 12,
      fontVariantNumeric: "tabular-nums",
      opacity: muted ? 0.8 : 1,
    }}
  >
    <span>{bucketLabelForTimes(times)}</span>
    <span style={{ color: muted ? "#334155" : "#f8fafc" }}>{value}</span>
  </span>
);

const NumberPills: React.FC<{
  numbers: number[];
  selected?: number[];
  excludedNumbers?: readonly number[];
  bucketTimes?: number;
  bucketLabel?: string;
  onToggle?: (n: number) => void;
}> = ({
  numbers,
  selected = [],
  excludedNumbers = [],
  bucketTimes,
  bucketLabel,
  onToggle,
}) => {
  if (!numbers.length) return <span style={{ color: "#94a3b8" }}>none</span>;
  const selectedSet = new Set(selected);
  const excludedSet = new Set(excludedNumbers);
  const hasBucketTone = typeof bucketTimes === "number";
  const bucketColor = hasBucketTone ? colorForTimes(bucketTimes) : "#2563eb";
  const bucketSoftColor = hasBucketTone ? softColorForTimes(bucketTimes) : "#dbeafe";
  const activeTextColor = hasBucketTone ? textOnColorForTimes(bucketTimes) : "#fff";
  const bucketTitleSuffix = bucketLabel ? `, ${bucketLabel} bucket` : "";
  const bucketTitleText = bucketLabel ? `${bucketLabel} bucket` : undefined;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
      {numbers.map((n) => {
        const isUserExcluded = excludedSet.has(n);
        const active = !isUserExcluded && selectedSet.has(n);
        if (!onToggle) {
          return (
            <span
              key={n}
              style={{
                display: "inline-flex",
                justifyContent: "center",
                alignItems: "center",
                width: 28,
                height: 24,
                borderRadius: 6,
                background: hasBucketTone ? bucketSoftColor : "#f8fafc",
                border: hasBucketTone ? `1px solid ${bucketColor}` : "1px solid #e2e8f0",
                color: hasBucketTone ? bucketColor : "#0f172a",
                fontWeight: 800,
                fontVariantNumeric: "tabular-nums",
              }}
              title={bucketTitleText ? `${n} · ${bucketTitleText}` : undefined}
              data-monthly-bucket-times={hasBucketTone ? bucketTimes : undefined}
            >
              {n}
            </span>
          );
        }

        return (
          <button
            key={n}
            type="button"
            onClick={() => onToggle(n)}
            disabled={isUserExcluded}
            style={{
              width: 34,
              height: 30,
              borderRadius: 6,
              border: active ? `2px solid ${bucketColor}` : isUserExcluded ? "1px solid #cbd5e1" : hasBucketTone ? `1px solid ${bucketColor}` : "1px solid #cbd5e1",
              background: active ? bucketColor : isUserExcluded ? "#f1f5f9" : bucketSoftColor,
              color: active ? activeTextColor : isUserExcluded ? "#94a3b8" : hasBucketTone ? bucketColor : "#0f172a",
              fontWeight: 800,
              cursor: isUserExcluded ? "not-allowed" : "pointer",
              fontVariantNumeric: "tabular-nums",
              boxShadow: active ? `0 0 0 2px ${bucketSoftColor}` : "none",
            }}
            aria-pressed={active}
            aria-label={isUserExcluded ? `Number ${n} is unavailable because it is excluded${bucketTitleSuffix}` : `${active ? "Remove" : "Select"} ${n}${bucketTitleSuffix}`}
            title={isUserExcluded ? `Clear the active exclusion or turn off the rule before selecting ${n}${bucketTitleSuffix}.` : `${active ? "Remove" : "Select"} ${n}${bucketTitleSuffix}`}
            data-user-excluded={isUserExcluded ? "true" : undefined}
            data-monthly-bucket-times={hasBucketTone ? bucketTimes : undefined}
          >
            {n}
          </button>
        );
      })}
    </div>
  );
};

const MonthNumbers: React.FC<{ row: MonthlyDrawMonthRow }> = ({ row }) => {
  if (!row.numbers.length) return <span style={{ color: "#94a3b8" }}>none</span>;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
      {row.numbers.map(({ n, c }) => (
        <span
          key={n}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 3,
            minWidth: 30,
            height: 24,
            borderRadius: 6,
            padding: "0 6px",
            border: "1px solid #e2e8f0",
            background: "#fff",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          <strong>{n}</strong>
          {c > 1 && <span style={{ color: "#64748b" }}>x{c}</span>}
        </span>
      ))}
    </div>
  );
};

const FrequencyChips: React.FC<{ counts: MonthlyFrequencyCount[]; includeZero?: number }> = ({ counts, includeZero }) => (
  <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
    {typeof includeZero === "number" && includeZero > 0 && <BucketChip times={0} value={includeZero} />}
    {counts.map(({ times, count }) => (
      <BucketChip key={times} times={times} value={count} />
    ))}
  </div>
);

const BucketCountChips: React.FC<{ counts: readonly number[]; includeZeroCounts?: boolean }> = ({
  counts,
  includeZeroCounts = false,
}) => {
  const visible = counts
    .map((count, times) => ({ times, count }))
    .filter(({ count }) => includeZeroCounts || count > 0);
  if (!visible.length) return <span style={{ color: "#94a3b8" }}>none</span>;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
      {visible.map(({ times, count }) => (
        <BucketChip key={times} times={times} value={count} muted={count === 0} />
      ))}
    </div>
  );
};

const TargetGrid: React.FC<{ summary: MonthlyDrawSummary }> = ({ summary }) => (
  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(112px, 1fr))", gap: 6 }}>
    {summary.bucketTargets.map((bucket) => {
      const deltaColor = bucket.neededDelta > 0 ? "#2563eb" : bucket.neededDelta < 0 ? "#dc2626" : "#16a34a";
      const ideal = summary.idealDraw?.bucketCounts.find((entry) => entry.times === bucket.times)?.count ?? 0;
      return (
        <div key={bucket.times} style={{ border: "1px solid #e2e8f0", borderRadius: 8, padding: 8, background: "#f8fafc" }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 6, alignItems: "center" }}>
            <span style={{ fontWeight: 800, color: colorForTimes(bucket.times) }}>{bucketLabelForTimes(bucket.times)}</span>
            <span style={{ color: deltaColor, fontWeight: 900, fontVariantNumeric: "tabular-nums" }}>{formatSigned(bucket.neededDelta)}</span>
          </div>
          <div style={{ marginTop: 5, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4, fontSize: 11, color: "#64748b" }}>
            <span>Now</span>
            <strong style={{ color: "#0f172a", textAlign: "right" }}>{bucket.currentCount}</strong>
            <span>Target</span>
            <strong style={{ color: "#0f172a", textAlign: "right" }}>{bucket.targetCount}</strong>
            <span>Median</span>
            <strong style={{ color: "#0f172a", textAlign: "right" }}>{formatDecimal(bucket.median)}</strong>
            <span>Ideal</span>
            <strong style={{ color: ideal > 0 ? "#166534" : "#64748b", textAlign: "right" }}>{ideal}</strong>
          </div>
        </div>
      );
    })}
  </div>
);

export const MonthlyDrawsSummaryPanel: React.FC<MonthlyDrawsSummaryPanelProps> = ({
  rwR45Composition,
  history,
  onConstraintsChange,
  onUseSelectedNumbers,
  constructiveFillEnabled = false,
  onConstructiveFillChange,
  onBatchGenerateBucketMixes,
  bucketMixBatchRunning = false,
  bucketMixBatchMessage = "",
  bucketMixBatchProgress = null,
  onBucketInfoChange,
  onBucketSetsChange,
  onAvgBucketsChange,
  onIdealDrawStateChange,
  onStageIdealDrawStateChange,
  stageExpectedDrawCount: stageExpectedDrawCountProp,
  onStageExpectedDrawCountChange,
  onAppliedBucketMixTargetChange,
  onSimulateNumbers,
  excludedNumbers = [],
  sde1Hc3Advice = null,
  neighbourAtlasEvidence = null,
  monthlyTransitionInfluenceProfile = null,
  monthlyTransitionBypassed = false,
  onEditMonthlyTransitionInfluence,
  today,
}) => {
  const [drawLimit, setDrawLimit] = useState<DrawLimit>("all");
  const [averageDrawCountFilter, setAverageDrawCountFilter] = useState<DrawLimit>("all");
  const [uncontrolledStageExpectedDrawCount, setUncontrolledStageExpectedDrawCount] = useState<StageExpectedDrawCount>(STAGE_EXPECTED_DRAW_COUNT_DEFAULT);
  const stageExpectedDrawCount = stageExpectedDrawCountProp ?? uncontrolledStageExpectedDrawCount;
  const setStageExpectedDrawCount = (value: StageExpectedDrawCount) => {
    setUncontrolledStageExpectedDrawCount(value);
    onStageExpectedDrawCountChange?.(value);
  };
  // "none" means Stage IDM is off. The analysis still runs on "auto" so the figures are
  // ready the moment it is switched back on, but nothing is shown or published while off.
  const stageIdmOff = stageExpectedDrawCount === "none";
  const [selectedByBucket, setSelectedByBucket] = useState<SelectedByBucket>(() => emptySelections());
  const [simulateResult, setSimulateResult] = useState<number[] | null>(null);
  const [selectedNumberBiasEnabled, setSelectedNumberBiasEnabled] = useState<boolean>(false);
  const [bucketMixApplyMessage, setBucketMixApplyMessage] = useState<string>("");
  const [bucketMixBatchPerMix, setBucketMixBatchPerMix] = useState<number>(4);
  const [selectionCeilingNotice, setSelectionCeilingNotice] = useState<string>("");
  const [bucketMixAppliedSignature, setBucketMixAppliedSignature] = useState<string>("");
  const [appliedBucketMixTarget, setAppliedBucketMixTarget] = useState<AppliedBucketMixTarget | null>(null);
  const [bucketMixSort, setBucketMixSort] = useState<{
    key: MonthlyBucketMixSortKey;
    direction: MonthlyBucketMixSortDirection;
  }>({ key: "undrawn", direction: "desc" });
  const [bucketMixReplayScope, setBucketMixReplayScope] = useState<BucketMixReplayScope>("same-month-length");
  const [bucketMixReplaySelectionKey, setBucketMixReplaySelectionKey] = useState("");
  const userExcludedKey = normalizeUserExclusionLocks(excludedNumbers).join(",");
  const userExcludedNumbers = useMemo(
    () => (userExcludedKey ? userExcludedKey.split(",").map(Number) : []),
    [userExcludedKey],
  );
  const userExcludedSet = useMemo(() => new Set(userExcludedNumbers), [userExcludedNumbers]);
  const userExclusionReminder = useMemo(
    () => formatUserExclusionReminder(userExcludedNumbers),
    [userExcludedNumbers],
  );

  const summary = useMemo(() => (
    analyzeMonthlyDrawSummary(history, {
      drawLimitPerMonth: drawLimit,
      averageDrawCountFilter,
      today,
    })
  ), [averageDrawCountFilter, drawLimit, history, today]);
  const monthlyBucketDisplayRows = useMemo(() => {
    const rows = averageDrawCountFilter === "all"
      ? summary.rows
      : summary.rows.filter((row) => (
        row.totalDrawCount === averageDrawCountFilter
        || row.monthLabel === summary.effectiveMonthLabel
      ));
    return [...rows].reverse();
  }, [averageDrawCountFilter, summary.effectiveMonthLabel, summary.rows]);
  const monthlyBucketHiddenCount = summary.rows.length - monthlyBucketDisplayRows.length;

  const stageIdealDrawState = useMemo(() => analyzeStageIdealDrawModel(history, {
    drawLimitPerMonth: "all",
    averageDrawCountFilter,
    expectedDrawCountOverride: stageIdmOff ? "auto" : stageExpectedDrawCount,
    today,
  }), [averageDrawCountFilter, history, stageExpectedDrawCount, today]);

  const stageMatchPlaybook = useMemo(() => analyzeStageMatchAcceptancePlaybook(history, {
    drawLimitPerMonth: "all",
    averageDrawCountFilter,
    expectedDrawCountOverride: stageIdmOff ? "auto" : stageExpectedDrawCount,
    today,
  }), [averageDrawCountFilter, history, stageExpectedDrawCount, today]);
  const stageDrawContext = useMemo(() => resolveMonthlyStageDrawContext(history, {
    drawLimitPerMonth: "all",
    averageDrawCountFilter,
    expectedDrawCountOverride: stageIdmOff ? "auto" : stageExpectedDrawCount,
    today,
  }), [averageDrawCountFilter, history, stageExpectedDrawCount, today]);
  const stageMatchPlaybookSignatureValue = useMemo(
    () => stageMatchPlaybook
      ? [
        stageMatchPlaybook.workingMonthLabel,
        stageMatchPlaybook.expectedDrawCount,
        stageMatchPlaybook.targetStageDrawCount,
        stageMatchPlaybookSignature(stageMatchPlaybook.rows),
      ].join("::")
      : "null",
    [stageMatchPlaybook],
  );

  useEffect(() => {
    setBucketMixApplyMessage("");
    setBucketMixAppliedSignature("");
    setAppliedBucketMixTarget(null);
    setBucketMixReplaySelectionKey("");
  }, [stageMatchPlaybookSignatureValue]);

  const constraints = useMemo(
    () => monthlyFrequencyConstraintsFromSelections(selectedByBucket),
    [selectedByBucket],
  );

  const allSelected = useMemo(
    () => numbersFromMonthlySelections(selectedByBucket),
    [selectedByBucket],
  );
  /**
   * A draw supplies eight numbers (6 main + 2 supplementary), so a selection describes at most
   * one draw's worth. Clicking a ninth would describe something no draw can produce, so the
   * ceiling is enforced at the click rather than rejected further downstream.
   */
  const selectedTotal = allSelected.length;
  const selectionAtCeiling = selectedTotal >= MONTHLY_SELECTION_CEILING;
  const activeBucketSets = summary.effectiveBucketSets;
  const activeBucketLabels = summary.effectiveBucketLabels;
  const activeBucketSetsSignature = useMemo(() => bucketSetsSignature(activeBucketSets), [activeBucketSets]);
  const activeBucketLabelsSignature = useMemo(() => bucketLabelsSignature(activeBucketLabels), [activeBucketLabels]);
  const avgBucketPayload = summary.eligibleRows.length ? summary.bucketAverages : [];
  const bucketMixCombinatorics = useMemo(() => (
    analyzeMonthlyBucketMixCombinatorics(activeBucketSets, {
      acceptanceNeeds: constraints,
      stageMatchRows: stageMatchPlaybook?.rows ?? null,
    })
  ), [activeBucketSets, activeBucketSetsSignature, constraints, stageMatchPlaybook]);
  const latestDrawOriginMix = useMemo(() => getLatestDrawBucketOriginMix(history), [history]);
  const sortedBucketMixRows = useMemo(() => (
    sortMonthlyBucketMixRows(bucketMixCombinatorics.rows, bucketMixSort.key, bucketMixSort.direction)
  ), [bucketMixCombinatorics.rows, bucketMixSort]);
  /** Explorer rows with at least one matching Stage-Match path, in the order shown. */
  const stageMatchedBucketMixRows = useMemo(
    () => selectStageMatchedMixes(sortedBucketMixRows),
    [sortedBucketMixRows],
  );
  const stageMatchedBucketMixes = useMemo<BucketMixBatchMix[]>(
    () => stageMatchedBucketMixRows.map((row) => ({
      counts: monthlyFrequencyConstraintsFromBucketMixCounts(row.counts),
      label: formatBucketMixCounts(row.counts, bucketMixCombinatorics.visibleBucketKeys),
      stageMatchSupportCount: row.stageMatchSupportCount,
      stageMatchLabels: row.stageMatchLabels,
    })),
    [bucketMixCombinatorics.visibleBucketKeys, stageMatchedBucketMixRows],
  );
  const bucketMixBatchDisabled = !onBatchGenerateBucketMixes
    || bucketMixBatchRunning
    || stageMatchedBucketMixes.length === 0;

  const toggleBucketMixSort = (key: MonthlyBucketMixSortKey) => {
    setBucketMixSort((current) => ({
      key,
      direction: current.key === key && current.direction === "desc" ? "asc" : "desc",
    }));
  };
  const largestBucketMix = useMemo(() => (
    [...bucketMixCombinatorics.rows].sort((left, right) => compareBigInt(right.actualCombinations, left.actualCombinations))[0] ?? null
  ), [bucketMixCombinatorics.rows]);
  const bucketMixReplayTargetDrawCount = stageIdealDrawState?.expectedDrawCount
    ?? stageMatchPlaybook?.expectedDrawCount
    ?? stageDrawContext?.expectedDrawCount
    ?? (typeof stageExpectedDrawCount === "number" ? stageExpectedDrawCount : null);
  const bucketMixReplayTargetMonthLabel = stageIdealDrawState?.workingMonthLabel
    ?? stageMatchPlaybook?.workingMonthLabel
    ?? stageDrawContext?.workingMonthLabel
    ?? summary.effectiveMonthLabel;
  const bucketMixReplayLengthSource = stageIdealDrawState?.expectedDrawCountSource
    ?? stageMatchPlaybook?.expectedDrawCountSource
    ?? stageDrawContext?.expectedDrawCountSource
    ?? (typeof stageExpectedDrawCount === "number" ? "override" : "auto");
  const bucketMixReplayRequestedScope: BucketMixReplayScope = bucketMixReplayScope === "same-month-length" && bucketMixReplayTargetDrawCount
    ? "same-month-length"
    : "all-month-lengths";
  const bucketMixReplayScopeFallbackMessage = bucketMixReplayScope === "same-month-length" && !bucketMixReplayTargetDrawCount
    ? "Same-month-length replay needs a resolved planning-month draw count, so this view is temporarily using all month lengths."
    : "";
  const bucketMixReplayPrimary = useMemo(() => (
    analyzeMonthlyBucketMixReplay(history, {
      scope: bucketMixReplayRequestedScope,
      targetMonthLabel: summary.effectiveMonthLabel,
      targetMonthDrawCount: bucketMixReplayTargetDrawCount,
    })
  ), [
    bucketMixReplayRequestedScope,
    bucketMixReplayTargetDrawCount,
    history,
    summary.effectiveMonthLabel,
  ]);
  const bucketMixReplayNoBaselineFallback = bucketMixReplayRequestedScope === "same-month-length" && bucketMixReplayPrimary.rows.length === 0;
  const bucketMixReplayFallback = useMemo(() => (
    bucketMixReplayNoBaselineFallback
      ? analyzeMonthlyBucketMixReplay(history, {
        scope: "all-month-lengths",
        targetMonthLabel: summary.effectiveMonthLabel,
        targetMonthDrawCount: bucketMixReplayTargetDrawCount,
      })
      : null
  ), [
    bucketMixReplayNoBaselineFallback,
    bucketMixReplayTargetDrawCount,
    history,
    summary.effectiveMonthLabel,
  ]);
  const bucketMixReplay = bucketMixReplayFallback ?? bucketMixReplayPrimary;
  const bucketMixReplayChoices = useMemo(() => {
    const currentMixes = new Map(bucketMixCombinatorics.rows.map((row) => [bucketMixCountsSignature(row.counts), row]));
    const availableCounts = MONTHLY_BUCKET_KEYS.reduce((counts, key) => {
      counts[key] = Array.from(activeBucketSets[key]).filter((number) => !userExcludedSet.has(number)).length;
      return counts;
    }, {} as MonthlyBucketMixCounts);
    return bucketMixReplay.rows.map((replay) => {
      const mix = currentMixes.get(bucketMixCountsSignature(replay.mostCommonMix)) ?? null;
      const shortBuckets = MONTHLY_BUCKET_KEYS
        .filter((key) => replay.mostCommonMix[key] > availableCounts[key])
        .map((key) => `${bucketLabelForTimes(MONTHLY_BUCKET_KEYS.indexOf(key))} needs ${replay.mostCommonMix[key]}, available ${availableCounts[key]}`);
      return {
        replay,
        mix,
        selectionKey: `${bucketMixReplay.scope}:${replay.key}`,
        unavailableReason: shortBuckets.length
          ? shortBuckets.join("; ")
          : !mix ? "This exact mix is not available in the current month state." : "",
      };
    });
  }, [activeBucketSets, bucketMixCombinatorics.rows, bucketMixReplay.rows, bucketMixReplay.scope, userExcludedSet]);
  const appliedReplayChoice = bucketMixReplayChoices.find((choice) => (
    choice.selectionKey === bucketMixReplaySelectionKey
    && bucketMixAppliedSignature === bucketMixCountsSignature(choice.replay.mostCommonMix)
    && !choice.unavailableReason
  ));
  const bucketMixReplayNoBaselineMessage = bucketMixReplayNoBaselineFallback && bucketMixReplayTargetDrawCount
    ? `No completed ${bucketMixReplayTargetDrawCount}D baseline months are available, so this view is temporarily using all month lengths.`
    : "";
  const bestReplayRow = useMemo(() => (
    bucketMixReplay.rows
      .filter((row) => !row.fixedStructural && row.trials >= 3)
      .sort((left, right) => (
        right.liftTop3 - left.liftTop3 ||
        right.trials - left.trials ||
        left.drawOrdinal - right.drawOrdinal
      ))[0] ?? null
  ), [bucketMixReplay.rows]);
  const avgBucketPayloadSignature = useMemo(() => avgBucketsSignature(avgBucketPayload), [avgBucketPayload]);
  const idealDrawStatePayload = useMemo<MonthlyIdealDrawState | null>(() => {
    if (!summary.idealDraw || !summary.eligibleRows.length) return null;
    return {
      bucketSets: summary.effectiveBucketSets,
      targetDistribution: [...summary.targetDistribution],
      idealDrawBucketCounts: summary.idealDraw.bucketCounts.map(({ count }) => count),
      effectiveMonthLabel: summary.effectiveMonthLabel,
      effectiveMonthIsSynthetic: summary.effectiveMonthIsSynthetic,
    };
  }, [
    summary.effectiveBucketSets,
    summary.effectiveMonthIsSynthetic,
    summary.effectiveMonthLabel,
    summary.eligibleRows.length,
    summary.idealDraw,
    summary.targetDistribution,
  ]);
  const idealDrawStatePayloadSignature = useMemo(
    () => monthlyIdealDrawStateSignature(idealDrawStatePayload),
    [idealDrawStatePayload],
  );
  const monthlyConstraintPayload = useMemo<MonthlyConstraintPayload | null>(() => {
    if (!constructiveFillEnabled || !summary.latestRow) return null;
    return {
      constraints,
      buckets: activeBucketSets,
      selectedNumbersByBucket: selectedByBucket,
      selectedNumberBiasEnabled,
    };
  }, [
    activeBucketSets,
    constraints,
    constructiveFillEnabled,
    selectedByBucket,
    selectedNumberBiasEnabled,
    summary.latestRow,
  ]);
  const monthlyConstraintPayloadSignatureValue = useMemo(
    () => monthlyConstraintPayloadSignature(monthlyConstraintPayload),
    [monthlyConstraintPayload],
  );
  const stageIdealDrawStateSignatureValue = useMemo(
    () => (stageIdmOff ? "off" : stageIdealDrawStateSignature(stageIdealDrawState)),
    [stageIdealDrawState, stageIdmOff],
  );
  const appliedBucketMixTargetSignatureValue = useMemo(
    () => appliedBucketMixTargetSignature(appliedBucketMixTarget),
    [appliedBucketMixTarget],
  );
  const monthlyConstraintPublishedSignature = useRef<string | null>(null);
  const bucketInfoPublishedSignature = useRef<string | null>(null);
  const bucketSetsPublishedSignature = useRef<string | null>(null);
  const avgBucketsPublishedSignature = useRef<string | null>(null);
  const stageIdealDrawPublishedSignature = useRef<string | null>(null);
  const idealDrawPublishedSignature = useRef<string | null>(null);
  const appliedBucketMixTargetPublishedSignature = useRef<string | null>(null);

  useEffect(() => {
    if (!bucketMixReplaySelectionKey || !bucketMixAppliedSignature) return;
    if (bucketMixAppliedSignature === bucketMixCountsSignature(constraints)) return;
    setBucketMixReplaySelectionKey("");
    setBucketMixAppliedSignature("");
    setAppliedBucketMixTarget(null);
    setBucketMixApplyMessage("Replay-applied mix cleared because the selected placeholders changed. Reapply the mix if it remains available.");
  }, [bucketMixAppliedSignature, bucketMixReplaySelectionKey, constraints]);

  const projectedBucketCounts = useMemo(
    () => projectMonthlyBucketCounts(activeBucketSets, selectedByBucket),
    [activeBucketSets, selectedByBucket],
  );

  const bucketOptions = useMemo(() => {
    const options = {} as Record<MonthlyBucketKey, number[]>;
    for (const key of MONTHLY_BUCKET_KEYS) {
      options[key] = [...activeBucketSets[key]].sort((a, b) => a - b);
    }
    return options;
  }, [activeBucketSets]);

  useEffect(() => {
    setSelectedByBucket((previous) => {
      const prunedByBuckets = pruneMonthlySelections(previous, activeBucketSets);
      const pruned = MONTHLY_BUCKET_KEYS.reduce<SelectedByBucket>((acc, key) => {
        acc[key] = prunedByBuckets[key].filter((number) => !userExcludedSet.has(number));
        return acc;
      }, emptySelections());
      return sameSelections(previous, pruned) ? previous : pruned;
    });
  }, [activeBucketSets, activeBucketSetsSignature, userExcludedKey, userExcludedSet]);

  useEffect(() => {
    if (!onBucketInfoChange) return;
    if (bucketInfoPublishedSignature.current === activeBucketLabelsSignature) return;
    bucketInfoPublishedSignature.current = activeBucketLabelsSignature;
    onBucketInfoChange?.({ labels: activeBucketLabels });
  }, [activeBucketLabels, activeBucketLabelsSignature, onBucketInfoChange]);

  useEffect(() => {
    if (!onBucketSetsChange) return;
    if (bucketSetsPublishedSignature.current === activeBucketSetsSignature) return;
    bucketSetsPublishedSignature.current = activeBucketSetsSignature;
    onBucketSetsChange?.(activeBucketSets);
  }, [activeBucketSets, activeBucketSetsSignature, onBucketSetsChange]);

  useEffect(() => {
    if (!onAvgBucketsChange) return;
    if (avgBucketsPublishedSignature.current === avgBucketPayloadSignature) return;
    avgBucketsPublishedSignature.current = avgBucketPayloadSignature;
    onAvgBucketsChange(avgBucketPayload);
  }, [avgBucketPayload, avgBucketPayloadSignature, onAvgBucketsChange]);

  useEffect(() => {
    if (!onStageIdealDrawStateChange) return;
    if (stageIdealDrawPublishedSignature.current === stageIdealDrawStateSignatureValue) return;
    stageIdealDrawPublishedSignature.current = stageIdealDrawStateSignatureValue;
    onStageIdealDrawStateChange(stageIdmOff ? null : stageIdealDrawState);
  }, [onStageIdealDrawStateChange, stageIdealDrawState, stageIdealDrawStateSignatureValue, stageIdmOff]);

  useEffect(() => {
    if (!onIdealDrawStateChange) return;
    if (idealDrawPublishedSignature.current === idealDrawStatePayloadSignature) return;
    idealDrawPublishedSignature.current = idealDrawStatePayloadSignature;
    onIdealDrawStateChange(idealDrawStatePayload);
  }, [idealDrawStatePayload, idealDrawStatePayloadSignature, onIdealDrawStateChange]);

  useEffect(() => {
    if (!onAppliedBucketMixTargetChange) return;
    if (appliedBucketMixTargetPublishedSignature.current === appliedBucketMixTargetSignatureValue) return;
    appliedBucketMixTargetPublishedSignature.current = appliedBucketMixTargetSignatureValue;
    onAppliedBucketMixTargetChange(appliedBucketMixTarget);
  }, [
    appliedBucketMixTarget,
    appliedBucketMixTargetSignatureValue,
    onAppliedBucketMixTargetChange,
  ]);

  useEffect(() => {
    if (!onConstraintsChange) return;
    if (monthlyConstraintPublishedSignature.current === monthlyConstraintPayloadSignatureValue) return;
    monthlyConstraintPublishedSignature.current = monthlyConstraintPayloadSignatureValue;
    onConstraintsChange(monthlyConstraintPayload);
  }, [
    monthlyConstraintPayload,
    monthlyConstraintPayloadSignatureValue,
    onConstraintsChange,
  ]);

  const toggleBucketNumber = (bucketKey: MonthlyBucketKey, n: number) => {
    if (userExcludedSet.has(n)) return;
    const isRemoval = selectedByBucket[bucketKey].includes(n);
    if (!isRemoval && selectionAtCeiling) {
      setSelectionCeilingNotice(
        `A draw has only ${MONTHLY_SELECTION_CEILING} numbers, so ${MONTHLY_SELECTION_CEILING} is the most you can select. Unclick one first.`,
      );
      return;
    }
    setSelectionCeilingNotice("");
    setSelectedByBucket((previous) => {
      const nextSet = new Set(previous[bucketKey]);
      if (nextSet.has(n)) nextSet.delete(n);
      else nextSet.add(n);
      return {
        ...previous,
        [bucketKey]: [...nextSet].sort((a, b) => a - b),
      };
    });
    setSimulateResult(null);
    setBucketMixAppliedSignature("");
    setAppliedBucketMixTarget(null);
    setBucketMixReplaySelectionKey("");
  };

  useEffect(() => {
    if (!selectionAtCeiling && selectionCeilingNotice) setSelectionCeilingNotice("");
  }, [selectionAtCeiling, selectionCeilingNotice]);

  const handleUseSelected = () => {
    onUseSelectedNumbers?.(allSelected);
  };

  const handleSimulate = () => {
    const numbers = sampleMonthlyNumbers(allSelected, 8);
    setSimulateResult(numbers);
    onSimulateNumbers?.(numbers);
  };

  const clearSelections = () => {
    setSelectedByBucket(emptySelections());
    setSimulateResult(null);
    setBucketMixApplyMessage("");
    setBucketMixAppliedSignature("");
    setAppliedBucketMixTarget(null);
    setBucketMixReplaySelectionKey("");
  };

  const applyBucketMixRow = (row: MonthlyBucketMixCombinatoricsRow, replayReference?: BucketMixReplayRow) => {
    const replaySelectionKey = replayReference ? `${bucketMixReplay.scope}:${replayReference.key}` : "";
    const sameAppliedMix = bucketMixAppliedSignature === bucketMixCountsSignature(row.counts);
    if (sameAppliedMix) {
      clearSelections();
      return;
    }
    const next = emptySelections();
    let requested = 0;
    let selected = 0;
    const shortBuckets: string[] = [];
    const appliedCounts = monthlyFrequencyConstraintsFromBucketMixCounts(row.counts);
    const appliedLabel = formatBucketMixCounts(row.counts, bucketMixCombinatorics.visibleBucketKeys);

    MONTHLY_BUCKET_KEYS.forEach((key, index) => {
      const count = Math.max(0, Math.trunc(row.counts[key] ?? 0));
      if (count <= 0) return;
      requested += count;
      const available = Array.from(activeBucketSets[key])
        .filter((number) => !userExcludedSet.has(number))
        .sort((a, b) => a - b);
      const picked = available.slice(0, count);
      next[key] = picked;
      selected += picked.length;
      if (picked.length < count) {
        shortBuckets.push(`${bucketLabelForTimes(index)} ${picked.length}/${count}`);
      }
    });

    setSelectedByBucket(next);
    setSimulateResult(null);
    setBucketMixAppliedSignature(bucketMixCountsSignature(row.counts));
    setBucketMixReplaySelectionKey(replaySelectionKey);
    setAppliedBucketMixTarget({
      counts: appliedCounts,
      label: appliedLabel,
      source: "bucket-mix-combinatorics",
      workingMonthLabel: stageDrawContext?.workingMonthLabel || summary.effectiveMonthLabel,
      expectedDrawCount: stageDrawContext?.expectedDrawCount ?? summary.effectiveMonthDrawCount,
      targetStageDrawCount: stageDrawContext?.targetStageDrawCount ?? summary.effectiveMonthDrawCount,
    });
    setBucketMixApplyMessage([
      replayReference ? `Replay reference D${replayReference.drawOrdinal} (${replayReference.monthLengthLabel}): most common actual mix.` : "",
      `Applied bucket mix ${appliedLabel}: ${selected}/${requested} bucket placeholders selected.`,
      shortBuckets.length ? `Short buckets: ${shortBuckets.join(", ")}.` : "",
      row.stageMatchSupportCount ? `Stage-Match support: ${row.stageMatchSupportCount} path${row.stageMatchSupportCount === 1 ? "" : "s"}.` : "No exact Stage-Match path is attached to this mix.",
      "Swap exact numbers if desired, or turn on Use counts when constructing candidates to enforce the bucket quantities.",
    ].filter(Boolean).join(" "));
  };

  const applyBucketMixReplayChoice = (choice: typeof bucketMixReplayChoices[number]) => {
    if (bucketMixAppliedSignature === bucketMixCountsSignature(choice.replay.mostCommonMix)) {
      clearSelections();
      return;
    }
    if (!choice.mix || choice.unavailableReason) return;
    applyBucketMixRow(choice.mix, choice.replay);
  };

  const hasData = summary.rows.length > 0;
  const qualityTone = summary.quality.warnings.length ? "warn" : "good";
  const drawLimitOptions = Array.from({ length: summary.maxObservedDrawsPerMonth }, (_, index) => index + 1);

  return (
    <div style={panelStyle}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
        <div>
          <div style={{ marginTop: 2, color: "#64748b", fontSize: 12 }}>
            Observed monthly frequency buckets for numbers 1-45, including supplementary numbers.
          </div>
          <div style={{ marginTop: 4, color: "#64748b", fontSize: 12, maxWidth: 760, lineHeight: 1.45 }}>
            <b>Undrawn</b> here means a number never appeared anywhere in that calendar month. It is a unique month-level count, so it will not match <b>Undrawn Patterns</b>, which counts absences draw by draw.
          </div>
          <div style={{ marginTop: 4, color: "#64748b", fontSize: 12, maxWidth: 760, lineHeight: 1.45 }}>
            Historical baselines and averages are <b>date-smart</b>: the opening partial month <b>2024-05</b> stays visible in the table, but it is excluded from all-history baseline / ideal-mix calculations.
          </div>
        </div>
        <div style={{ color: "#475569", fontSize: 12, fontWeight: 700, textAlign: "right", lineHeight: 1.35 }}>
          <div>Latest observed: {summary.latestRow?.monthLabel ?? "none"}</div>
          <div>
            Active buckets: {summary.effectiveMonthLabel || "none"}
            {summary.effectiveMonthIsSynthetic ? " (planning reset)" : ""}
          </div>
        </div>
      </div>

      {sde1Hc3Advice ? (
        <div style={{
          marginTop: 12,
          border: `1px solid ${adviceToneStyles[sde1Hc3Advice.tone].borderColor}`,
          background: adviceToneStyles[sde1Hc3Advice.tone].background,
          borderRadius: 8,
          padding: "10px 12px",
          display: "flex",
          gap: 10,
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
        }}>
          <div style={{ minWidth: 240, flex: "1 1 420px" }}>
            <div style={{ fontSize: 12, color: "#64748b", fontWeight: 900 }}>Current draw-context advice</div>
            <strong style={{ color: adviceToneStyles[sde1Hc3Advice.tone].color }}>{sde1Hc3Advice.title}</strong>
            <div style={{ marginTop: 3, fontSize: 12, color: "#475569", lineHeight: 1.45 }}>{sde1Hc3Advice.message}</div>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
            {sde1Hc3Advice.chips.map((chip) => (
              <span key={chip} style={{
                border: "1px solid rgba(15, 23, 42, 0.14)",
                borderRadius: 999,
                padding: "2px 8px",
                background: "#ffffff",
                color: "#334155",
                fontSize: 12,
                fontWeight: 900,
                whiteSpace: "nowrap",
              }}>{chip}</span>
            ))}
          </div>
        </div>
      ) : null}

      <div style={toolbarStyle}>
        <label style={controlLabelStyle}>
          Draws Included Per Month
          <select
            value={drawLimit === "all" ? "all" : String(drawLimit)}
            onChange={(event) => setDrawLimit(event.target.value === "all" ? "all" : Number(event.target.value))}
            style={selectStyle}
          >
            <option value="all">All observed draws</option>
            {drawLimitOptions.map((count) => (
              <option key={count} value={count}>First {count}</option>
            ))}
          </select>
        </label>
        <label style={controlLabelStyle}>
          Baseline Months
          <select
            value={averageDrawCountFilter === "all" ? "all" : String(averageDrawCountFilter)}
            onChange={(event) => setAverageDrawCountFilter(event.target.value === "all" ? "all" : Number(event.target.value))}
            style={selectStyle}
          >
            <option value="all">All completed months</option>
            {summary.drawCountOptions.map((count) => (
              <option key={count} value={count}>{count} draw month{count === 1 ? "" : "s"}</option>
            ))}
          </select>
        </label>
      </div>

      <div style={statGridStyle}>
        <StatCard label="Months" value={String(summary.rows.length)} detail={`${summary.quality.validDatedDrawCount} dated draw rows`} />
        <StatCard label="Latest Observed" value={summary.latestRow ? String(summary.latestRow.totalDrawCount) : "0"} detail={summary.latestRow?.monthLabel ?? "No valid month"} />
        <StatCard label="Active Buckets" value={summary.effectiveMonthDrawCount === 0 && summary.effectiveMonthIsSynthetic ? "reset" : String(summary.effectiveMonthDrawCount)} detail={summary.effectiveMonthLabel || "No active month"} />
        <StatCard label="Baseline" value={String(summary.eligibleRows.length)} detail={summary.excludedMonthCount ? `${summary.excludedMonthCount} excluded from baseline` : "No baseline exclusions"} />
        <StatCard label="Integrity" value={summary.quality.warnings.length ? `${summary.quality.warnings.length} warning${summary.quality.warnings.length === 1 ? "" : "s"}` : "clear"} tone={qualityTone} />
      </div>

      {summary.quality.warnings.length > 0 && (
        <div style={{ ...sectionStyle, borderColor: "#fde68a", background: "#fffbeb", color: "#92400e" }}>
          <strong style={{ display: "block", marginBottom: 4 }}>Input integrity</strong>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {summary.quality.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      {!hasData ? (
        <div style={{ ...sectionStyle, color: "#64748b" }}>No valid dated draws are available.</div>
      ) : (
        <>
          <div style={sectionStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
              <strong style={{ color: "#0f172a" }}>Monthly Buckets</strong>
              <span style={{ color: "#64748b", fontSize: 12 }}>
                Counts are unique numbers per month; planning reset rows show 0/expected draws before the first draw lands.
                {averageDrawCountFilter === "all"
                  ? ""
                  : ` Showing ${monthlyBucketDisplayRows.length} of ${summary.rows.length} months while filtering ${averageDrawCountFilter}-draw baseline months; current month stays visible${monthlyBucketHiddenCount ? `, ${monthlyBucketHiddenCount} hidden` : ""}.`}
              </span>
            </div>
            <div style={{ overflowX: "auto", maxHeight: 430 }}>
              <table
                data-testid="monthly-buckets-table"
                style={{ width: "100%", minWidth: 760, borderCollapse: "collapse" }}
              >
                <thead style={{ position: "sticky", top: 0, background: "#f8fafc", zIndex: 1 }}>
                  <tr>
                    <th style={thStyle}>Month</th>
                    <th style={{ ...thStyle, textAlign: "center" }}>Draws</th>
                    <th style={thStyle}>Observed Numbers</th>
                    <th style={thStyle}>Bucket Counts</th>
                    <th
                      style={{ ...thStyle, textAlign: "center" }}
                      title="Numbers that never appeared anywhere in the month"
                    >
                      Undrawn in month
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {monthlyBucketDisplayRows.map((row) => (
                    <tr key={row.monthLabel} style={{ background: row.monthLabel === summary.effectiveMonthLabel ? "#f8fafc" : "#fff" }}>
                      <td style={{ ...tdStyle, fontWeight: 800, whiteSpace: "nowrap" }}>{row.monthLabel}</td>
                      <td style={{ ...tdStyle, textAlign: "center", fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>
                        {row.drawCount === row.totalDrawCount ? row.totalDrawCount : `${row.drawCount}/${row.totalDrawCount}`}
                      </td>
                      <td style={tdStyle}><MonthNumbers row={row} /></td>
                      <td style={tdStyle}><FrequencyChips counts={row.frequencyCounts} includeZero={row.undrawn.length} /></td>
                      <td style={undrawnInMonthCellStyle}>
                        <span
                          aria-label={`${row.undrawn.length} numbers undrawn in month`}
                          title={`${row.undrawn.length} numbers undrawn in this month`}
                          style={undrawnInMonthBadgeStyle}
                        >
                          {row.undrawn.length}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div
            data-testid="monthly-neighbour-atlas-context"
            style={{ ...sectionStyle, background: "#f7fbff", borderColor: "#bfdbfe" }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
              <div>
                <strong style={{ color: "#0f172a" }}>Neighbour Atlas draw-stage comparison</strong>
                <div style={{ marginTop: 3, color: "#64748b", fontSize: 12, lineHeight: 1.45 }}>
                  Observe-only context from the shared Previous +/-1/+/-2 Atlas. It does not alter Monthly Buckets, Acceptance Needs, Stage IDM, or generation.
                </div>
              </div>
              <span style={{ color: "#1d4ed8", background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 999, padding: "3px 8px", fontSize: 11, fontWeight: 850 }}>
                Observe-only
              </span>
            </div>

            {!neighbourAtlasEvidence ? (
              <div style={{ marginTop: 8, color: "#64748b", fontSize: 12 }}>
                Atlas context is unavailable until the Previous +/-1/+/-2 Neighbour Diagnostics has published its current evidence snapshot.
              </div>
            ) : neighbourAtlasEvidence.targetDrawOrdinal !== stageDrawContext?.targetStageDrawCount ? (
              <div style={{ marginTop: 8, color: "#92400e", fontSize: 12, lineHeight: 1.45 }}>
                Comparison withheld: the Atlas targets D{neighbourAtlasEvidence.targetDrawOrdinal ?? "?"}, while Monthly Draw Summary currently targets D{stageDrawContext?.targetStageDrawCount ?? "?"}. These contexts must match before their draw-stage evidence is placed side by side.
              </div>
            ) : (
              <div style={{ marginTop: 8, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
                <div style={{ border: "1px solid #dbeafe", borderRadius: 8, padding: 8, background: "#fff" }}>
                  <div style={{ color: "#64748b", fontSize: 11, fontWeight: 800 }}>Matched context</div>
                  <div style={{ marginTop: 2, color: "#0f172a", fontWeight: 900 }}>
                    D{neighbourAtlasEvidence.targetDrawOrdinal} of {stageDrawContext?.expectedDrawCount ?? neighbourAtlasEvidence.targetMonthExpectedDrawCount ?? "?"}
                  </div>
                  <div style={{ color: "#64748b", fontSize: 11 }}>
                    {neighbourAtlasEvidence.historySourceLabel} · {neighbourAtlasEvidence.scope === "mains" ? "mains only" : "mains + supps"} · lookback {neighbourAtlasEvidence.lookbackDraws}
                  </div>
                </div>
                <div style={{ border: "1px solid #dbeafe", borderRadius: 8, padding: 8, background: "#fff" }}>
                  <div style={{ color: "#64748b", fontSize: 11, fontWeight: 800 }}>Observed vs random expectation</div>
                  <div style={{ marginTop: 2, color: "#0f172a", fontWeight: 900 }}>
                    {formatDecimal(neighbourAtlasEvidence.ordinalEvidence?.averageUniqueHits ?? 0)} vs {formatDecimal(neighbourAtlasEvidence.ordinalEvidence?.averageExpectedUniqueHits ?? 0)} · {formatAtlasLift(neighbourAtlasEvidence.ordinalEvidence?.lift ?? null)}
                  </div>
                  <div style={{ color: "#64748b", fontSize: 11 }}>
                    {neighbourAtlasEvidence.ordinalEvidence?.trials ?? 0} D{neighbourAtlasEvidence.targetDrawOrdinal} trials · {neighbourAtlasEvidence.ordinalEvidence?.sampleQuality ?? "No sample"}
                  </div>
                </div>
                <div style={{ border: "1px solid #dbeafe", borderRadius: 8, padding: 8, background: "#fff" }}>
                  <div style={{ color: "#64748b", fontSize: 11, fontWeight: 800 }}>Historical target coverage</div>
                  <div style={{ marginTop: 2, color: "#0f172a", fontWeight: 900 }}>
                    ≥1 {formatSharePercent(neighbourAtlasEvidence.ordinalEvidence?.atLeastOneRate ?? 0)} · ≥3 {formatSharePercent(neighbourAtlasEvidence.ordinalEvidence?.atLeastThreeRate ?? 0)} · ≥4 {formatSharePercent(neighbourAtlasEvidence.ordinalEvidence?.atLeastFourRate ?? 0)}
                  </div>
                  <div style={{ color: "#64748b", fontSize: 11 }}>
                    Top direction shape: {neighbourAtlasEvidence.ordinalEvidence?.topPattern || "none"}
                  </div>
                </div>
              </div>
            )}
            {neighbourAtlasEvidence ? (
              <div style={{ marginTop: 8, color: "#64748b", fontSize: 11, lineHeight: 1.4 }}>
                Draw-ordinal evidence is pooled within the Atlas history source; it is not automatically restricted to months with the same final draw count.
              </div>
            ) : null}
          </div>

          <RwR45OutputSummary snapshot={rwR45Composition} view="monthly" />
          <MonthlyTransitionInfluenceSummary
            profile={monthlyTransitionInfluenceProfile}
            bypassedByRandomCoverage={monthlyTransitionBypassed}
            referenceOnly
            onEdit={onEditMonthlyTransitionInfluence}
          />

          <div style={sectionStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
              <div>
                <strong style={{ color: "#0f172a" }}>Acceptance Needs</strong>
                <div style={{ color: "#64748b", fontSize: 12 }}>
                  Select numbers from the active monthly buckets; stale selections are removed automatically.
                  A draw has {MONTHLY_SELECTION_CEILING} numbers, so that is the most you can select.
                  {summary.effectiveMonthIsSynthetic ? " The planning month starts with all numbers in Undrawn." : ""}
                </div>
                <div
                  data-testid="acceptance-needs-total"
                  style={{
                    marginTop: 4,
                    fontSize: 12,
                    fontWeight: 800,
                    color: selectionAtCeiling ? "#166534" : "#475569",
                  }}
                >
                  Selected {selectedTotal}/{MONTHLY_SELECTION_CEILING} numbers
                  {selectionAtCeiling ? " — a full draw's worth." : ""}
                </div>
                {selectionCeilingNotice && (
                  <div role="status" style={{ marginTop: 4, color: "#92400e", fontSize: 12, fontWeight: 700 }}>
                    {selectionCeilingNotice}
                  </div>
                )}
                {userExclusionReminder && (
                  <div role="status" style={{ color: "#475569", fontSize: 12, marginTop: 4 }}>
                    {userExclusionReminder}. Clear the manual exclusion or turn off the rule that excludes them before selecting them here.
                  </div>
                )}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-end" }}>
                <label style={{ display: "flex", alignItems: "center", gap: 6, color: "#334155", fontSize: 12, fontWeight: 700 }}>
                  <input
                    type="checkbox"
                    checked={constructiveFillEnabled}
                    onChange={(event) => onConstructiveFillChange?.(event.target.checked)}
                  />
                  Use counts when constructing candidates
                </label>
                <label
                  style={{ display: "flex", alignItems: "center", gap: 6, color: "#475569", fontSize: 11, fontWeight: 700 }}
                  title="Favour the clicked numbers inside each selected bucket during constructive fill, while still allowing unclicked numbers to appear."
                >
                  <input
                    type="checkbox"
                    checked={selectedNumberBiasEnabled}
                    onChange={(event) => setSelectedNumberBiasEnabled(event.target.checked)}
                  />
                  Bias clicked bucket numbers (not forced)
                </label>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(108px, 1fr))", gap: 6, marginBottom: 10 }}>
              {bucketMeta.map(({ key, times, label }) => (
                <div key={key} style={{ border: "1px solid #e2e8f0", borderRadius: 8, padding: 8, background: "#f8fafc" }}>
                  <div style={{ color: colorForTimes(times), fontSize: 12, fontWeight: 800 }}>{label}</div>
                  <div style={{ color: "#0f172a", fontSize: 18, fontWeight: 900 }}>{constraints[key]}</div>
                </div>
              ))}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8 }}>
              {bucketMeta.map(({ key, times, label }) => (
                <div key={key} style={{ border: "1px solid #e2e8f0", borderRadius: 8, padding: 8 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start", marginBottom: 6 }}>
                    <div style={{ display: "flex", alignItems: "baseline", gap: 6, flexWrap: "wrap" }}>
                      <strong style={{ color: colorForTimes(times), fontSize: 13 }}>{label}</strong>
                      <span style={{ color: "#0f172a", fontSize: 16, fontWeight: 900, fontVariantNumeric: "tabular-nums" }}>
                        {projectedBucketCounts[key].projectedCount}
                      </span>
                    </div>
                    <span
                      style={{ color: "#64748b", fontSize: 11, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}
                      title={`Base ${projectedBucketCounts[key].baseCount}${projectedBucketCounts[key].delta === 0 ? "" : `, delta ${formatSigned(projectedBucketCounts[key].delta)}`}`}
                    >
                      {projectedBucketCounts[key].delta === 0 ? `base ${projectedBucketCounts[key].baseCount}` : formatSigned(projectedBucketCounts[key].delta)}
                    </span>
                  </div>
                  <div style={{ color: "#64748b", fontSize: 11, marginBottom: 6 }}>
                    Clicked {projectedBucketCounts[key].selectedCount} · base {projectedBucketCounts[key].baseCount}
                  </div>
                  <NumberPills
                    numbers={bucketOptions[key]}
                    selected={selectedByBucket[key]}
                    excludedNumbers={userExcludedNumbers}
                    bucketTimes={times}
                    bucketLabel={label}
                    onToggle={(n) => toggleBucketNumber(key, n)}
                  />
                </div>
              ))}
            </div>

            <div style={{ marginTop: 10, display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
              <button type="button" onClick={handleUseSelected} disabled={!onUseSelectedNumbers || allSelected.length === 0}>
                Use selected
              </button>
              <button type="button" onClick={clearSelections} disabled={allSelected.length === 0}>
                Clear
              </button>
              <button type="button" onClick={handleSimulate} disabled={allSelected.length === 0}>
                Simulate 8
              </button>
              <span style={{ color: "#64748b", fontSize: 12 }}>
                {allSelected.length} selected
              </span>
              {simulateResult && (
                <span style={{ display: "inline-flex", gap: 5, alignItems: "center", color: "#166534", fontSize: 12, fontWeight: 800 }}>
                  Result
                  <NumberPills numbers={simulateResult} />
                </span>
              )}
            </div>
          </div>

          <div style={sectionStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
              <strong style={{ color: "#0f172a" }}>Robust Baseline And Ideal Draw</strong>
              <span style={{ color: "#64748b", fontSize: 12, maxWidth: 620, textAlign: "right" }}>
                Median bucket targets resist outlier months; ideal draw is an exhaustive 8-pick allocation. Ideal pick mix currently targets <strong>{summary.effectiveMonthLabel || "the active month"}</strong>{summary.effectiveMonthIsSynthetic ? " using a date-smart reset because no active-month rows are available yet." : ` with ${summary.effectiveMonthDrawCount} counted draw${summary.effectiveMonthDrawCount === 1 ? "" : "s"}.`}
              </span>
            </div>
            <TargetGrid summary={summary} />
            {summary.idealDraw && (
              <div style={{ marginTop: 8, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", color: "#475569", fontSize: 12 }}>
                <strong style={{ color: "#166534" }}>Ideal pick mix:</strong>
                {summary.idealDraw.bucketCounts.map(({ times, count }) => (
                  <BucketChip key={times} times={times} value={count} muted={count === 0} />
                ))}
                <span>SSD {summary.idealDraw.scoreBefore} to {summary.idealDraw.scoreAfter}</span>
                {summary.idealDraw.freePicks > 0 && <span>{summary.idealDraw.freePicks} neutral 8x+ pick{summary.idealDraw.freePicks === 1 ? "" : "s"}</span>}
              </div>
            )}
            <div
              id={MONTHLY_DRAWS_STAGE_IDM_TARGET_ID}
              tabIndex={-1}
              style={{ marginTop: 10, borderTop: "1px solid #e2e8f0", paddingTop: 8 }}
            >
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 6 }}>
                <strong style={{ color: "#0f172a" }}>Stage IDM</strong>
                <label style={{ ...controlLabelStyle, flexDirection: "row", alignItems: "center", gap: 6 }}>
                  Expected Draw Count
                  <select
                    value={stageIdmOff ? "none" : stageExpectedDrawCount === "auto" ? "auto" : String(stageExpectedDrawCount)}
                    onChange={(event) => setStageExpectedDrawCount(
                      event.target.value === "none" ? "none"
                        : event.target.value === "auto" ? "auto"
                          : Number(event.target.value),
                    )}
                    style={{ ...selectStyle, minHeight: 32 }}
                  >
                    <option value="none">None (off)</option>
                    <option value="auto">Auto{!stageIdmOff && stageIdealDrawState ? `: ${stageIdealDrawState.expectedDrawCount} draws` : ""}</option>
                    {summary.drawCountOptions.map((count) => (
                      <option key={count} value={count}>{count} draws</option>
                    ))}
                  </select>
                </label>
              </div>
              {stageIdmOff ? (
                <div style={{ color: "#475569", fontSize: 12, lineHeight: 1.5 }} role="status">
                  Stage IDM is off and contributes nothing: no target bucket counts are published
                  from it, so generation is not shaped by it. Choose Auto, or a month length, to
                  switch it on.
                </div>
              ) : stageIdealDrawState ? (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", color: "#475569", fontSize: 12 }}>
                  <span>
                    {stageIdealDrawState.workingMonthLabel} · {stageIdealDrawState.expectedDrawCountSource === "auto" ? "Auto" : "Override"}: {stageIdealDrawState.expectedDrawCount}-draw month · planning draw {stageIdealDrawState.targetStageDrawCount} · baseline: {stageIdealDrawState.comparableMonthCount} comparable month{stageIdealDrawState.comparableMonthCount === 1 ? "" : "s"}
                  </span>
                  {stageIdealDrawState.idealDrawBucketCounts.map((count, times) => (
                    <BucketChip key={times} times={times} value={count} muted={count === 0} />
                  ))}
                  {stageIdealDrawState.warnings.map((warning) => (
                    <span key={warning} style={{ color: "#b45309", fontWeight: 700 }}>{warning}</span>
                  ))}
                </div>
              ) : (
                <div style={{ color: "#64748b", fontSize: 12 }}>
                  Stage IDM unavailable: no comparable months for the resolved draw count and next stage.
                </div>
              )}
            </div>

            <div style={{ marginTop: 12, borderTop: "1px solid #e2e8f0", paddingTop: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start", flexWrap: "wrap", marginBottom: 8 }}>
                <div>
                  <strong style={{ color: "#0f172a" }}>Stage-Match Acceptance Playbook</strong>
                  <div style={{ color: "#64748b", fontSize: 12, maxWidth: 760, lineHeight: 1.45 }}>
                    Historical stage paths from prior comparable months. Multiple paths can share the same target undrawn count. Matching rows are labelled in Bucket Mix Combinatorics, where bucket mixes can be applied into Acceptance Needs.
                  </div>
                </div>
                {stageMatchPlaybook && (
                  <span style={{ color: "#475569", fontSize: 12, fontWeight: 800, textAlign: "right" }}>
                    {stageMatchPlaybook.workingMonthLabel} · D{stageMatchPlaybook.targetStageDrawCount} of {stageMatchPlaybook.expectedDrawCount} · {stageMatchPlaybook.comparableMonthCount} comparable
                  </span>
                )}
              </div>

              {stageMatchPlaybook ? (
                <>
                  <div style={{ overflowX: "auto", maxHeight: 290, border: "1px solid #e2e8f0", borderRadius: 8 }}>
                    <table style={{ width: "100%", minWidth: 920, borderCollapse: "collapse" }}>
                      <thead style={{ position: "sticky", top: 0, background: "#f8fafc", zIndex: 1 }}>
                        <tr>
                          <th style={thStyle}>Target Undrawn</th>
                          <th style={thStyle}>Historical Stage Path</th>
                          <th style={thStyle}>Support</th>
                          <th style={thStyle}>Needs To Draw Now</th>
                          <th style={thStyle}>Projected After Draw</th>
                          <th style={thStyle}>Historical Target</th>
                          <th style={thStyle}>Fit</th>
                        </tr>
                      </thead>
                      <tbody>
                        {stageMatchPlaybook.rows.map((row) => {
                          const rowKey = stageMatchRowKey(row);
                          return (
                          <tr key={rowKey}>
                            <td style={{ ...tdStyle, fontWeight: 900, fontVariantNumeric: "tabular-nums" }}>
                              U{row.targetUndrawnCount}
                            </td>
                            <td style={{ ...tdStyle, fontWeight: 800 }}>
                              {row.historicalMonthLabel} · D{stageMatchPlaybook.targetStageDrawCount}
                              <div style={{ marginTop: 2, color: "#64748b", fontSize: 11, fontWeight: 800 }}>
                                Path #{row.variantRank} of {row.totalUndrawnVariantCount}
                              </div>
                            </td>
                            <td style={{ ...tdStyle, color: "#475569", fontVariantNumeric: "tabular-nums" }}>
                              {row.supportCount}/{row.totalComparableCount}
                              <div style={{ marginTop: 2, color: "#94a3b8", fontSize: 11 }}>
                                {row.sameUndrawnMonthLabels.slice(0, 3).join(", ")}
                                {row.sameUndrawnMonthLabels.length > 3 ? ` +${row.sameUndrawnMonthLabels.length - 3}` : ""}
                              </div>
                            </td>
                            <td style={tdStyle}><BucketCountChips counts={row.acceptanceNeedsBucketCounts} /></td>
                            <td style={tdStyle}><BucketCountChips counts={row.projectedDistribution} includeZeroCounts /></td>
                            <td style={tdStyle}><BucketCountChips counts={row.historicalDistribution} includeZeroCounts /></td>
                            <td style={tdStyle}>
                              <span style={{
                                display: "inline-flex",
                                alignItems: "center",
                                minHeight: 24,
                                borderRadius: 999,
                                padding: "2px 8px",
                                background: row.exact ? "#dcfce7" : "#fffbeb",
                                border: `1px solid ${row.exact ? "#86efac" : "#fde68a"}`,
                                color: row.exact ? "#166534" : "#92400e",
                                fontWeight: 900,
                                fontVariantNumeric: "tabular-nums",
                                whiteSpace: "nowrap",
                              }}>
                                {row.exact ? "Exact" : "Nearest"} · SSD {row.scoreAfter}
                              </span>
                            </td>
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {stageMatchPlaybook.warnings.length > 0 && (
                    <div style={{ marginTop: 8, color: "#92400e", fontSize: 12, lineHeight: 1.45 }}>
                      {stageMatchPlaybook.warnings.join(" ")}
                    </div>
                  )}
                </>
              ) : (
                <div style={{ color: "#64748b", fontSize: 12 }}>
                  Stage-match playbook unavailable: no prior comparable months reached this planning stage.
                </div>
              )}
            </div>
          </div>

          <div style={sectionStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start", flexWrap: "wrap", marginBottom: 8 }}>
              <div>
                <strong style={{ color: "#0f172a" }}>Bucket Mix Combinatorics Explorer</strong>
                <div style={{ color: "#64748b", fontSize: 12, maxWidth: 780, lineHeight: 1.45 }}>
                  Lists every valid 8-number bucket mix available from the active month state. Actual combinations is the exact count of number sets represented by that mix, not a forecast.
                </div>
              </div>
              <div style={{ color: "#475569", fontSize: 12, fontWeight: 800, textAlign: "right", lineHeight: 1.4 }}>
                <div>{summary.effectiveMonthLabel || "No active month"} · {summary.effectiveMonthDrawCount} counted draw{summary.effectiveMonthDrawCount === 1 ? "" : "s"}</div>
                <div>{bucketMixCombinatorics.totalMixes} mixes · {formatBigInt(bucketMixCombinatorics.totalCombinations)} candidate sets</div>
              </div>
            </div>

            <div style={statGridStyle}>
              <StatCard
                label="Largest mix"
                value={largestBucketMix ? formatSharePercent(largestBucketMix.shareOfAvailable) : "0%"}
                detail={largestBucketMix ? formatBucketMixCounts(largestBucketMix.counts, bucketMixCombinatorics.visibleBucketKeys) : "No valid mix"}
              />
              <StatCard
                label="Active buckets"
                value={String(bucketMixCombinatorics.visibleBucketKeys.length)}
                detail={bucketMixCombinatorics.visibleBucketKeys.map((key) => bucketLabelForTimes(MONTHLY_BUCKET_KEYS.indexOf(key))).join(" · ")}
              />
              <StatCard
                label="Acceptance Needs"
                value={bucketMixCombinatorics.acceptanceNeedsActive ? "checked" : "off"}
                detail={bucketMixCombinatorics.acceptanceNeedsActive ? "Rows are labelled, not filtered" : "No active selected bucket minimums"}
              />
              <StatCard
                label="Latest draw origin"
                value={latestDrawOriginMix ? latestDrawOriginMix.drawDate : "none"}
                detail={latestDrawOriginMix ? formatBucketMixCounts(latestDrawOriginMix.counts, bucketMixCombinatorics.visibleBucketKeys) : "Enter draw history to compare"}
              />
            </div>

            {latestDrawOriginMix?.warnings.length ? (
              <div style={{ marginTop: 8, color: "#92400e", fontSize: 12, lineHeight: 1.45 }}>
                {latestDrawOriginMix.warnings.join(" ")}
              </div>
            ) : null}

            <div style={{ marginTop: 10, maxWidth: 420 }}>
              <HigField label={(
                <>
                  Sort order
                  <InfoHelp label="Bucket mix sort order">
                    Largest Undrawn count first, then most matching Stage paths, then largest Actual combinations.
                    Reversing Undrawn keeps both tie-breakers highest first. This is a local display order;
                    it does not change Acceptance Needs, the IDM target, or replay rankings.
                  </InfoHelp>
                </>
              )}>
                <select
                  value={`${bucketMixSort.key}:${bucketMixSort.direction}`}
                  onChange={(event) => {
                    const [key, direction] = event.currentTarget.value.split(":");
                    setBucketMixSort({ key: key as MonthlyBucketMixSortKey, direction: direction as MonthlyBucketMixSortDirection });
                  }}
                  style={{ ...selectStyle, width: "100%", minHeight: 32 }}
                >
                  <option value="undrawn:desc">Undrawn ↓ · Stage path ↓ · Actual combinations ↓</option>
                  <option value="undrawn:asc">Undrawn ↑ · Stage path ↓ · Actual combinations ↓</option>
                  <option value="stagePath:desc">Stage path ↓ · Actual combinations ↓</option>
                  <option value="stagePath:asc">Stage path ↑ · Actual combinations ↓</option>
                  <option value="actualCombinations:desc">Actual combinations ↓</option>
                  <option value="actualCombinations:asc">Actual combinations ↑</option>
                </select>
              </HigField>
            </div>

            <div
              data-testid="bucket-mix-batch-controls"
              style={{ marginTop: 10, padding: 10, border: "1px solid #e2e8f0", borderRadius: 8, background: "#f8fafc" }}
            >
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <HigField label="Candidates per mix">
                  <select
                    value={bucketMixBatchPerMix}
                    onChange={(event) => setBucketMixBatchPerMix(Number(event.currentTarget.value))}
                    disabled={bucketMixBatchRunning}
                    style={{ ...selectStyle, minHeight: 32 }}
                  >
                    {Array.from({ length: 12 }, (_, index) => index + 1).map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                </HigField>
                <HigButton
                  variant="primary"
                  disabled={bucketMixBatchDisabled}
                  onClick={() => onBatchGenerateBucketMixes?.({
                    mixes: stageMatchedBucketMixes,
                    buckets: activeBucketSets,
                    monthLabel: summary.effectiveMonthLabel,
                    perMixTarget: bucketMixBatchPerMix,
                  })}
                  title="Generates candidates for every Stage-path matching mix and appends them to Portfolio Compression and the Paste-Weighted Candidate Generator"
                  aria-label="Generate candidates for every Stage-path matching bucket mix"
                >
                  {bucketMixBatchRunning
                    ? bucketMixBatchProgress
                      ? `Generating ${bucketMixBatchProgress.completed + 1} of ${bucketMixBatchProgress.total}...`
                      : "Generating..."
                    : `Generate ${bucketMixBatchPerMix} per Stage-path mix (${stageMatchedBucketMixes.length} row${stageMatchedBucketMixes.length === 1 ? "" : "s"})`}
                </HigButton>
                <InfoHelp label="Stage-path batch help">
                  Runs only the rows whose Stage path column shows a match, so the row count follows the
                  current month state and changes as draws are added. Each mix is generated with the same
                  settings and filters as the manual Apply then Generate loop, with the mix passed straight
                  to the generator; your Acceptance Needs selections are left untouched. Main-number sets are
                  unique within each mix but may repeat across mixes. A mix that cannot fill its target after
                  filters keeps what survived and is named in the report. Results are appended to Portfolio
                  Compression and the Paste-Weighted Candidate Generator; Trace holds the per-mix detail.
                </InfoHelp>
              </div>
              {stageMatchedBucketMixes.length === 0 && (
                <div style={{ marginTop: 6, color: "#92400e", fontSize: 12, lineHeight: 1.45 }}>
                  No row currently has a Stage path match, so there is nothing to batch.
                </div>
              )}
              {bucketMixBatchMessage && (
                <div role="status" style={{ marginTop: 6, color: "#334155", fontSize: 12, lineHeight: 1.45 }}>
                  {bucketMixBatchMessage}
                </div>
              )}
            </div>

            <div style={{ marginTop: 10, overflowX: "auto", maxHeight: 360, border: "1px solid #e2e8f0", borderRadius: 8 }}>
              <table
                data-testid="bucket-mix-combinatorics-table"
                style={{ width: "100%", minWidth: Math.max(760, 500 + bucketMixCombinatorics.visibleBucketKeys.length * 72), borderCollapse: "collapse" }}
              >
                <thead style={{ position: "sticky", top: 0, background: "#f8fafc", zIndex: 1 }}>
                  <tr>
                    <th style={thStyle}>Row</th>
                    {bucketMixCombinatorics.visibleBucketKeys.map((key) => {
                      const times = MONTHLY_BUCKET_KEYS.indexOf(key);
                      return (
                        <th
                          key={key}
                          style={{ ...thStyle, textAlign: "center" }}
                          aria-sort={key === "undrawn" && bucketMixSort.key === "undrawn" ? (bucketMixSort.direction === "desc" ? "descending" : "ascending") : undefined}
                        >
                          {key === "undrawn" ? (
                            <button
                              type="button"
                              className="windfall-table-sort-button"
                              onClick={() => toggleBucketMixSort("undrawn")}
                              aria-label={`Sort Undrawn ${bucketMixSort.key === "undrawn" && bucketMixSort.direction === "desc" ? "ascending" : "descending"}`}
                              style={{ minHeight: 32, color: "#0f172a", fontWeight: 900, padding: 0, cursor: "pointer", font: "inherit" }}
                            >
                              {bucketLabelForTimes(times)} {bucketMixSort.key === "undrawn" ? (bucketMixSort.direction === "desc" ? "↓" : "↑") : "↕"}
                            </button>
                          ) : bucketLabelForTimes(times)}
                        </th>
                      );
                    })}
                    <th
                      style={{ ...thStyle, textAlign: "right" }}
                      aria-sort={bucketMixSort.key === "actualCombinations" ? (bucketMixSort.direction === "desc" ? "descending" : "ascending") : "none"}
                    >
                      <button
                        type="button"
                        className="windfall-table-sort-button"
                        onClick={() => toggleBucketMixSort("actualCombinations")}
                        aria-label={`Sort Actual combinations ${bucketMixSort.key === "actualCombinations" && bucketMixSort.direction === "desc" ? "ascending" : "descending"}`}
                        title="Sort by exact number-set count"
                        style={{
                          minHeight: 32,
                          color: "#0f172a",
                          fontWeight: 900,
                          padding: 0,
                          cursor: "pointer",
                          font: "inherit",
                        }}
                      >
                        Actual combinations {bucketMixSort.key === "actualCombinations" ? (bucketMixSort.direction === "desc" ? "↓" : "↑") : "↕"}
                      </button>
                    </th>
                    <th style={{ ...thStyle, textAlign: "right" }}>Share</th>
                    <th style={thStyle}>Acceptance</th>
                    <th
                      style={thStyle}
                      aria-sort={bucketMixSort.key === "stagePath" ? (bucketMixSort.direction === "desc" ? "descending" : "ascending") : "none"}
                    >
                      <button
                        type="button"
                        className="windfall-table-sort-button"
                        onClick={() => toggleBucketMixSort("stagePath")}
                        aria-label={`Sort Stage path ${bucketMixSort.key === "stagePath" && bucketMixSort.direction === "desc" ? "ascending" : "descending"}`}
                        title="Sort by matching Stage-Match playbook row count"
                        style={{ minHeight: 32, color: "#0f172a", fontWeight: 900, padding: 0, cursor: "pointer", font: "inherit" }}
                      >
                        Stage path {bucketMixSort.key === "stagePath" ? (bucketMixSort.direction === "desc" ? "↓" : "↑") : "↕"}
                      </button>
                    </th>
                    <th style={thStyle}>Action</th>
                    <th style={thStyle}>Latest</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedBucketMixRows.map((row, index) => {
                    const latestMatch = bucketMixRowMatchesCounts(row, latestDrawOriginMix?.counts);
                    const rowApplied = bucketMixAppliedSignature === bucketMixCountsSignature(row.counts);
                    return (
                      <tr
                        key={MONTHLY_BUCKET_KEYS.map((key) => row.counts[key]).join("-")}
                        style={{ background: rowApplied ? "#f0fdf4" : latestMatch ? "#fff7ed" : index % 2 === 0 ? "#fff" : "#f8fafc" }}
                      >
                        <td style={{ ...tdStyle, fontWeight: 900, fontVariantNumeric: "tabular-nums", color: "#475569" }}>{index + 1}</td>
                        {bucketMixCombinatorics.visibleBucketKeys.map((key) => {
                          const times = MONTHLY_BUCKET_KEYS.indexOf(key);
                          return (
                            <td key={key} style={{ ...tdStyle, textAlign: "center" }}>
                              <BucketChip times={times} value={row.counts[key]} muted={row.counts[key] === 0} />
                            </td>
                          );
                        })}
                        <td style={{ ...tdStyle, textAlign: "right", fontWeight: 900, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
                          {formatBigInt(row.actualCombinations)}
                        </td>
                        <td style={{ ...tdStyle, textAlign: "right", fontWeight: 800, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
                          {formatSharePercent(row.shareOfAvailable)}
                        </td>
                        <td style={tdStyle}>
                          {row.meetsAcceptanceNeeds === null ? (
                            <span style={{ color: "#94a3b8", fontWeight: 800 }}>Off</span>
                          ) : row.meetsAcceptanceNeeds ? (
                            <span style={{ color: "#166534", fontWeight: 900 }}>Meets</span>
                          ) : (
                            <span
                              style={{ color: "#92400e", fontWeight: 800 }}
                              title={row.acceptanceNeedsShortfall.map((key) => bucketLabelForTimes(MONTHLY_BUCKET_KEYS.indexOf(key))).join(", ")}
                            >
                              Short {row.acceptanceNeedsShortfall.length}
                            </span>
                          )}
                        </td>
                        <td style={tdStyle}>
                          {row.stageMatchSupportCount ? (
                            <span
                              style={{ color: "#155a8a", fontWeight: 900 }}
                              title={row.stageMatchLabels.join(", ")}
                            >
                              {row.stageMatchSupportCount} match{row.stageMatchSupportCount === 1 ? "" : "es"}
                            </span>
                          ) : (
                            <span style={{ color: "#94a3b8" }}>none</span>
                          )}
                        </td>
                        <td style={tdStyle}>
                          <HigButton
                            size="compact"
                            onClick={() => applyBucketMixRow(row)}
                            aria-pressed={rowApplied}
                            aria-label={rowApplied ? "Clear applied bucket mix" : undefined}
                            title={rowApplied ? "Clear this applied bucket mix and its Acceptance Needs" : "Load this bucket mix into Acceptance Needs as editable number placeholders"}
                            style={rowApplied ? appliedBucketMixButtonStyle : bucketMixButtonStyle}
                          >
                            {rowApplied ? "Applied" : "Apply"}
                          </HigButton>
                        </td>
                        <td style={tdStyle}>
                          {latestMatch ? (
                            <span style={{
                              display: "inline-flex",
                              minHeight: 24,
                              alignItems: "center",
                              borderRadius: 999,
                              padding: "2px 8px",
                              background: "#ffedd5",
                              border: "1px solid #fed7aa",
                              color: "#9a3412",
                              fontWeight: 900,
                              whiteSpace: "nowrap",
                            }}>
                              Latest draw
                            </span>
                          ) : (
                            <span style={{ color: "#94a3b8" }}>—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {bucketMixApplyMessage && (
              <div role="status" style={{ marginTop: 8, color: "#475569", fontSize: 12, lineHeight: 1.45 }}>
                {bucketMixApplyMessage}
              </div>
            )}

            <div style={{ marginTop: 8, color: "#64748b", fontSize: 12, lineHeight: 1.45 }}>
              Larger combination counts mean a bucket mix occupies more of the available 8-number space. They do not prove the next draw will use that mix; use the latest-draw marker and later backtests as evidence, not certainty.
            </div>
          </div>

          <div style={sectionStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start", flexWrap: "wrap", marginBottom: 8 }}>
              <div>
                <strong style={{ color: "#0f172a" }}>Bucket Mix Replay / Draw-Ordinal Backtest</strong>
                <div style={{ color: "#64748b", fontSize: 12, maxWidth: 780, lineHeight: 1.45 }}>
                  No-lookahead replay of historical draws. Each draw is ranked against the bucket-mix leaderboard that existed before that draw landed.
                </div>
              </div>
              <label style={{ ...controlLabelStyle, alignItems: "flex-end" }}>
                Replay scope
                <select
                  value={bucketMixReplay.scope}
                  onChange={(event) => setBucketMixReplayScope(event.target.value as BucketMixReplayScope)}
                  style={{ ...selectStyle, minHeight: 32 }}
                >
                  <option value="same-month-length" disabled={!bucketMixReplayTargetDrawCount}>
                    {bucketMixReplayLengthSource === "override" ? "Same selected month length" : "Same scheduled month length"}{bucketMixReplay.targetMonthDrawCount ? ` (${bucketMixReplay.targetMonthDrawCount}D)` : ""}
                  </option>
                  <option value="all-month-lengths">All month lengths</option>
                </select>
                <span style={{ maxWidth: 270, color: "#64748b", fontSize: 10, lineHeight: 1.35, textAlign: "right" }}>
                  {bucketMixReplayTargetDrawCount
                    ? bucketMixReplayLengthSource === "override"
                      ? `${bucketMixReplayTargetMonthLabel}: ${bucketMixReplayTargetDrawCount} draws from the Stage IDM override.`
                      : `${bucketMixReplayTargetMonthLabel}: ${bucketMixReplayTargetDrawCount} scheduled Monday/Wednesday/Friday draws.`
                    : "No planning-month length is currently resolved."}
                </span>
              </label>
            </div>

            <div style={statGridStyle}>
              <StatCard
                label="Replay baseline"
                value={`${bucketMixReplay.baselineMonthCount} month${bucketMixReplay.baselineMonthCount === 1 ? "" : "s"}`}
                detail={`${bucketMixReplay.trialCount} target draw${bucketMixReplay.trialCount === 1 ? "" : "s"} · ${bucketMixReplay.scope === "same-month-length" ? "same-length" : "pooled lengths"}`}
              />
              <StatCard
                label="Latest scored draw"
                value={bucketMixReplay.latestTrial ? bucketMixReplay.latestTrial.drawDate : "none"}
                detail={bucketMixReplay.latestTrial
                  ? `D${bucketMixReplay.latestTrial.drawOrdinal} · rank ${bucketMixReplay.latestTrial.actualRank}/${bucketMixReplay.latestTrial.totalMixes} · ${formatCompactBucketMixCounts(bucketMixReplay.latestTrial.actualCounts)}`
                  : "No latest valid draw available"}
              />
              <StatCard
                label="Best Top-3 lift"
                value={bestReplayRow ? formatSignedPercentPoints(bestReplayRow.liftTop3) : "n/a"}
                detail={bestReplayRow
                  ? `D${bestReplayRow.drawOrdinal} ${bestReplayRow.monthLengthLabel} · ${formatSharePercent(bestReplayRow.top3HitRate)} observed vs ${formatSharePercent(bestReplayRow.expectedTop3Rate)} expected`
                  : "No non-fixed replay row yet"}
              />
              <StatCard
                label="Evidence state"
                value={bucketMixReplay.rows.some((row) => row.confidence === "usable") ? "usable rows" : bucketMixReplay.rows.length ? "thin/watch" : "none"}
                detail={bucketMixReplay.rows.some((row) => row.fixedStructural) ? "D1 is structurally fixed at Undrawn 8" : "No fixed D1 row in scope"}
              />
            </div>

            {bucketMixReplay.warnings.length > 0 && (
              <div style={{ marginTop: 8, color: "#92400e", fontSize: 12, lineHeight: 1.45 }}>
                {[bucketMixReplayScopeFallbackMessage, bucketMixReplayNoBaselineMessage, ...bucketMixReplay.warnings].filter(Boolean).join(" ")}
              </div>
            )}
            {!bucketMixReplay.warnings.length && (bucketMixReplayScopeFallbackMessage || bucketMixReplayNoBaselineMessage) && (
              <div style={{ marginTop: 8, color: "#92400e", fontSize: 12, lineHeight: 1.45 }}>
                {[bucketMixReplayScopeFallbackMessage, bucketMixReplayNoBaselineMessage].filter(Boolean).join(" ")}
              </div>
            )}

            {appliedReplayChoice && (
              <div role="status" data-testid="bucket-mix-replay-selection" style={{ marginTop: 10, color: "#166534", fontSize: 12, lineHeight: 1.45 }}>
                Applied replay reference D{appliedReplayChoice.replay.drawOrdinal} ({appliedReplayChoice.replay.monthLengthLabel}): {formatCompactBucketMixCounts(appliedReplayChoice.replay.mostCommonMix)}.
                {stageDrawContext ? ` Current target D${stageDrawContext.targetStageDrawCount}${appliedReplayChoice.replay.drawOrdinal !== stageDrawContext.targetStageDrawCount ? " (different ordinal; manually chosen reference)" : ""}.` : ""}
              </div>
            )}

            {bucketMixReplay.rows.length ? (
              <div style={{ marginTop: 10, overflowX: "auto", maxHeight: 380, border: "1px solid #e2e8f0", borderRadius: 8 }}>
                <table
                  data-testid="bucket-mix-replay-table"
                  style={{ width: "100%", minWidth: 1180, borderCollapse: "collapse" }}
                >
                  <thead style={{ position: "sticky", top: 0, background: "#f8fafc", zIndex: 1 }}>
                    <tr>
                      <th style={thStyle}>
                        Use
                        <InfoHelp label="Apply a replay bucket mix">
                          Applies this row's Most common actual mix through the Explorer's existing Apply action.
                          The matching Explorer row shows Applied. Press either Applied button again to clear the
                          linked mix and its Acceptance Needs. Current exclusions still apply; unavailable mixes
                          cannot be selected. Generation switches are unchanged. Top-3 lift describes this ordinal's
                          historical leaderboard results, not the selected mix's predictive strength.
                        </InfoHelp>
                      </th>
                      <th style={thStyle}>Draw</th>
                      <th style={thStyle}>Length</th>
                      <th style={{ ...thStyle, textAlign: "right" }}>Trials</th>
                      <th style={thStyle}>Most common actual mix</th>
                      <th style={{ ...thStyle, textAlign: "right" }}>Mode share</th>
                      <th style={{ ...thStyle, textAlign: "right" }}>Top-1 obs / exp</th>
                      <th style={{ ...thStyle, textAlign: "right" }}>Top-3 obs / exp</th>
                      <th style={{ ...thStyle, textAlign: "right" }}>Top-5 obs / exp</th>
                      <th style={{ ...thStyle, textAlign: "right" }}>Top-3 lift</th>
                      <th style={{ ...thStyle, textAlign: "right" }}>Avg rank</th>
                      <th style={{ ...thStyle, textAlign: "right" }}>p</th>
                      <th style={thStyle}>Read</th>
                      <th style={thStyle}>Latest</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bucketMixReplayChoices.map((choice, index) => {
                      const row = choice.replay;
                      const rowSelected = appliedReplayChoice?.selectionKey === choice.selectionKey;
                      const rowApplied = bucketMixAppliedSignature === bucketMixCountsSignature(row.mostCommonMix);
                      return (
                      <tr
                        key={row.key}
                        aria-selected={rowSelected}
                        data-replay-key={row.key}
                        onClick={(event) => {
                          if ((event.target as HTMLElement).closest("button")) return;
                          applyBucketMixReplayChoice(choice);
                        }}
                        style={{ background: rowSelected ? "#f0fdf4" : row.hasLatestDraw ? "#fff7ed" : index % 2 === 0 ? "#fff" : "#f8fafc", cursor: choice.unavailableReason ? undefined : "pointer" }}
                      >
                        <td style={{ ...tdStyle, minWidth: 100, maxWidth: 230 }}>
                          <HigButton
                            size="compact"
                            disabled={!!choice.unavailableReason && !rowApplied}
                            aria-pressed={rowApplied}
                            aria-label={`${rowApplied ? "Clear" : "Apply"} replay D${row.drawOrdinal} ${row.monthLengthLabel} most common mix: ${formatCompactBucketMixCounts(row.mostCommonMix)}`}
                            onClick={() => applyBucketMixReplayChoice(choice)}
                            style={rowApplied ? appliedBucketMixButtonStyle : bucketMixButtonStyle}
                          >
                            {rowApplied ? "Applied" : "Use mix"}
                          </HigButton>
                          {choice.unavailableReason && (
                            <div style={{ color: "#92400e", fontSize: 11, marginTop: 4, lineHeight: 1.35 }}>
                              Unavailable: {choice.unavailableReason}
                            </div>
                          )}
                        </td>
                        <td style={{ ...tdStyle, fontWeight: 900, whiteSpace: "nowrap" }}>
                          D{row.drawOrdinal}
                          {row.fixedStructural && (
                            <span style={{ marginLeft: 6, color: "#64748b", fontSize: 11, fontWeight: 900 }}>fixed</span>
                          )}
                        </td>
                        <td style={{ ...tdStyle, fontWeight: 800, color: "#475569", whiteSpace: "nowrap" }}>{row.monthLengthLabel}</td>
                        <td style={{ ...tdStyle, textAlign: "right", fontWeight: 900, fontVariantNumeric: "tabular-nums" }}>{row.trials}</td>
                        <td style={{ ...tdStyle, fontWeight: 800, minWidth: 210 }}>{formatCompactBucketMixCounts(row.mostCommonMix)}</td>
                        <td style={{ ...tdStyle, textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
                          {row.mostCommonMixCount}/{row.trials} · {formatSharePercent(row.mostCommonMixRate)}
                        </td>
                        <td style={{ ...tdStyle, textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
                          {formatSharePercent(row.top1HitRate)} / {formatSharePercent(row.expectedTop1Rate)}
                        </td>
                        <td style={{ ...tdStyle, textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
                          {formatSharePercent(row.top3HitRate)} / {formatSharePercent(row.expectedTop3Rate)}
                        </td>
                        <td style={{ ...tdStyle, textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
                          {formatSharePercent(row.top5HitRate)} / {formatSharePercent(row.expectedTop5Rate)}
                        </td>
                        <td style={{
                          ...tdStyle,
                          textAlign: "right",
                          fontWeight: 900,
                          fontVariantNumeric: "tabular-nums",
                          whiteSpace: "nowrap",
                          color: row.liftTop3 > 0 ? "#166534" : row.liftTop3 < 0 ? "#b42318" : "#64748b",
                        }}>
                          {formatSignedPercentPoints(row.liftTop3)}
                        </td>
                        <td style={{ ...tdStyle, textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
                          {formatDecimal(row.averageActualRank)}
                        </td>
                        <td
                          style={{ ...tdStyle, textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}
                          title="One-sided normal approximation for Top-3 observed hits versus combinatorial random expectation. Treat cautiously when trials are thin."
                        >
                          {formatReplayPValue(row.pTop3)}
                        </td>
                        <td style={{ ...tdStyle, fontWeight: 900, color: replayConfidenceColor(row), whiteSpace: "nowrap" }}>
                          {replayConfidenceLabel(row)}
                        </td>
                        <td style={tdStyle}>
                          {row.hasLatestDraw ? (
                            <span style={{
                              display: "inline-flex",
                              minHeight: 24,
                              alignItems: "center",
                              borderRadius: 999,
                              padding: "2px 8px",
                              background: "#ffedd5",
                              border: "1px solid #fed7aa",
                              color: "#9a3412",
                              fontWeight: 900,
                              whiteSpace: "nowrap",
                            }}>
                              Latest draw
                            </span>
                          ) : (
                            <span style={{ color: "#94a3b8" }}>-</span>
                          )}
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div style={{ marginTop: 10, color: "#64748b", fontSize: 12 }}>
                No replay rows are available for the selected scope.
              </div>
            )}

            <div style={{ marginTop: 8, color: "#64748b", fontSize: 12, lineHeight: 1.45 }}>
              Top-k expected rates are calculated from the combinatorial share available before each historical draw. D1 is fixed because every first monthly draw starts from Undrawn 8. Replay does not automatically affect generation. A manually chosen mix uses the Explorer's Apply action; generation switches remain unchanged.
            </div>
          </div>

        </>
      )}
    </div>
  );
};

export default MonthlyDrawsSummaryPanel;
