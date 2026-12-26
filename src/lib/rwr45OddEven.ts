import { followsWindfallDrawRule } from "./windfallDrawRule";
import type { CandidateSet } from "../types";
import { MONTHLY_BUCKET_KEYS, type MonthlyBucketSets, type MonthlyFrequencyConstraints } from "./monthlyDrawSummary";
import { buildOddEvenRatioQuotas, candidateOddEvenRatio, parseOddEvenRatio, type OddEvenRatioOption } from "./oddEvenRatios";
import { isActiveTerminalDigitBoost, sampleSelectedEndings, type TerminalDigitSelectionBoost } from "./terminalDigitSelectionBoost";

export interface RwR45OddEvenOptions {
  ratios: readonly string[];
  ratioOptions?: readonly OddEvenRatioOption[];
  eligibleNumbers: readonly number[];
  forcedNumbers: readonly number[];
  terminalDigitBoost?: TerminalDigitSelectionBoost;
  monthly?: { constraints: MonthlyFrequencyConstraints; buckets: MonthlyBucketSets };
}

interface NumberGroup { numbers: number[]; minimum: number }
interface Allocation { odd: number; even: number }

const oddCount = (numbers: readonly number[]) => numbers.filter((n) => n % 2 === 1).length;
const integerMinimum = (value: number) => Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
const index = (rng: () => number, length: number) => {
  const value = rng();
  return Math.floor(Math.min(0.999999999999, Math.max(0, Number.isFinite(value) ? value : 0)) * length);
};
const shuffle = <T,>(values: readonly T[], rng: () => number): T[] => {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = index(rng, i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};
const sorted = (numbers: readonly number[]) => [...numbers].sort((a, b) => a - b);

function numberGroups(options: RwR45OddEvenOptions): NumberGroup[] {
  if (!options.monthly) return [{ numbers: [...options.eligibleNumbers], minimum: 0 }];
  const assigned = new Set<number>();
  const groups = MONTHLY_BUCKET_KEYS.map((key) => {
    const numbers = options.eligibleNumbers.filter((n) => !assigned.has(n) && options.monthly!.buckets[key].has(n));
    numbers.forEach((n) => assigned.add(n));
    return { numbers, minimum: integerMinimum(options.monthly!.constraints[key]) };
  });
  groups.push({ numbers: options.eligibleNumbers.filter((n) => !assigned.has(n)), minimum: 0 });
  return groups;
}

// Exact bounded integer allocation over bucket/parity counts; no random feasibility trials.
function rowPlan(options: RwR45OddEvenOptions, targetOdd: number) {
  const forced = new Set(options.forcedNumbers);
  const groups = numberGroups(options).map((group) => {
    const free = group.numbers.filter((n) => !forced.has(n));
    return {
      odd: free.filter((n) => n % 2 === 1),
      even: free.filter((n) => n % 2 === 0),
      minimum: Math.max(0, group.minimum - group.numbers.filter((n) => forced.has(n)).length),
    };
  });
  const slots = 8 - forced.size, odds = targetOdd - oddCount(options.forcedNumbers);
  const memo = new Map<string, boolean>();
  const choices = (groupIndex: number, remaining: number, oddRemaining: number): Allocation[] => {
    const group = groups[groupIndex];
    const result: Allocation[] = [];
    for (let odd = 0; odd <= Math.min(group.odd.length, remaining, oddRemaining); odd++) {
      for (let even = 0; even <= Math.min(group.even.length, remaining - odd, remaining - oddRemaining); even++) {
        if (odd + even >= group.minimum) result.push({ odd, even });
      }
    }
    return result;
  };
  const feasible = (groupIndex: number, remaining: number, oddRemaining: number): boolean => {
    if (remaining < 0 || oddRemaining < 0 || oddRemaining > remaining) return false;
    if (groupIndex === groups.length) return remaining === 0 && oddRemaining === 0;
    const key = `${groupIndex}:${remaining}:${oddRemaining}`;
    const cached = memo.get(key);
    if (cached !== undefined) return cached;
    const result = choices(groupIndex, remaining, oddRemaining).some(({ odd, even }) => feasible(groupIndex + 1, remaining - odd - even, oddRemaining - odd));
    memo.set(key, result);
    return result;
  };
  return { groups, slots, odds, choices, feasible };
}

export function analyzeRwR45OddEven(options: RwR45OddEvenOptions): { quotas: Record<string, number>; error?: string } {
  const ratios = [...new Set(options.ratios.map((ratio) => ratio.trim()).filter(Boolean))];
  const invalid = ratios.find((ratio) => {
    const parsed = parseOddEvenRatio(ratio);
    return !parsed || parsed.total !== 8;
  });
  if (invalid) return { quotas: {}, error: `RwR45 odd/even ratio ${invalid} is invalid; ratios must total 8 (mains + supps).` };
  const quotas = buildOddEvenRatioQuotas(7, ratios, options.ratioOptions ? [...options.ratioOptions] : undefined);
  for (const [ratio, count] of Object.entries(quotas)) {
    if (count <= 0) continue;
    const plan = rowPlan(options, parseOddEvenRatio(ratio)!.odd);
    if (!plan.feasible(0, plan.slots, plan.odds)) return {
      quotas,
      error: `RwR45 cannot fill ${ratio} for its ${count} allocated row${count === 1 ? "" : "s"} while honoring forced inclusions, exclusions and active monthly bucket minimums. Change the competing settings; no unconstrained rows were substituted.`,
    };
  }
  return { quotas };
}

// First try a parity-aware global main partition, preserving the original leftover supp pool.
function globalPartition(options: RwR45OddEvenOptions, targets: number[], rng: () => number): CandidateSet[] | null {
  const forcedMain = options.forcedNumbers.slice(0, 6), forcedSupp = options.forcedNumbers.slice(6, 8);
  const forced = new Set(options.forcedNumbers);
  const free = options.eligibleNumbers.filter((n) => !forced.has(n));
  const odds = free.filter((n) => n % 2 === 1), evens = free.filter((n) => n % 2 === 0);
  const mainSlots = 6 - forcedMain.length, suppSlots = 2 - forcedSupp.length;
  const totalSlots = 7 * mainSlots, forcedOdd = oddCount(options.forcedNumbers);
  const possibilities: { totalOdd: number; bounds: { min: number; max: number }[] }[] = [];
  for (let totalOdd = Math.max(0, totalSlots - evens.length); totalOdd <= Math.min(totalSlots, odds.length); totalOdd++) {
    const leftoverOdd = odds.length - totalOdd, leftoverEven = evens.length - (totalSlots - totalOdd);
    const suppOddMin = Math.max(0, suppSlots - leftoverEven), suppOddMax = Math.min(suppSlots, leftoverOdd);
    if (suppOddMin > suppOddMax) continue;
    const bounds = targets.map((target) => ({
      min: Math.max(0, target - forcedOdd - suppOddMax),
      max: Math.min(mainSlots, target - forcedOdd - suppOddMin),
    }));
    if (bounds.every(({ min, max }) => min <= max)
      && bounds.reduce((sum, b) => sum + b.min, 0) <= totalOdd
      && bounds.reduce((sum, b) => sum + b.max, 0) >= totalOdd) possibilities.push({ totalOdd, bounds });
  }
  if (!possibilities.length) return null;
  const { totalOdd, bounds } = possibilities[index(rng, possibilities.length)];
  const mainOddCounts: number[] = [];
  let remainingOdd = totalOdd;
  bounds.forEach((bound, row) => {
    const rest = bounds.slice(row + 1);
    const min = Math.max(bound.min, remainingOdd - rest.reduce((sum, b) => sum + b.max, 0));
    const max = Math.min(bound.max, remainingOdd - rest.reduce((sum, b) => sum + b.min, 0));
    const count = min + index(rng, max - min + 1);
    mainOddCounts.push(count);
    remainingOdd -= count;
  });
  const boost = options.terminalDigitBoost;
  const partition = (pool: number[], mainCount: number) => {
    if (!isActiveTerminalDigitBoost(boost) || !suppSlots) return shuffle(pool, rng);
    const leftover = sampleSelectedEndings(pool, pool.length - mainCount, rng, boost);
    return [...shuffle(pool.filter(number => !leftover.includes(number)), rng), ...leftover];
  };
  const shuffledOdds = partition(odds, totalOdd), shuffledEvens = partition(evens, totalSlots - totalOdd);
  const suppOdds = shuffledOdds.slice(totalOdd), suppEvens = shuffledEvens.slice(totalSlots - totalOdd);
  let oddCursor = 0, evenCursor = 0;
  return targets.map((target, row) => {
    const count = mainOddCounts[row], suppOdd = target - forcedOdd - count;
    const main = [...forcedMain, ...shuffledOdds.slice(oddCursor, oddCursor + count), ...shuffledEvens.slice(evenCursor, evenCursor + mainSlots - count)];
    oddCursor += count;
    evenCursor += mainSlots - count;
    const pick = (pool: number[], count: number) => isActiveTerminalDigitBoost(boost)
      ? sampleSelectedEndings(pool, count, rng, boost) : shuffle(pool, rng).slice(0, count);
    const supp = [...forcedSupp, ...pick(suppOdds, suppOdd), ...pick(suppEvens, suppSlots - suppOdd)];
    return { main: sorted(main), supp: sorted(supp), trace: ["PNUaRW45 parity-aware global partition; selected odd/even ratio checked across all 8 numbers."] };
  });
}

function meetsMonthly(candidate: CandidateSet, options: RwR45OddEvenOptions): boolean {
  const numbers = new Set([...candidate.main, ...candidate.supp]);
  return numberGroups(options).every((group) => group.numbers.filter((n) => numbers.has(n)).length >= group.minimum);
}

export function generateRwR45OddEven(options: RwR45OddEvenOptions, rng: () => number) {
  const analysis = analyzeRwR45OddEven(options);
  if (analysis.error) return { candidates: [] as CandidateSet[], quotas: analysis.quotas, error: analysis.error, rebuiltRows: 0, partitioned: false };
  const targets = shuffle(Object.entries(analysis.quotas).flatMap(([ratio, count]) => Array<number>(count).fill(parseOddEvenRatio(ratio)!.odd)), rng);
  const partition = globalPartition(options, targets, rng);
  const candidates: CandidateSet[] = [];
  const mainUse = new Map<number, number>(), totalUse = new Map<number, number>();
  partition?.forEach((row) => {
    row.main.forEach((n) => mainUse.set(n, (mainUse.get(n) ?? 0) + 1));
    [...row.main, ...row.supp].forEach((n) => totalUse.set(n, (totalUse.get(n) ?? 0) + 1));
  });
  let rebuiltRows = 0;
  for (const [rowIndex, target] of targets.entries()) {
    const original = partition?.[rowIndex];
    if (original && meetsMonthly(original, options)) {
      candidates.push(original);
      continue;
    }
    rebuiltRows++;
    if (original) {
      original.main.forEach((n) => mainUse.set(n, (mainUse.get(n) ?? 0) - 1));
      [...original.main, ...original.supp].forEach((n) => totalUse.set(n, (totalUse.get(n) ?? 0) - 1));
    }
    const plan = rowPlan(options, target);
    let remaining = plan.slots, oddRemaining = plan.odds;
    const selected: number[] = [];
    for (let groupIndex = 0; groupIndex < plan.groups.length; groupIndex++) {
      const feasible = plan.choices(groupIndex, remaining, oddRemaining)
        .filter(({ odd, even }) => plan.feasible(groupIndex + 1, remaining - odd - even, oddRemaining - odd));
      const allocation = feasible[index(rng, feasible.length)];
      const group = plan.groups[groupIndex];
      for (const [pool, count] of [[group.odd, allocation.odd], [group.even, allocation.even]] as const) {
        const boost = options.terminalDigitBoost;
        const ordered = isActiveTerminalDigitBoost(boost) ? sampleSelectedEndings(pool, pool.length, rng, boost) : shuffle(pool, rng);
        selected.push(...ordered.sort((a, b) => (totalUse.get(a) ?? 0) - (totalUse.get(b) ?? 0)).slice(0, count));
      }
      remaining -= allocation.odd + allocation.even;
      oddRemaining -= allocation.odd;
    }
    const free = shuffle(selected, rng).sort((a, b) => (mainUse.get(a) ?? 0) - (mainUse.get(b) ?? 0));
    const mainSlots = 6 - Math.min(6, options.forcedNumbers.length);
    const candidate: CandidateSet = {
      main: sorted([...options.forcedNumbers.slice(0, 6), ...free.slice(0, mainSlots)]),
      supp: sorted([...options.forcedNumbers.slice(6, 8), ...free.slice(mainSlots)]),
      trace: ["PNUaRW45 joint odd/even and monthly row-safe construction; feasible bucket/parity counts are randomly chosen, lower-use eligible numbers are preferred with random ties, and main-role assignment prefers lower main use. Global main reuse is permitted, never within-row duplicates."],
    };
    candidate.main.forEach((n) => mainUse.set(n, (mainUse.get(n) ?? 0) + 1));
    [...candidate.main, ...candidate.supp].forEach((n) => totalUse.set(n, (totalUse.get(n) ?? 0) + 1));
    candidates.push(candidate);
  }
  // Defensive final invariant: never return a row that silently relaxed a requested rule.
  const actual = candidates.reduce<Record<string, number>>((counts, row) => {
    const ratio = candidateOddEvenRatio(row);
    counts[ratio] = (counts[ratio] ?? 0) + 1;
    return counts;
  }, {});
  const valid = candidates.length === 7 && Object.entries(analysis.quotas).every(([ratio, count]) => (actual[ratio] ?? 0) === count)
    && candidates.every((row) => followsWindfallDrawRule(row.main, row.supp)
      && [...row.main, ...row.supp].every((n) => options.eligibleNumbers.includes(n))
      && options.forcedNumbers.every((n) => row.main.includes(n) || row.supp.includes(n)) && meetsMonthly(row, options));
  return { candidates: valid ? candidates : [], quotas: analysis.quotas, rebuiltRows, partitioned: !!partition,
    error: valid ? undefined : "RwR45 odd/even construction failed its final constraint check; no rows were displayed." };
}
