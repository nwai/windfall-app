import { isWindfallEight } from "./windfallDrawRule";
import type { Draw } from "../types";
import { prepareBucketReachHistory } from "./monthlyBucketReach";
import { MONTHLY_BUCKET_KEYS, type MonthlyBucketSets, type MonthlyFrequencyConstraints } from "./monthlyDrawSummary";
import { buildPlanningDrawContext, countScheduledDrawsInMonth, datePartsToIso, isScheduledDrawDate, parseDrawDateParts } from "./planningDrawContext";

export const MONTHLY_ORIGIN_PROFILE_VERSION = "MBOP-1";
export type MonthlyOriginScope = "target" | "all" | 12 | 13 | 14;
export type MonthlyOriginTargetMode = "calendar" | "afterHistory";
export const ORIGIN_BUCKET_LABELS = ["Undrawn", "1x", "2x", "3x", "4x", "5x", "6x", "7x", "8x+"];

export interface MonthlyOriginTarget {
  targetDrawDate: string;
  targetMonthLabel: string;
  targetDrawOrdinal: number;
  targetMonthExpectedDrawCount: number;
}
export interface MonthlyOriginPlanning {
  mode: MonthlyOriginTargetMode;
  target: MonthlyOriginTarget;
  calendarTarget: MonthlyOriginTarget;
  latestLoadedDrawDate: string | null;
  error: string | null;
}

export function normalizeMonthlyOriginTargetMode(value: unknown): MonthlyOriginTargetMode {
  return value === "afterHistory" ? "afterHistory" : "calendar";
}

export function resolveMonthlyOriginPlanning(history: readonly Draw[], calendarTarget: MonthlyOriginTarget,
  mode: MonthlyOriginTargetMode = "calendar"): MonthlyOriginPlanning {
  const prior = prepareBucketReachHistory(history, calendarTarget.targetDrawDate).full;
  const latest = prior[prior.length - 1];
  const base = { mode, calendarTarget: { ...calendarTarget }, latestLoadedDrawDate: latest ? datePartsToIso(parseDrawDateParts(latest.date)!) : null };
  if (mode === "calendar") return { ...base, target: { ...calendarTarget }, error: null };
  if (!latest) return { ...base, target: { ...calendarTarget }, error: "Monthly origin experiment: load at least one valid real scheduled draw to resolve the next unrecorded draw. Calendar target is shown for reference only." };
  // This derives a local target, not a replacement for the actual clock or other panels' targets.
  const next = buildPlanningDrawContext(prior, { now: latest.date });
  return { ...base, target: { targetDrawDate: next.targetDrawDate, targetMonthLabel: next.targetMonthLabel,
    targetDrawOrdinal: next.targetDrawOrdinal, targetMonthExpectedDrawCount: next.targetMonthExpectedDrawCount }, error: null };
}
export interface OriginMix { counts: number[]; occurrences: number; months: string[] }
export interface OriginProfileRow {
  ordinal: number;
  length: number | "all";
  trials: number;
  originMean: number[];
  afterMean: number[];
  originRange: Array<[number, number]>;
  afterRange: Array<[number, number]>;
  mixes: OriginMix[];
  recipe: OriginMix;
}

export function originCountsToConstraints(counts: readonly number[]): MonthlyFrequencyConstraints {
  return Object.fromEntries(MONTHLY_BUCKET_KEYS.map((key, bucket) => [key, counts[bucket] ?? 0])) as unknown as MonthlyFrequencyConstraints;
}

export function formatOriginMix(counts: readonly number[]): string {
  return counts.map((count, bucket) => count ? `${ORIGIN_BUCKET_LABELS[bucket]} ${count}` : null).filter(Boolean).join(" · ");
}

export function analyzeMonthlyBucketOriginProfile(history: readonly Draw[], target: MonthlyOriginTarget, scope: MonthlyOriginScope = "target") {
  const parts = parseDrawDateParts(target.targetDrawDate);
  if (!parts || target.targetDrawDate.slice(0, 7) !== target.targetMonthLabel
    || countScheduledDrawsInMonth(target.targetMonthLabel, parts.day) !== target.targetDrawOrdinal
    || countScheduledDrawsInMonth(target.targetMonthLabel) !== target.targetMonthExpectedDrawCount) {
    throw new Error("Monthly origin profile requires a consistent scheduled target date, ordinal and month length.");
  }
  const source = prepareBucketReachHistory(history, target.targetDrawDate);
  const canonical = (draw: Draw): Draw => ({ ...draw, date: datePartsToIso(parseDrawDateParts(draw.date)!) });
  const grouped = new Map<string, Draw[]>();
  for (const draw of source.baseline.map(canonical)) {
    const month = draw.date.slice(0, 7);
    const rows = grouped.get(month) ?? [];
    rows.push(draw);
    grouped.set(month, rows);
  }
  const frames: Array<{ month: string; length: number; ordinal: number; origins: number[]; after: number[] }> = [];
  const completeMonths: Array<{ month: string; length: number }> = [];
  const incompleteMonths: string[] = [];
  for (const [month, draws] of grouped) {
    const length = countScheduledDrawsInMonth(month);
    const ordered = [...draws].sort((a, b) => a.date.localeCompare(b.date));
    const complete = month < target.targetMonthLabel && ordered.length === length && ordered.every((draw, index) => (
      countScheduledDrawsInMonth(month, parseDrawDateParts(draw.date)!.day) === index + 1
    ));
    if (!complete) { incompleteMonths.push(month); continue; }
    completeMonths.push({ month, length });
    const counts = new Array<number>(46).fill(0);
    for (const [index, draw] of ordered.entries()) {
      const origins = new Array<number>(9).fill(0);
      const after = new Array<number>(9).fill(0);
      for (const number of [...draw.main, ...draw.supp]) {
        origins[Math.min(8, counts[number])]++;
        counts[number]++;
      }
      for (let number = 1; number <= 45; number++) after[Math.min(8, counts[number])]++;
      frames.push({ month, length, ordinal: index + 1, origins, after });
    }
  }
  const lengths = [...new Set(completeMonths.map(month => month.length))].sort((a, b) => a - b);
  const rows: OriginProfileRow[] = [];
  for (const length of ["all" as const, ...lengths]) {
    for (let ordinal = 1; ordinal <= (length === "all" ? Math.max(0, ...lengths) : length); ordinal++) {
      const sample = frames.filter(frame => frame.ordinal === ordinal && (length === "all" || frame.length === length));
      if (!sample.length) continue;
      const mean = (field: "origins" | "after") => ORIGIN_BUCKET_LABELS.map((_, bucket) => sample.reduce((sum, frame) => sum + frame[field][bucket], 0) / sample.length);
      const range = (field: "origins" | "after"): Array<[number, number]> => ORIGIN_BUCKET_LABELS.map((_, bucket) => [Math.min(...sample.map(frame => frame[field][bucket])), Math.max(...sample.map(frame => frame[field][bucket]))]);
      const byMix = new Map<string, OriginMix>();
      for (const frame of sample) {
        const key = frame.origins.join(",");
        const mix = byMix.get(key) ?? { counts: [...frame.origins], occurrences: 0, months: [] };
        mix.occurrences++;
        mix.months.push(frame.month);
        byMix.set(key, mix);
      }
      const originMean = mean("origins");
      const mixes = [...byMix.values()].sort((a, b) => b.occurrences - a.occurrences || a.counts.join(",").localeCompare(b.counts.join(",")));
      const distance = (mix: OriginMix) => mix.counts.reduce((sum, count, bucket) => sum + (count - originMean[bucket]) ** 2, 0);
      // Select an observed joint mix, not independently rounded marginal means.
      const recipe = [...mixes].sort((a, b) => {
        const delta = distance(a) - distance(b);
        return (Math.abs(delta) > 1e-10 ? delta : 0) || b.occurrences - a.occurrences || a.counts.join(",").localeCompare(b.counts.join(","));
      })[0];
      rows.push({ ordinal, length, trials: sample.length, originMean, afterMean: mean("after"), originRange: range("origins"), afterRange: range("after"), mixes, recipe });
    }
  }
  const current = source.full.map(canonical).filter(draw => draw.date.slice(0, 7) === target.targetMonthLabel);
  const currentDates = new Set(current.map(draw => draw.date));
  const missingCurrentDates: string[] = [];
  for (let day = 1; day < parts.day; day++) {
    const scheduled = { year: parts.year, month: parts.month, day };
    const date = datePartsToIso(scheduled);
    if (isScheduledDrawDate(scheduled) && !currentDates.has(date)) missingCurrentDates.push(date);
  }
  const prefixComplete = current.length === target.targetDrawOrdinal - 1 && current.every((draw, index) => (
    countScheduledDrawsInMonth(target.targetMonthLabel, parseDrawDateParts(draw.date)!.day) === index + 1
  ));
  const currentCounts = new Array<number>(46).fill(0);
  if (prefixComplete) for (const draw of current) for (const number of [...draw.main, ...draw.supp]) currentCounts[number]++;
  const buckets = Object.fromEntries(MONTHLY_BUCKET_KEYS.map((key, bucket) => [key, new Set(Array.from({ length: 45 }, (_, index) => index + 1).filter(number => Math.min(8, currentCounts[number]) === bucket))])) as unknown as MonthlyBucketSets;
  const selectedLength = scope === "target" ? target.targetMonthExpectedDrawCount : scope;
  const targetRow = rows.find(row => row.length === selectedLength && row.ordinal === target.targetDrawOrdinal) ?? null;
  return {
    version: MONTHLY_ORIGIN_PROFILE_VERSION, scope, selectedLength, target, rows, targetRow,
    currentBuckets: prefixComplete ? buckets : null, missingCurrentDates,
    source: { completedMonths: completeMonths, incompleteMonths, excludedOpeningMonths: source.excludedOpeningMonths,
      invalidRows: source.invalidRows, duplicateRows: source.duplicateRows, simulatedRows: source.simulatedRows, futureRows: source.futureRows },
  };
}

export type MonthlyBucketOriginProfile = ReturnType<typeof analyzeMonthlyBucketOriginProfile>;

export function monthlyOriginGenerationError(profile: MonthlyBucketOriginProfile, planning?: MonthlyOriginPlanning): string | undefined {
  if (planning?.error) return planning.error;
  if (!profile.currentBuckets) return `Monthly origin profile: record every earlier scheduled result in the target month before using its bucket mix. Missing: ${profile.missingCurrentDates.join(", ") || "inconsistent monthly prefix"}.`;
  if (!profile.targetRow) return `Monthly origin profile: no completed ${profile.selectedLength === "all" ? "baseline" : `${profile.selectedLength}D`} months supply D${profile.target.targetDrawOrdinal}. No fallback mix was substituted.`;
  const short = MONTHLY_BUCKET_KEYS.flatMap((key, bucket) => profile.currentBuckets![key].size < profile.targetRow!.recipe.counts[bucket]
    ? [`${ORIGIN_BUCKET_LABELS[bucket]} needs ${profile.targetRow!.recipe.counts[bucket]}, available ${profile.currentBuckets![key].size}`] : []);
  return short.length ? `Monthly origin profile mix is unavailable in the current month: ${short.join("; ")}. Choose another evidence scope or turn the experiment off; no replacement mix was silently selected.` : undefined;
}

export function matchesMonthlyOriginMix(profile: MonthlyBucketOriginProfile, numbers: readonly number[]): boolean {
  if (!profile.currentBuckets || !profile.targetRow || !isWindfallEight(numbers)) return false;
  return MONTHLY_BUCKET_KEYS.every((key, bucket) => numbers.filter(number => profile.currentBuckets![key].has(number)).length === profile.targetRow!.recipe.counts[bucket]);
}

export function monthlyOriginSnapshot(profile: MonthlyBucketOriginProfile, enabled: boolean, planning?: MonthlyOriginPlanning) {
  return { version: profile.version, enabled, scope: profile.scope, target: { ...profile.target }, evidenceLength: profile.selectedLength,
    trials: profile.targetRow?.trials ?? 0, originMean: profile.targetRow?.originMean ?? null,
    wholeMix: profile.targetRow?.recipe.counts ?? null, wholeMixOccurrences: profile.targetRow?.recipe.occurrences ?? 0,
    recipeMethod: "Nearest observed whole mix to mean; squared distance, frequency, then lexical tie-break" as const,
    sourceMonths: profile.source.completedMonths.filter(month => month.length >= profile.target.targetDrawOrdinal && (profile.selectedLength === "all" || month.length === profile.selectedLength)).map(month => month.month),
    missingCurrentDates: profile.missingCurrentDates,
    ...(planning ? { planning: { ...planning, target: { ...planning.target }, calendarTarget: { ...planning.calendarTarget },
      configurationExperiment: enabled && planning.mode === "afterHistory" } } : {}),
    error: enabled ? monthlyOriginGenerationError(profile, planning) ?? null : null };
}
