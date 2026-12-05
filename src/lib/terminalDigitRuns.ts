import type { Draw } from "../types";
import { datePartsToIso, isScheduledDrawDate, parseDrawDateParts } from "./planningDrawContext";
import { strictValidateDraws } from "./strictDrawValidation";
import { sortDrawsChronologically } from "./recentDraws";
import { buildOddEvenRatioQuotas } from "./oddEvenRatios";
import { TERMINAL_REPETITION_SHAPES, terminalRepetitionShape, type TerminalShapeOption } from "./terminalShapeQuotas";
export const TERMINAL_RUN_RULE_VERSION = "TRQ-2";
export const TERMINAL_RUN_SHAPE_LINK_VERSION = "TRSL-1";

export interface TerminalDigitRun { key: string; digits: number[]; coveredNumbers: number }
export interface TerminalRunOption {
  run: string;
  digits: number[];
  count: number;
  percent: number;
  expectedPercent: number;
  latestOccurrence?: { date: string; drawNumber: number | null } | null;
}
export interface TerminalRunRuleOptions {
  enabled: boolean;
  mode: "allocation" | "requireAll";
  selectedRuns: string[];
  runOptions: TerminalRunOption[];
  useAllObservedRuns?: boolean;
  allocationBasis?: "history" | "equal";
  finalRequested?: number;
}

export function maximalTerminalDigitRuns(numbers: readonly number[]): TerminalDigitRun[] {
  const endings = numbers.filter((n) => Number.isInteger(n) && n >= 1 && n <= 45).map((n) => n % 10);
  const present = new Set(endings);
  const runs: number[][] = [];
  if (present.size === 10) runs.push(Array.from({ length: 10 }, (_, digit) => digit));
  else for (let start = 0; start < 10; start++) {
    if (!present.has(start) || present.has((start + 9) % 10)) continue;
    const digits = [start];
    for (let next = (start + 1) % 10; present.has(next); next = (next + 1) % 10) digits.push(next);
    if (digits.length >= 2) runs.push(digits);
  }
  return runs.map((digits) => ({ key: digits.join("-"), digits,
    coveredNumbers: endings.filter((digit) => digits.includes(digit)).length }));
}

const choose = (n: number, k: number): number => {
  let result = 1;
  for (let i = 1; i <= k; i++) result = result * (n - i + 1) / i;
  return Math.round(result);
};
const familySizes = Array.from({ length: 10 }, (_, d) => d >= 1 && d <= 5 ? 5 : 4);

// Exact presence of every run digit and absence of both neighbours. No sampled draws.
export function exactMaximalRunPercent(digits: readonly number[]): number {
  const required = new Set(digits), forbidden = new Set([(digits[0] + 9) % 10, (digits[digits.length - 1] + 1) % 10]);
  let polynomial = [1, ...Array<number>(8).fill(0)];
  for (let digit = 0; digit < 10; digit++) {
    const next = Array<number>(9).fill(0);
    const minimum = required.has(digit) ? 1 : 0;
    const maximum = forbidden.has(digit) ? 0 : familySizes[digit];
    for (let used = 0; used <= 8; used++) for (let count = minimum; count <= maximum && used + count <= 8; count++) {
      next[used + count] += polynomial[used] * choose(familySizes[digit], count);
    }
    polynomial = next;
  }
  return polynomial[8] / choose(45, 8) * 100;
}

const possibleRuns = Array.from({ length: 7 }, (_, i) => i + 2).flatMap((length) =>
  Array.from({ length: 10 }, (_, start) => Array.from({ length }, (_, i) => (start + i) % 10)));
const runKeys = new Set(possibleRuns.map((digits) => digits.join("-")));
const expected = new Map(possibleRuns.map((digits) => [digits.join("-"), exactMaximalRunPercent(digits)]));

export function observedTerminalRunKeys(options: TerminalRunOption[]): string[] {
  return [...new Set(options.filter((row) => runKeys.has(row.run) && Number.isInteger(row.count) && row.count > 0).map((row) => row.run))];
}

function validTerminalRunDraws(draws: Draw[]): Draw[] {
  const dates = new Set<string>();
  return sortDrawsChronologically(strictValidateDraws(draws).filter((draw) => {
    const date = parseDrawDateParts(draw.date);
    if (draw.isSimulated || !date || !isScheduledDrawDate(date)) return false;
    const key = `${date.year}-${date.month}-${date.day}`;
    if (dates.has(key)) return false;
    dates.add(key);
    return true;
  }));
}

export function terminalRunEvidence(draws: Draw[], numberingHistory: Draw[] = draws) {
  const valid = validTerminalRunDraws(draws);
  const numbered = numberingHistory === draws ? valid : validTerminalRunDraws(numberingHistory);
  const drawNumbers = new Map(numbered.map((draw, index) => [datePartsToIso(parseDrawDateParts(draw.date)!), index + 1]));
  const counts = new Map<string, number>();
  const latest = new Map<string, { date: string; drawNumber: number | null }>();
  valid.forEach((draw) => {
    const date = datePartsToIso(parseDrawDateParts(draw.date)!);
    maximalTerminalDigitRuns([...draw.main, ...draw.supp]).forEach(({ key }) => {
      counts.set(key, (counts.get(key) ?? 0) + 1);
      latest.set(key, { date, drawNumber: drawNumbers.get(date) ?? null });
    });
  });
  return { draws: valid.length, options: possibleRuns.map((digits): TerminalRunOption => {
    const run = digits.join("-"), count = counts.get(run) ?? 0;
    return { run, digits, count, percent: valid.length ? count / valid.length * 100 : 0,
      expectedPercent: expected.get(run)!, latestOccurrence: latest.get(run) ?? null };
  }) };
}

export function linkedTerminalShapeEvidence(draws: Draw[], options: TerminalRunRuleOptions) {
  const valid = validTerminalRunDraws(draws), counts = new Map<string, number>();
  const selectionError = terminalRunSelectionError({ ...options, enabled: true });
  let matchingDraws = 0;
  if (!selectionError) valid.forEach((draw) => {
    const numbers = [...draw.main, ...draw.supp];
    if (!satisfiesTerminalRunRule(numbers, { ...options, enabled: true })) return;
    const shape = terminalRepetitionShape(numbers);
    if (!shape) return;
    // A draw with several selected separate runs still contributes one shape observation.
    matchingDraws++;
    counts.set(shape, (counts.get(shape) ?? 0) + 1);
  });
  const shapeOptions: TerminalShapeOption[] = TERMINAL_REPETITION_SHAPES.map((shape) => ({
    shape, count: counts.get(shape) ?? 0, percent: matchingDraws ? (counts.get(shape) ?? 0) / matchingDraws * 100 : 0,
  }));
  const error = selectionError ?? (!matchingDraws
    ? `No valid real WFMQYH draws match ${options.mode === "requireAll" ? "all" : "any"} selected exact runs; linked shape quotas have no evidence. No fallback shapes were substituted. Missing historical evidence does not mean the combination is impossible`
    : null);
  return { modelVersion: TERMINAL_RUN_SHAPE_LINK_VERSION, sourceDraws: valid.length, matchingDraws, selectionError,
    shapeOptions, selectedShapes: shapeOptions.filter((row) => row.count > 0).map((row) => row.shape), error };
}

export function terminalRunSelectionError(options: TerminalRunRuleOptions): string | null {
  if (!options.enabled) return null;
  const selected = [...new Set(options.selectedRuns)];
  if (!selected.length) return "Terminal run rules are ON but no runs are selected";
  if (options.mode !== "allocation" && options.mode !== "requireAll") return "Unknown terminal run mode";
  if (selected.some((run) => !runKeys.has(run))) return "A selected terminal run is invalid";
  if (options.allocationBasis !== undefined && options.allocationBasis !== "history" && options.allocationBasis !== "equal") return "Unknown terminal run allocation basis";
  if (options.mode === "allocation") {
    if (options.allocationBasis !== "equal") {
      const unavailable = selected.filter((run) => !options.runOptions.some((row) => row.run === run && Number.isInteger(row.count) && row.count > 0));
      if (unavailable.length) return `Selected runs have no real WFMQYH observations: ${unavailable.join(", ")}. Choose Spread runs evenly across games (Equal selected runs) for a manual allocation plan, or Require every run in each game (Require all selected runs) for a structural test`;
    }
  } else {
    const digits = selected.flatMap((run) => run.split("-").map(Number));
    const actual = maximalTerminalDigitRuns(digits.map((d) => d || 10)).map((run) => run.key);
    if (new Set(digits).size > 8) return "Selected runs require more than eight different terminal digits";
    if (selected.some((run) => !actual.includes(run))) return "Selected runs overlap or touch and would merge into a longer run";
  }
  return null;
}

export function terminalRunShares(options: TerminalRunRuleOptions): Record<string, number> {
  if (!options.enabled || options.mode !== "allocation" || terminalRunSelectionError(options)) return {};
  const selected = [...new Set(options.selectedRuns)];
  if (options.allocationBasis === "equal") return Object.fromEntries(selected.map((run) => [run, 100 / selected.length]));
  const total = selected.reduce((sum, run) => sum + options.runOptions.find((row) => row.run === run)!.count, 0);
  return Object.fromEntries(selected.map((run) => [run, options.runOptions.find((row) => row.run === run)!.count / total * 100]));
}

export function buildTerminalRunQuotas(requested: number, options: TerminalRunRuleOptions): Record<string, number> {
  if (!Object.keys(terminalRunShares(options)).length) return {};
  if (options.allocationBasis === "equal") {
    if (!Number.isFinite(requested) || Math.floor(requested) <= 0) return {};
    const selected = [...new Set(options.selectedRuns)], total = Math.floor(requested);
    const base = Math.floor(total / selected.length), remainder = total % selected.length;
    // A user allocation plan, not fabricated historical counts.
    return Object.fromEntries(selected.map((run, index) => [run, base + (index < remainder ? 1 : 0)]));
  }
  return buildOddEvenRatioQuotas(requested, [...new Set(options.selectedRuns)], options.runOptions.map((row) => ({ ratio: row.run, count: row.count })));
}

export function selectedMaximalRuns(numbers: readonly number[], options: TerminalRunRuleOptions): string[] {
  return maximalTerminalDigitRuns(numbers).map((run) => run.key).filter((key) => options.selectedRuns.includes(key));
}

export function satisfiesTerminalRunRule(numbers: readonly number[], options?: TerminalRunRuleOptions): boolean {
  if (!options?.enabled) return true;
  const matches = selectedMaximalRuns(numbers, options);
  return options.mode === "requireAll" ? options.selectedRuns.every((run) => matches.includes(run)) : matches.length > 0;
}

export function terminalRunAvailabilityError(options: TerminalRunRuleOptions, available: number[], forced: number[]): string | null {
  const present = new Set(available.map((n) => n % 10)), fixed = new Set(forced.map((n) => n % 10));
  const impossible = options.selectedRuns.filter((run) => {
    const digits = run.split("-").map(Number);
    return digits.some((digit) => !present.has(digit)) || fixed.has((digits[0] + 9) % 10) || fixed.has((digits[digits.length - 1] + 1) % 10);
  });
  return impossible.length ? `Exact terminal runs conflict with exclusions or forced adjacent endings: ${impossible.map(run => {
    const digits = run.split("-").map(Number);
    const missing = digits.filter(digit => !present.has(digit));
    const adjacent = [(digits[0] + 9) % 10, (digits[digits.length - 1] + 1) % 10].filter(digit => fixed.has(digit));
    return `${run} (${[missing.length ? `no eligible numbers ending in ${missing.join(", ")}` : null,
      adjacent.length ? `forced ending ${adjacent.join(", ")} extends this exact run` : null].filter(Boolean).join("; ")})`;
  }).join("; ")}` : null;
}

export interface TerminalRunForceability {
  /** Endings that would lengthen a selected exact run, and so cannot be forced. */
  blockedEndings: number[];
  /** Which selected runs each blocked ending would extend. */
  blockedBy: Record<number, string[]>;
  forceableEndings: number[];
  /** Eligible numbers that can still be forced without destroying a selected run. */
  forceableNumbers: number[];
}

/**
 * Which numbers can still be forced alongside the selected exact runs.
 *
 * An exact maximal run is destroyed by a number whose ending sits immediately before its first
 * digit or immediately after its last, because the digits then form a longer run. Each selected
 * run therefore closes two endings (circular, so 9 and 0 are adjacent), and selections overlap
 * quickly: six runs can close nine of the ten endings between them. This is pure feasibility
 * arithmetic from the run definition, with no claim about what is drawn.
 */
export function terminalRunForceability(
  options: Pick<TerminalRunRuleOptions, "enabled" | "selectedRuns">,
  available: readonly number[],
): TerminalRunForceability {
  const blockedBy: Record<number, string[]> = {};
  if (options.enabled) {
    for (const run of options.selectedRuns) {
      const digits = run.split("-").map(Number);
      if (digits.some(digit => !Number.isInteger(digit))) continue;
      for (const ending of [(digits[0] + 9) % 10, (digits[digits.length - 1] + 1) % 10]) {
        blockedBy[ending] = [...(blockedBy[ending] ?? []), run];
      }
    }
  }
  const blockedEndings = Object.keys(blockedBy).map(Number).sort((a, b) => a - b);
  const blocked = new Set(blockedEndings);
  return {
    blockedEndings,
    blockedBy,
    forceableEndings: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].filter(digit => !blocked.has(digit)),
    forceableNumbers: [...available].filter(n => !blocked.has(n % 10)).sort((a, b) => a - b),
  };
}

export interface TerminalRunForceabilityChoice {
  /** The selected runs this choice keeps, in the order they were selected. */
  keptRuns: string[];
  /** The selected runs it gives up, including any the eligible pool cannot satisfy at all. */
  droppedRuns: string[];
  blockedEndings: number[];
  forceableEndings: number[];
  forceableNumbers: number[];
}

export interface TerminalRunForceabilityPlan {
  /** Every selected run the eligible pool can satisfy, which is what the app uses now. */
  current: TerminalRunForceabilityChoice | null;
  /**
   * The trade-off, best first: each entry keeps as many selected runs as any choice can while
   * leaving at least that many numbers forceable. Every entry after the first keeps strictly
   * fewer runs and leaves strictly more numbers forceable, so there is no entry that is worse
   * than another on both counts.
   */
  frontier: TerminalRunForceabilityChoice[];
  /** Selected runs with no eligible number for one of their digits; these block generation outright. */
  unsatisfiableRuns: string[];
}

const ALL_ENDINGS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

const runAdjacentEndings = (run: string): [number, number] | null => {
  const digits = run.split("-").map(Number);
  if (!digits.length || digits.some((digit) => !Number.isInteger(digit))) return null;
  return [(digits[0] + 9) % 10, (digits[digits.length - 1] + 1) % 10];
};

/**
 * What the selected exact runs cost in forceable numbers, and which subsets cost less.
 *
 * Each selected run closes the two endings either side of it, so selections stack up fast: the
 * cost of a selection is the union of those pairs, and giving up one run buys back an ending only
 * when no other kept run closes it too. The search is exact rather than greedy, and cheap, because
 * the only thing that decides the forceable count is which of the ten endings end up closed: for
 * each of the 1024 possible closed sets, every selected run whose own pair falls inside that set
 * can be kept at no extra cost, which gives the largest valid subset for that set directly.
 *
 * Feasibility arithmetic from the run definition only. Nothing here weighs one run above another
 * on evidence, and dropping a run makes no claim about what will be drawn: a smaller selection is
 * a weaker constraint on the candidates, not a better prediction.
 */
export function terminalRunForceabilityPlan(
  options: TerminalRunRuleOptions,
  available: readonly number[],
): TerminalRunForceabilityPlan {
  const empty: TerminalRunForceabilityPlan = { current: null, frontier: [], unsatisfiableRuns: [] };
  if (!options.enabled) return empty;
  const selected = [...new Set(options.selectedRuns)].filter((run) => runAdjacentEndings(run) !== null);
  if (!selected.length) return empty;

  const present = new Set(available.map((number) => number % 10));
  const satisfiable = selected.filter((run) => run.split("-").map(Number).every((digit) => present.has(digit)));
  const unsatisfiableRuns = selected.filter((run) => !satisfiable.includes(run));

  const describe = (kept: readonly string[]): TerminalRunForceabilityChoice => {
    const blocked = new Set(kept.flatMap((run) => runAdjacentEndings(run) as [number, number]));
    return {
      keptRuns: [...kept],
      droppedRuns: selected.filter((run) => !kept.includes(run)),
      blockedEndings: ALL_ENDINGS.filter((ending) => blocked.has(ending)),
      forceableEndings: ALL_ENDINGS.filter((ending) => !blocked.has(ending)),
      forceableNumbers: [...available].filter((number) => !blocked.has(number % 10)).sort((left, right) => left - right),
    };
  };
  const valid = (kept: readonly string[]) =>
    kept.length > 0 && !terminalRunSelectionError({ ...options, selectedRuns: [...kept] });

  const bestForKeptCount = new Map<number, TerminalRunForceabilityChoice>();
  const seen = new Set<string>();
  for (let mask = 0; mask < 1 << 10; mask += 1) {
    const kept = satisfiable.filter((run) => {
      const [before, after] = runAdjacentEndings(run) as [number, number];
      return (mask & (1 << before)) !== 0 && (mask & (1 << after)) !== 0;
    });
    const key = kept.join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    if (!valid(kept)) continue;
    const choice = describe(kept);
    const incumbent = bestForKeptCount.get(kept.length);
    if (!incumbent || choice.forceableNumbers.length > incumbent.forceableNumbers.length) {
      bestForKeptCount.set(kept.length, choice);
    }
  }

  // Best first: most runs kept. Then keep only the entries that actually buy something, so the
  // list never offers a choice that gives up a run for no extra forceable number.
  const frontier: TerminalRunForceabilityChoice[] = [];
  for (const choice of [...bestForKeptCount.values()].sort((left, right) => right.keptRuns.length - left.keptRuns.length)) {
    const previous = frontier[frontier.length - 1];
    if (!previous || choice.forceableNumbers.length > previous.forceableNumbers.length) frontier.push(choice);
  }

  return {
    current: valid(satisfiable) ? describe(satisfiable) : null,
    frontier,
    unsatisfiableRuns,
  };
}
