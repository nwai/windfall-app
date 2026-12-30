import { buildOddEvenRatioQuotas, type OddEvenRatioOption } from "./oddEvenRatios";
import { normalizeMainDigitCountRule, type MainDigitConstraintOptions } from "./endingDigitRules";
import { buildTerminalShapeQuotas, compositionFeasibleCount, terminalShapeSelectionError, type TerminalShapeQuotaOptions } from "./terminalShapeQuotas";
import { buildTerminalRunQuotas, selectedMaximalRuns, satisfiesTerminalRunRule, terminalRunAvailabilityError, terminalRunSelectionError, type TerminalRunRuleOptions } from "./terminalDigitRuns";
import { violatesRepeatedTerminalDigitFamilyRule, type NormalizedRepeatedTerminalDigitFamilyRule } from "./repeatedTerminalDigitFamilies";
import { MONTHLY_BUCKET_KEYS, type MonthlyBucketSets, type MonthlyFrequencyConstraints } from "./monthlyDrawSummary";
import { buildOgaDecileGate, type OgaForecastBiasOptions } from "./ogaDecileAcceptance";
import { monthlyDigitVectorFeasible } from "./terminalCompositionPlanner";
import { WINDFALL_DRAWN } from "./windfallDrawRule";

/**
 * Numbers in one candidate, which is also the most that can be forced into one. Taken
 * from the draw rule rather than written as 8 here, so the preflight, the panel readouts
 * and the generator cannot drift apart about what a candidate holds.
 */
const CANDIDATE_SIZE = WINDFALL_DRAWN;
import { analyzeRwR45OddEven } from "./rwr45OddEven";
import { matchesSelectedTerminalVector, selectedTerminalRuleError, selectedTerminalRuleSummary, type SelectedTerminalRule } from "./selectedTerminalRule";
import { prepareRwR45SelectedTerminal } from "./rwr45SelectedTerminal";

export type GenerationPreflightTarget = "forcedExcluded" | "ratios" | "terminalShapes" | "terminalRuns" | "selectedTerminal" | "endingDigits" | "overlap" | "stageIdm" | "monthlyOrigin" | "latestNeighbour" | "droughtGovernor" | "ogaForecast";
export interface GenerationPreflightIssue { message: string; target: GenerationPreflightTarget }
export interface GenerationSetRequirement {
  label: string;
  numbers: readonly number[];
  min: number;
  max?: number;
  target: GenerationPreflightTarget;
}
export interface ForcedRemoval { number: number; inclusionSources: string[]; exclusionSources: string[] }
export interface NumberRuleSource { label: string; numbers: readonly number[] }
export interface GenerationPreflightOptions {
  mode: "standard" | "rwr45";
  requested: number;
  forcedNumbers: readonly number[];
  excludedNumbers: readonly number[];
  excludeUnselected?: boolean;
  userSelectedNumbers?: readonly number[];
  ratios?: string[];
  ratioOptions?: OddEvenRatioOption[];
  shapes?: TerminalShapeQuotaOptions;
  runs?: TerminalRunRuleOptions;
  endingDigits?: MainDigitConstraintOptions[];
  repeatedFamilies?: NormalizedRepeatedTerminalDigitFamilyRule | null;
  requirements?: GenerationSetRequirement[];
  monthly?: { counts: MonthlyFrequencyConstraints; buckets: MonthlyBucketSets | null } | null;
  bypassedRules?: string[];
  ogaForecast?: OgaForecastBiasOptions;
  selectedTerminalRule?: SelectedTerminalRule;
  selectedTerminalError?: string;
  monthlyOriginError?: string;
  latestNeighbourExactCountError?: string | null;
}
export interface GenerationPreflight {
  mode: GenerationPreflightOptions["mode"];
  blockers: GenerationPreflightIssue[];
  notices: string[];
  eligibleCount: number;
  forcedNumbers: number[];
}

const validNumbers = (values: readonly number[] = []): number[] => [...new Set(values.filter((n) => Number.isInteger(n) && n >= 1 && n <= 45))];

export function removedForcedInclusions(inclusions: readonly NumberRuleSource[], exclusions: readonly NumberRuleSource[]): ForcedRemoval[] {
  const numbers = validNumbers(inclusions.flatMap((source) => [...source.numbers]));
  return numbers.map((number) => ({
    number,
    inclusionSources: inclusions.filter((source) => source.numbers.includes(number)).map((source) => source.label),
    exclusionSources: exclusions.filter((source) => source.numbers.includes(number)).map((source) => source.label),
  })).filter((row) => row.exclusionSources.length > 0).sort((a, b) => a.number - b.number);
}

export function analyzeGenerationPreflight(options: GenerationPreflightOptions): GenerationPreflight {
  const blockers: GenerationPreflightIssue[] = [], notices: string[] = [];
  const add = (target: GenerationPreflightTarget, message: string) => blockers.push({ target, message });
  if (options.monthlyOriginError) add("monthlyOrigin", options.monthlyOriginError);
  if (options.latestNeighbourExactCountError) add("latestNeighbour", options.latestNeighbourExactCountError);
  const excluded = new Set(validNumbers(options.excludedNumbers));
  const templateError = options.selectedTerminalError ?? selectedTerminalRuleError(options.selectedTerminalRule);
  if (templateError) add("selectedTerminal", templateError);
  if (options.selectedTerminalRule) notices.push(`Selected terminal rules: ${selectedTerminalRuleSummary(options.selectedTerminalRule)}.`);
  const available = Array.from({ length: 45 }, (_, i) => i + 1).filter((n) => !excluded.has(n));
  const forced = validNumbers(options.forcedNumbers), blockedForced = forced.filter((n) => excluded.has(n));
  if (blockedForced.length) add("forcedExcluded", `Forced inclusions also excluded: ${blockedForced.join(", ")}. Resolve the competing rules.`);
  if (forced.length > CANDIDATE_SIZE) add("forcedExcluded", `${forced.length} forced inclusions cannot fit in an ${CANDIDATE_SIZE}-number candidate.`);
  if (available.length < CANDIDATE_SIZE) add("forcedExcluded", `Only ${available.length} eligible numbers remain; each candidate needs ${CANDIDATE_SIZE} unique numbers.`);
  if (options.excludeUnselected && validNumbers(options.userSelectedNumbers).filter((n) => !excluded.has(n)).length < CANDIDATE_SIZE) {
    add("forcedExcluded", `Exclude unselected leaves fewer than ${CANDIDATE_SIZE} eligible selected numbers.`);
  }
  const cleanForced = forced.filter((n) => !excluded.has(n)), remainingSlots = Math.max(0, CANDIDATE_SIZE - cleanForced.length);
  const checkedRequirements: GenerationSetRequirement[] = [];
  const checkSet = ({ label, numbers, min, max = 8, target }: GenerationSetRequirement) => {
    checkedRequirements.push({ label, numbers, min, max, target });
    const eligible = validNumbers(numbers).filter((n) => !excluded.has(n));
    const set = new Set(eligible);
    const forcedInSet = cleanForced.filter((n) => set.has(n));
    const forcedHits = forcedInSet.length;
    const possible = Math.min(set.size, forcedHits + remainingSlots);
    if (min > max) add(target, `${label}: minimum ${min} exceeds maximum ${max}.`);
    else if (forcedHits > max) add(target, `${label}: ${forcedHits} forced numbers already exceed maximum ${max}.`);
    else if (min > possible) {
      // Naming the shortfall rather than only its size. "At most 2 can fit" left the
      // reader to work out which numbers counted and what was holding the rest back,
      // and the two causes need opposite fixes: too few of the rule's numbers survive
      // the exclusions, or the slots are already spoken for. Whichever is binding is
      // the one reported, since that is the one worth acting on.
      // Which cause to report. If fewer of the rule's numbers survive the exclusions than
      // the minimum needs, no amount of freeing slots can satisfy it, so that is the
      // binding fact however the slots stand. Only when enough are eligible is a slot
      // shortage what is actually stopping it.
      const slotsBind = set.size >= min;
      const held = forcedInSet.length ? ` (${forcedInSet.join(", ")})` : "";
      const detail = slotsBind
        ? remainingSlots === 0
          ? `Forced inclusions fill all ${CANDIDATE_SIZE} slots, and ${
            forcedHits === 0
              ? "none of them is one of its numbers"
              : `only ${forcedHits} of them ${forcedHits === 1 ? "is" : "are"} among its ${set.size} eligible numbers${held}`
          }, so no more can be added.`
          : `${forcedHits} of the forced numbers ${forcedHits === 1 ? "is" : "are"} among its ${
            set.size
          } eligible numbers${held}, and only ${remainingSlots} ${
            remainingSlots === 1 ? "slot is" : "slots are"
          } free.`
        // The list is always short enough to print: this branch is only reached when fewer
        // of the rule's numbers are eligible than its minimum, and a minimum cannot exceed
        // what a candidate holds, so there are at most CANDIDATE_SIZE - 1 of them.
        : `Only ${set.size} of its numbers ${
          set.size === 1 ? "is" : "are"
        } still eligible after exclusions${eligible.length ? ` (${eligible.join(", ")})` : ""}.`;
      add(target, `${label}: needs at least ${min}, and at most ${possible} can fit. ${detail}`);
    }
  };
  if (options.monthly) {
    const { counts, buckets } = options.monthly;
    const total = MONTHLY_BUCKET_KEYS.reduce((sum, key) => sum + Math.max(0, counts[key]), 0);
    if (total > CANDIDATE_SIZE) add("stageIdm", `Monthly bucket minimums total ${total}; only ${CANDIDATE_SIZE} candidate slots exist.`);
    if (!buckets && total > 0) notices.push("Monthly bucket state is unavailable; those count requirements cannot be checked yet.");
    if (buckets) {
      let neededSlots = 0;
      MONTHLY_BUCKET_KEYS.forEach((key, index) => {
        const min = Math.max(0, counts[key]);
        if (!min) return;
        checkSet({ label: `${index === 8 ? "8x+" : `${index}x`} monthly bucket`, numbers: [...buckets[key]], min, target: "stageIdm" });
        neededSlots += Math.max(0, min - cleanForced.filter((n) => buckets[key].has(n)).length);
      });
      if (total <= CANDIDATE_SIZE && neededSlots > remainingSlots) add("stageIdm", `Monthly minimums need ${neededSlots} additional numbers but forced inclusions leave only ${remainingSlots} slots.`);
    }
  }
  if (options.mode === "rwr45") {
    if (!blockers.length && options.selectedTerminalRule) {
      const prepared = prepareRwR45SelectedTerminal({
        rule: options.selectedTerminalRule, available, forced: cleanForced, ratios: options.ratios, ratioOptions: options.ratioOptions,
        monthly: options.monthly?.buckets ? { constraints: options.monthly.counts, buckets: options.monthly.buckets } : undefined,
      });
      if (prepared.error) add("selectedTerminal", prepared.error);
    }
    if (!blockers.length && options.ratios?.length) {
      const analysis = analyzeRwR45OddEven({
        ratios: options.ratios, ratioOptions: options.ratioOptions,
        eligibleNumbers: available, forcedNumbers: cleanForced,
        monthly: options.monthly?.buckets ? { constraints: options.monthly.counts, buckets: options.monthly.buckets } : undefined,
      });
      if (analysis.error) add("ratios", analysis.error);
    }
    notices.push("RwR45 honors active selected-number terminal templates, selected odd/even quotas across 7 full rows, hard inclusions/exclusions and enabled constructive Acceptance Needs. Without active templates or ratios, its original random coverage is unchanged. Separate terminal quotas and evidence weights are not applied.");
    if (options.bypassedRules?.length) notices.push(`Configured but bypassed: ${options.bypassedRules.join("; ")}.`);
    return { mode: options.mode, blockers, notices, eligibleCount: available.length, forcedNumbers: forced };
  }
  const ogaError = buildOgaDecileGate(options.ogaForecast).error;
  if (options.ogaForecast?.enabled && ogaError) add("ogaForecast", ogaError);
  options.requirements?.forEach(checkSet);
  for (let i = 0; i < checkedRequirements.length; i++) {
    for (let j = i + 1; j < checkedRequirements.length; j++) {
      const a = checkedRequirements[i], b = checkedRequirements[j];
      const aSet = new Set(a.numbers), bSet = new Set(b.numbers);
      const aNeed = Math.max(0, a.min - cleanForced.filter((n) => aSet.has(n)).length);
      const bNeed = Math.max(0, b.min - cleanForced.filter((n) => bSet.has(n)).length);
      const overlap = available.filter((n) => aSet.has(n) && bSet.has(n) && !cleanForced.includes(n)).length;
      if (aNeed + bNeed - overlap > remainingSlots) add(a.target, `${a.label} and ${b.label} need more distinct numbers than the ${remainingSlots} remaining slots allow.`);
    }
  }
  const digitBounds = Array.from({ length: 10 }, (_, digit) => {
    const rule = normalizeMainDigitCountRule(options.endingDigits?.[digit]);
    const min = rule && rule.mode !== "atMost" ? rule.count : 0;
    const max = rule && rule.mode !== "atLeast" ? rule.count : 8;
    if (rule) checkSet({ label: `${digit}-ending rule`, numbers: available.filter((n) => n % 10 === digit), min, max, target: "endingDigits" });
    return { min, max };
  });
  const shapes = options.shapes?.enabled ? options.shapes : undefined;
  const runs = options.runs?.enabled ? options.runs : undefined;
  if (shapes) { const error = terminalShapeSelectionError(shapes); if (error) add("terminalShapes", error); }
  if (runs) {
    const error = terminalRunSelectionError(runs) ?? terminalRunAvailabilityError(runs, available, cleanForced);
    if (error) add("terminalRuns", error);
  }
  if (!blockers.length) {
    // Reuse the engine's structural integer-allocation check; no random trial or historical result is invented.
    const requested = Math.max(1, Math.trunc(options.requested));
    const ratios = buildOddEvenRatioQuotas(requested, options.ratios ?? [], options.ratioOptions);
    const shapeQuotas = shapes ? buildTerminalShapeQuotas(requested, shapes) : { "*": requested };
    const repeatedRule = options.repeatedFamilies;
    const repeatedAllowed = repeatedRule?.scope === "mainAndSupp" ? (count: number) => !violatesRepeatedTerminalDigitFamilyRule(count, repeatedRule) : undefined;
    const vectorNumbers = (vector: number[]) => vector.flatMap((count, digit) => count ? [digit || 10] : []);
    const vectorAllowed = (vector: number[]) => (!runs || satisfiesTerminalRunRule(vectorNumbers(vector), runs))
      && matchesSelectedTerminalVector(vector, options.selectedTerminalRule)
      && monthlyDigitVectorFeasible(vector, available, cleanForced, options.monthly);
    const needsCompositionCheck = !!options.selectedTerminalRule || !!shapes || !!runs || !!options.ratios?.length || !!repeatedAllowed || digitBounds.some((bound) => bound.min > 0 || bound.max < 8);
    if (needsCompositionCheck && compositionFeasibleCount(requested, ratios, shapeQuotas, available, cleanForced, digitBounds, repeatedAllowed, vectorAllowed) < requested) {
      add(options.selectedTerminalRule ? "selectedTerminal" : runs ? "terminalRuns" : shapes ? "terminalShapes" : options.ratios?.length ? "ratios" : "endingDigits", "Selected odd/even, terminal composition (including selected-number templates), monthly bucket minimums and hard number rules cannot jointly fill the requested allocation. Review forced inclusions and selected counts/shapes/runs.");
    } else if (runs?.mode === "allocation") {
      const targets = buildTerminalRunQuotas(requested, runs);
      const feasible = compositionFeasibleCount(requested, ratios, targets, available, cleanForced, digitBounds, repeatedAllowed,
        (vector) => (!shapes || !!shapeQuotas[vector.filter(Boolean).sort((a, b) => b - a).join("+")])
          && matchesSelectedTerminalVector(vector, options.selectedTerminalRule)
          && monthlyDigitVectorFeasible(vector, available, cleanForced, options.monthly),
        (vector) => selectedMaximalRuns(vectorNumbers(vector), runs));
      if (feasible < requested) add("terminalRuns", "Exact terminal run allocations conflict with selected ratios, shapes or hard number rules.");
    }
  }
  return { mode: options.mode, blockers, notices, eligibleCount: available.length, forcedNumbers: forced };
}

export const generationPreflightTrace = (result: GenerationPreflight): string[] => [
  `[TRACE] Pre-generation conflict summary: ${result.mode}; eligible ${result.eligibleCount}/45; forced [${result.forcedNumbers.join(", ") || "none"}]; ${result.blockers.length ? `BLOCKED: ${result.blockers.map((row) => row.message).join(" | ")}` : "no known conflict detected (not a complete feasibility proof)"}.`,
  ...result.notices.map((notice) => `[TRACE] Pre-generation notice: ${notice}`),
];
