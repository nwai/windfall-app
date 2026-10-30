import type { Draw } from "../types";
import { computeStrictDroughtShortlist, STRICT_DROUGHT_DEFAULT_THRESHOLD } from "./droughtHazard";
import { buildMonthlyBucketReach, prepareBucketReachHistory, type BucketReachInput } from "./monthlyBucketReach";
import { countScheduledDrawsInMonth, monthLabelFromDateParts, parseDrawDateParts } from "./planningDrawContext";

export const BUCKET_AWARE_DROUGHT_VERSION = "DLA-2";
export const BUCKET_AWARE_DROUGHT_POLICY = {
  warmupDraws: 24, reachWarmupMonths: 6, minimumStateTrials: 20, priorStrength: 60,
  factorMinimum: 0.8, factorMaximum: 1.2, screenMinimumDraws: 60, screenMinimumMonths: 6,
  comparisonCount: 2, intervalZ: 2.2414,
} as const;
const NEUTRAL = 8 / 45;
export const BUCKET_DROUGHT_POLICIES = ["strict", "strictContext", "bucketStage", "withoutReach", "withReach"] as const;
export type BucketDroughtPolicy = typeof BUCKET_DROUGHT_POLICIES[number];

interface Counter { trials: number; hits: number }
interface Counters { bucket: Map<string, Counter>; stage: Map<string, Counter>; joint: Map<string, Counter>; reach: Map<string, Counter> }
interface State {
  number: number; bucket: number; drought: number | null; priorMaximum: number | null; reachGap: number | null;
  stageKey: string; jointKey: string; reachKey: string | null;
}
export interface BucketDroughtScore {
  number: number; bucket: number; drought: number | null; priorMaximum: number | null;
  reachMemory: string; stateTrials: number; reachTrials: number;
  bucketStageScore: number; withoutReachScore: number; withReachScore: number;
  contextFactor: number; strictRank: number | null;
}
export interface BucketDroughtAuditRecord {
  date: string; month: string; ordinal: number; trainingDraws: number; priorCompletedMonths: number;
  lists: Record<BucketDroughtPolicy, number[]>;
  hits: Record<BucketDroughtPolicy, number>;
  expectedStrictHits: number;
  brier: { bucketStage: number; withoutReach: number; withReach: number; neutral: number };
  forecasts: BucketDroughtScore[];
}
export interface BucketDroughtComparison {
  id: "strict" | "reach";
  trials: number; months: number; meanDifference: number; interval: [number, number] | null;
  status: "insufficient" | "retain-reference" | "watch" | "clears-retrospective-screen";
}

const makeCounters = (): Counters => ({ bucket: new Map(), stage: new Map(), joint: new Map(), reach: new Map() });
const band = (k: number | null) => k === null ? "unknown" : k <= 2 ? "0-2" : k <= 5 ? "3-5" : k <= 8 ? "6-8" : k <= 12 ? "9-12" : "13+";
const stage = (d: number) => d <= 3 ? "1-3" : d <= 6 ? "4-6" : d <= 9 ? "7-9" : "10+";
const bucket = (count: number) => Math.min(8, count);
const posterior = (counter: Counter | undefined, prior: number) => ((counter?.hits ?? 0) + BUCKET_AWARE_DROUGHT_POLICY.priorStrength * prior) / ((counter?.trials ?? 0) + BUCKET_AWARE_DROUGHT_POLICY.priorStrength);
const supported = (counter: Counter | undefined, prior: number) => (counter?.trials ?? 0) >= BUCKET_AWARE_DROUGHT_POLICY.minimumStateTrials ? posterior(counter, prior) : prior;
const bound = (value: number) => Math.max(BUCKET_AWARE_DROUGHT_POLICY.factorMinimum, Math.min(BUCKET_AWARE_DROUGHT_POLICY.factorMaximum, value));
const mean = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;

function makeStates(counts: number[], droughts: Array<number | null>, priorMax: number[], gap: number[][], priorMonths: number, ordinal: number, length: number): State[] {
  return Array.from({ length: 45 }, (_, index) => {
    const number = index + 1, b = bucket(counts[index]), next = Math.min(8, b + 1);
    const knownReach = priorMonths >= BUCKET_AWARE_DROUGHT_POLICY.reachWarmupMonths;
    const maximum = knownReach ? priorMax[index] : null;
    const reachGap = knownReach && maximum! >= next ? gap[index][next - 1] : null;
    const reachState = !knownReach ? null : maximum! < next ? "not-reached" : `reached-gap-${reachGap === 0 ? "0" : reachGap! <= 2 ? "1-2" : reachGap! <= 5 ? "3-5" : "6+"}`;
    const stageKey = `${length}|${ordinal}|${b}`;
    const jointKey = `${length}|${stage(ordinal)}|${b}|${band(droughts[index])}`;
    return { number, bucket: b, drought: droughts[index], priorMaximum: maximum, reachGap, stageKey, jointKey, reachKey: reachState === null || b >= 8 ? null : `${jointKey}|${reachState}` };
  });
}

function score(states: State[], counters: Counters, strictRanks: Map<number, number>): BucketDroughtScore[] {
  return states.map(state => {
    const base = posterior(counters.bucket.get(String(state.bucket)), NEUTRAL);
    const monthly = posterior(counters.stage.get(state.stageKey), base);
    const jointCounter = counters.joint.get(state.jointKey), reachCounter = state.reachKey ? counters.reach.get(state.reachKey) : undefined;
    const joint = supported(jointCounter, monthly), reach = supported(reachCounter, joint);
    const contextFactor = bound(reach / Math.max(1e-12, monthly));
    return { number: state.number, bucket: state.bucket, drought: state.drought, priorMaximum: state.priorMaximum,
      reachMemory: state.reachKey?.split("|").slice(-1)[0] ?? "insufficient completed months",
      stateTrials: jointCounter?.trials ?? 0, reachTrials: reachCounter?.trials ?? 0,
      bucketStageScore: monthly, withoutReachScore: monthly * bound(joint / Math.max(1e-12, monthly)),
      withReachScore: monthly * contextFactor, contextFactor, strictRank: strictRanks.get(state.number) ?? null };
  });
}

function update(counters: Counters, states: State[], actual: Set<number>) {
  for (const state of states) {
    const add = (map: Map<string, Counter>, key: string) => {
      const counter = map.get(key) ?? { trials: 0, hits: 0 };
      counter.trials++; counter.hits += Number(actual.has(state.number)); map.set(key, counter);
    };
    add(counters.bucket, String(state.bucket)); add(counters.stage, state.stageKey); add(counters.joint, state.jointKey);
    if (state.reachKey) add(counters.reach, state.reachKey);
  }
}

function normalizedRates(scores: number[]) {
  const rates = scores.map(() => 0); let active = scores.map((_, index) => index), remaining = 8;
  while (active.length) {
    const total = active.reduce((sum, index) => sum + scores[index], 0);
    const saturated = active.filter(index => total > 0 && scores[index] / total * remaining >= 1);
    if (!saturated.length) { active.forEach(index => rates[index] = total > 0 ? scores[index] / total * remaining : remaining / active.length); break; }
    saturated.forEach(index => rates[index] = 1); remaining -= saturated.length;
    const removed = new Set(saturated); active = active.filter(index => !removed.has(index));
  }
  return rates;
}

function listsFor(scores: BucketDroughtScore[], strict: number[], topK: number): Record<BucketDroughtPolicy, number[]> {
  const order = (key: "bucketStageScore" | "withoutReachScore" | "withReachScore", onlyStrict = false) => scores.filter(row => !onlyStrict || row.strictRank !== null)
    .slice().sort((left, right) => right[key] - left[key] || (onlyStrict ? left.strictRank! - right.strictRank! : left.number - right.number))
    .slice(0, topK).map(row => row.number);
  return { strict: strict.slice(0, topK), strictContext: order("withReachScore", true), bucketStage: order("bucketStageScore"), withoutReach: order("withoutReachScore"), withReach: order("withReachScore") };
}

function comparison(records: BucketDroughtAuditRecord[], id: BucketDroughtComparison["id"]): BucketDroughtComparison {
  records = id === "strict" ? records.filter(record => record.lists.strict.length > 0) : records;
  const differences = records.map(record => ({ month: record.month, value: id === "strict" ? record.hits.strictContext - record.hits.strict : record.hits.withReach - record.hits.withoutReach }));
  const average = mean(differences.map(row => row.value)), groups = new Map<string, number>();
  differences.forEach(row => groups.set(row.month, (groups.get(row.month) ?? 0) + row.value - average));
  const months = groups.size, trials = records.length;
  const se = months > 1 && trials ? Math.sqrt(months / (months - 1) * [...groups.values()].reduce((sum, value) => sum + value ** 2, 0) / trials ** 2) : null;
  const interval: [number, number] | null = se === null ? null : [average - BUCKET_AWARE_DROUGHT_POLICY.intervalZ * se, average + BUCKET_AWARE_DROUGHT_POLICY.intervalZ * se];
  const sufficient = trials >= BUCKET_AWARE_DROUGHT_POLICY.screenMinimumDraws && months >= BUCKET_AWARE_DROUGHT_POLICY.screenMinimumMonths;
  const aboveNeutral = id === "strict"
    ? mean(records.map(row => row.hits.strictContext - row.expectedStrictHits)) > 0
    : mean(records.map(row => row.hits.withReach - row.lists.withReach.length * NEUTRAL)) > 0 && mean(records.map(row => row.brier.withReach - row.brier.withoutReach)) < 0;
  return { id, trials, months, meanDifference: average, interval,
    status: !sufficient ? "insufficient" : interval && interval[0] > 0 && aboveNeutral ? "clears-retrospective-screen" : average > 0 ? "watch" : "retain-reference" };
}

export function analyzeBucketAwareDrought(input: BucketReachInput) {
  const profile = buildMonthlyBucketReach(input), prepared = prepareBucketReachHistory(input.history, input.targetDrawDate);
  const threshold = Math.max(1, Math.round(input.threshold ?? STRICT_DROUGHT_DEFAULT_THRESHOLD));
  const topK = Math.max(1, Math.min(45, Math.round(input.topK ?? 8)));
  const excludedMonths = new Set(prepared.excludedOpeningMonths), counters = makeCounters();
  const counts = Array<number>(45).fill(0), droughts = Array<number | null>(45).fill(null), priorMax = Array<number>(45).fill(0);
  const gaps = Array.from({ length: 45 }, () => Array<number>(8).fill(0));
  const records: BucketDroughtAuditRecord[] = [], prefix: Draw[] = [];
  let month = "", monthDraws = 0, priorCompletedMonths = 0, baselineDraws = 0, incompleteStageTargets = 0, observedStageDraws = 0;
  for (const draw of prepared.full) {
    const parts = parseDrawDateParts(draw.date)!, targetMonth = monthLabelFromDateParts(parts);
    const ordinal = countScheduledDrawsInMonth(targetMonth, parts.day), length = countScheduledDrawsInMonth(targetMonth);
    if (targetMonth !== month) { month = targetMonth; monthDraws = 0; counts.fill(0); }
    const completePrefix = monthDraws === ordinal - 1, baseline = !excludedMonths.has(month);
    const states = makeStates(counts, droughts, priorMax, gaps, priorCompletedMonths, ordinal, length);
    const actual = new Set([...draw.main, ...draw.supp]);
    if (baseline && completePrefix) {
      if (baselineDraws >= BUCKET_AWARE_DROUGHT_POLICY.warmupDraws) {
        const strict = computeStrictDroughtShortlist(prefix, prefix, { threshold }).rows;
        const scores = score(states, counters, new Map(strict.map(row => [row.number, row.strictRank!])));
        const lists = listsFor(scores, strict.map(row => row.number), topK);
        const hits = Object.fromEntries(BUCKET_DROUGHT_POLICIES.map(policy => [policy, lists[policy].filter(number => actual.has(number)).length])) as Record<BucketDroughtPolicy, number>;
        const brier = (key: "bucketStageScore" | "withoutReachScore" | "withReachScore") => mean(normalizedRates(scores.map(row => row[key])).map((p, index) => (p - Number(actual.has(index + 1))) ** 2));
        records.push({ date: draw.date, month, ordinal, trainingDraws: baselineDraws, priorCompletedMonths, lists, hits,
          expectedStrictHits: lists.strict.length * NEUTRAL,
          brier: { bucketStage: brier("bucketStageScore"), withoutReach: brier("withoutReachScore"), withReach: brier("withReachScore"), neutral: mean(states.map(row => (NEUTRAL - Number(actual.has(row.number))) ** 2)) },
          forecasts: scores });
      }
      update(counters, states, actual);
      observedStageDraws++;
    } else if (baseline) incompleteStageTargets++;
    for (let index = 0; index < 45; index++) {
      if (actual.has(index + 1)) { counts[index]++; droughts[index] = 0; }
      else if (droughts[index] !== null) droughts[index] = droughts[index]! + 1;
    }
    prefix.push(draw); monthDraws++;
    if (baseline) baselineDraws++;
    // A month joins reach memory only after its final scheduled result is known.
    if (baseline && ordinal === length && monthDraws === length) {
      for (let index = 0; index < 45; index++) {
        priorMax[index] = Math.max(priorMax[index], counts[index]);
        gaps[index] = gaps[index].map((gap, bucketIndex) => counts[index] >= bucketIndex + 1 ? 0 : gap + 1);
      }
      priorCompletedMonths++;
    }
  }
  const currentCounts = month === input.targetMonthLabel ? counts : Array<number>(45).fill(0);
  const strict = computeStrictDroughtShortlist(prepared.full, prepared.full, { threshold }).rows;
  const currentScores = score(makeStates(currentCounts, droughts, priorMax, gaps, priorCompletedMonths, input.targetDrawOrdinal, input.targetMonthExpectedDrawCount), counters, new Map(strict.map(row => [row.number, row.strictRank!])));
  const currentStageComplete = currentCounts.reduce((sum, count) => sum + count, 0) / 8 === input.targetDrawOrdinal - 1;
  const currentAvailable = currentStageComplete && observedStageDraws >= BUCKET_AWARE_DROUGHT_POLICY.warmupDraws;
  const currentLists = currentAvailable ? listsFor(currentScores, strict.map(row => row.number), topK)
    : { strict: [], strictContext: [], bucketStage: [], withoutReach: [], withReach: [] };
  const metrics = BUCKET_DROUGHT_POLICIES.map(policy => ({ policy, draws: records.length, averageHits: mean(records.map(row => row.hits[policy])),
    randomExpectedHits: policy === "strict" || policy === "strictContext" ? mean(records.map(row => row.expectedStrictHits)) : topK * NEUTRAL }));
  return { version: BUCKET_AWARE_DROUGHT_VERSION, profile, policy: BUCKET_AWARE_DROUGHT_POLICY, threshold, topK,
    records, metrics, currentScores, currentLists, incompleteStageTargets,
    currentStageComplete, currentAvailable,
    comparisons: [comparison(records, "strict"), comparison(records, "reach")],
    brier: { bucketStage: mean(records.map(row => row.brier.bucketStage)), withoutReach: mean(records.map(row => row.brier.withoutReach)), withReach: mean(records.map(row => row.brier.withReach)), neutral: mean(records.map(row => row.brier.neutral)) } };
}

export type BucketAwareDroughtResult = ReturnType<typeof analyzeBucketAwareDrought>;
