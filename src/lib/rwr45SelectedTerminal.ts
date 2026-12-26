import type { CandidateSet } from "../types";
import { followsWindfallDrawRule } from "./windfallDrawRule";
import { compositionFeasibleCount } from "./terminalShapeQuotas";
import { MONTHLY_BUCKET_KEYS, type MonthlyBucketSets, type MonthlyFrequencyConstraints } from "./monthlyDrawSummary";
import { monthlyDigitVectorFeasible } from "./terminalCompositionPlanner";
import { buildOddEvenRatioQuotas, candidateOddEvenRatio, type OddEvenRatioOption } from "./oddEvenRatios";
import { matchesSelectedTerminalRule, matchesSelectedTerminalVector, selectedTerminalRuleError, type SelectedTerminalRule } from "./selectedTerminalRule";
import { isActiveTerminalDigitBoost, TERMINAL_DIGIT_SELECTION_FACTOR, type TerminalDigitSelectionBoost } from "./terminalDigitSelectionBoost";
import { weightedSampleWithoutReplacement } from "./weightedSample";

interface Options {
  rule: SelectedTerminalRule;
  available: number[];
  forced: number[];
  ratios?: readonly string[];
  ratioOptions?: readonly OddEvenRatioOption[];
  terminalDigitBoost?: TerminalDigitSelectionBoost;
  monthly?: { constraints: MonthlyFrequencyConstraints; buckets: MonthlyBucketSets };
}

const shuffle = <T,>(values: readonly T[], rng: () => number): T[] => {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const raw = rng();
    const j = Math.floor(Math.min(0.999999999999, Math.max(0, Number.isFinite(raw) ? raw : 0)) * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};

export function prepareRwR45SelectedTerminal(options: Options) {
  const quotas = buildOddEvenRatioQuotas(7, [...options.ratios ?? []], options.ratioOptions ? [...options.ratioOptions] : undefined);
  const vectors: number[][] = [];
  let error = selectedTerminalRuleError(options.rule) ?? undefined;
  if (!error) {
    const feasible = compositionFeasibleCount(7, quotas, { "*": 7 }, options.available, options.forced,
      Array.from({ length: 10 }, () => ({ min: 0, max: 8 })), undefined, (vector) => {
        if (!matchesSelectedTerminalVector(vector, options.rule)) return false;
        const odd = vector.reduce((sum, count, digit) => sum + (digit % 2 ? count : 0), 0);
        if (Object.keys(quotas).length && !(quotas[`${odd}:${8 - odd}`] > 0)) return false;
        if (!monthlyDigitVectorFeasible(vector, options.available, options.forced,
          options.monthly ? { counts: options.monthly.constraints, buckets: options.monthly.buckets } : undefined)) return false;
        vectors.push([...vector]);
        return true;
      });
    if (feasible < 7) error = "Selected terminal template conflicts with active odd/even allocations, forced inclusions, exclusions or monthly bucket minimums; no rules were relaxed";
  }
  return { vectors, quotas, error };
}

// Integer flow allocates remaining digit counts to monthly minimums plus spare slots.
// Each number belongs to one bucket, so the resulting cell choices cannot duplicate it.
function constructRow(vector: number[], options: Options, mainUse: Map<number, number>, totalUse: Map<number, number>, rng: () => number): CandidateSet | null {
  const forced = new Set(options.forced), remaining = 8 - forced.size;
  const groups = MONTHLY_BUCKET_KEYS.map((key) => ({ numbers: [] as number[], minimum: options.monthly?.constraints[key] ?? 0 }));
  groups.push({ numbers: [], minimum: 0 });
  for (const number of options.available) {
    const group = options.monthly ? MONTHLY_BUCKET_KEYS.findIndex((key) => options.monthly!.buckets[key].has(number)) : -1;
    groups[group < 0 ? 9 : group].numbers.push(number);
  }
  const deficits = groups.map((group) => Math.max(0, group.minimum - group.numbers.filter((n) => forced.has(n)).length));
  const free = 21, sink = 22;
  const capacity = Array.from({ length: 23 }, () => Array<number>(23).fill(0));
  vector.forEach((count, digit) => { capacity[0][1 + digit] = count - options.forced.filter((n) => n % 10 === digit).length; });
  groups.forEach((group, bucket) => {
    group.numbers.filter((n) => !forced.has(n)).forEach((n) => capacity[n % 10 + 1][11 + bucket]++);
    capacity[11 + bucket][sink] = deficits[bucket];
    capacity[11 + bucket][free] = remaining;
  });
  capacity[free][sink] = remaining - deficits.reduce((a, b) => a + b, 0);
  if (capacity[free][sink] < 0 || capacity[0].some((n) => n < 0)) return null;
  const original = capacity.map((row) => [...row]);
  const nodeOrder = shuffle(Array.from({ length: 22 }, (_, i) => i + 1), rng);
  let flow = 0;
  while (flow < remaining) {
    const parent = Array<number>(23).fill(-1), queue = [0]; parent[0] = 0;
    for (let cursor = 0; cursor < queue.length && parent[sink] < 0; cursor++) {
      for (const next of nodeOrder) if (parent[next] < 0 && capacity[queue[cursor]][next] > 0) {
        parent[next] = queue[cursor]; queue.push(next);
      }
    }
    if (parent[sink] < 0) return null;
    let amount = remaining - flow;
    for (let n = sink; n; n = parent[n]) amount = Math.min(amount, capacity[parent[n]][n]);
    for (let n = sink; n; n = parent[n]) { capacity[parent[n]][n] -= amount; capacity[n][parent[n]] += amount; }
    flow += amount;
  }
  const selected: number[] = [];
  groups.forEach((group, bucket) => {
    for (let digit = 0; digit < 10; digit++) {
      const count = original[digit + 1][11 + bucket] - capacity[digit + 1][11 + bucket];
      selected.push(...shuffle(group.numbers.filter((n) => !forced.has(n) && n % 10 === digit), rng)
        .sort((a, b) => (totalUse.get(a) ?? 0) - (totalUse.get(b) ?? 0)).slice(0, count));
    }
  });
  const freeNumbers = shuffle(selected, rng).sort((a, b) => (mainUse.get(a) ?? 0) - (mainUse.get(b) ?? 0));
  const mainSlots = Math.max(0, 6 - options.forced.length);
  const row = {
    main: [...options.forced.slice(0, 6), ...freeNumbers.slice(0, mainSlots)].sort((a, b) => a - b),
    supp: [...options.forced.slice(6, 8), ...freeNumbers.slice(mainSlots)].sort((a, b) => a - b),
    trace: ["STC-1 selected terminal template honored across all 8 numbers; not forced source-number selection."],
  };
  const numbers = [...row.main, ...row.supp];
  return followsWindfallDrawRule(row.main, row.supp)
    && matchesSelectedTerminalRule(numbers, options.rule)
    && groups.every((group) => group.numbers.filter((n) => numbers.includes(n)).length >= group.minimum) ? row : null;
}

export function applyRwR45SelectedTerminal(initial: CandidateSet[], options: Options, rng: () => number) {
  const prepared = prepareRwR45SelectedTerminal(options);
  if (prepared.error) return { candidates: [], rebuiltRows: 0, error: prepared.error };
  const mainUse = new Map<number, number>(), totalUse = new Map<number, number>();
  const track = (row: CandidateSet, change: number) => {
    row.main.forEach((n) => mainUse.set(n, (mainUse.get(n) ?? 0) + change));
    [...row.main, ...row.supp].forEach((n) => totalUse.set(n, (totalUse.get(n) ?? 0) + change));
  };
  initial.forEach((row) => track(row, 1));
  const candidates: CandidateSet[] = [];
  let rebuiltRows = 0;
  for (const original of initial) {
    if (matchesSelectedTerminalRule([...original.main, ...original.supp], options.rule)) { candidates.push(original); continue; }
    track(original, -1);
    const ratio = candidateOddEvenRatio(original);
    const vectors = prepared.vectors.filter((vector) => !Object.keys(prepared.quotas).length
      || `${vector.reduce((sum, count, digit) => sum + (digit % 2 ? count : 0), 0)}:${vector.reduce((sum, count, digit) => sum + (digit % 2 ? 0 : count), 0)}` === ratio);
    const boost = options.terminalDigitBoost;
    const vector = isActiveTerminalDigitBoost(boost)
      ? vectors[weightedSampleWithoutReplacement(vectors.map((_, index) => index),
        vectors.map(counts => TERMINAL_DIGIT_SELECTION_FACTOR ** boost.digits.reduce((sum, digit) => sum + counts[digit], 0)), 1, rng)[0]]
      : shuffle(vectors, rng)[0];
    const row = vector ? constructRow(vector, options, mainUse, totalUse, rng) : null;
    if (!row) return { candidates: [], rebuiltRows, error: "Selected terminal construction failed its final check; no noncompliant rows were displayed" };
    candidates.push(row); track(row, 1); rebuiltRows++;
  }
  return { candidates, rebuiltRows, error: undefined };
}
