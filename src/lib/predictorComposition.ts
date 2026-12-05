import solver, { type Model, type SolveResult } from "javascript-lp-solver";
import type { Draw } from "../types";
import { portfolioHistoryFingerprint, portfolioIsoDate, preparePortfolioHistory } from "./evidencePortfolio";
import { isScheduledDrawDate, parseDrawDateParts } from "./planningDrawContext";
import { buildOddEvenRatioQuotas, oddEvenRatioForNumbers, type OddEvenRatioOption } from "./oddEvenRatios";
import { buildTerminalShapeOptions, buildTerminalShapeQuotas, terminalRepetitionShape, terminalShapeSelectionError, type TerminalShapeQuotaOptions } from "./terminalShapeQuotas";
import { buildTerminalRunQuotas, linkedTerminalShapeEvidence, satisfiesTerminalRunRule, selectedMaximalRuns, terminalRunEvidence, terminalRunSelectionError, type TerminalRunRuleOptions } from "./terminalDigitRuns";

export const PREDICTOR_COMPOSITION_LIMITS = { maxGames: 40, cells: 512, solveMs: 250, rowAttempts: 256 } as const;
export const PREDICTOR_JOINT_ALLOCATION_POLICY = "seeded-joint-1";
export interface PredictorCompositionInput {
  history: Draw[]; ratios: string[]; shapes: TerminalShapeQuotaOptions; runs: TerminalRunRuleOptions; linked: boolean;
}
export interface PredictorCompositionSettings {
  version: "PC-1"; sourceDates: string[]; sourceFingerprint: string; ratios: string[];
  ratioOptions: OddEvenRatioOption[]; shapes: TerminalShapeQuotaOptions; runs: TerminalRunRuleOptions; linked: boolean;
}
export interface PredictorCompositionTargets { ratios: Record<string, number>; shapes: Record<string, number>; runs: Record<string, number> }
export interface PredictorCompositionCount {
  count: number; targets: PredictorCompositionTargets; feasible: boolean; error: string | null; omitted: string[];
}
export interface PredictorCompositionPreview {
  settings: PredictorCompositionSettings; four: PredictorCompositionCount; suggested: PredictorCompositionCount | null;
}
export interface PredictorCompositionReceipt {
  settings: PredictorCompositionSettings; gameCount: number; targets: PredictorCompositionTargets;
  countChoice: "four" | "suggested"; recommendedCount: number | null;
  allocationPolicy?: typeof PREDICTOR_JOINT_ALLOCATION_POLICY;
}
export interface CompositionVector { counts: number[]; capacity: number }
interface Cell { ratio: string; shape: string; runs: string[]; vectors: CompositionVector[]; capacity: number }
export interface PredictorCompositionSlot { vectors: CompositionVector[]; run?: string }
const unique = (values: string[]) => [...new Set(values)];
const allNumbers = Array.from({ length: 45 }, (_, i) => i + 1);

export function predictorCompositionInputKey(input: PredictorCompositionInput): string {
  return JSON.stringify({ source: portfolioHistoryFingerprint(preparePortfolioHistory(input.history).draws),
    ratios: unique(input.ratios), shapes: [input.shapes.enabled, unique(input.shapes.selectedShapes), input.shapes.allocationBasis ?? "history"],
    runs: [input.runs.enabled, input.runs.mode, unique(input.runs.selectedRuns), input.runs.allocationBasis ?? "history"], linked: input.linked });
}

export function freezePredictorComposition(input: PredictorCompositionInput): PredictorCompositionSettings {
  const history = preparePortfolioHistory(input.history).draws;
  const ratios = unique(input.ratios), counts = new Map<string, number>();
  history.forEach(draw => { const ratio = oddEvenRatioForNumbers([...draw.main, ...draw.supp]); counts.set(ratio, (counts.get(ratio) ?? 0) + 1); });
  if (ratios.some(ratio => !counts.has(ratio))) throw new Error("Selected odd/even ratios need real observations in the composition WFMQYH source.");
  const runs: TerminalRunRuleOptions = { enabled: input.runs.enabled, mode: input.runs.mode,
    selectedRuns: unique(input.runs.selectedRuns), allocationBasis: input.runs.allocationBasis ?? "history",
    runOptions: terminalRunEvidence(history).options.filter(row => input.runs.selectedRuns.includes(row.run)) };
  const linked = input.linked && runs.enabled;
  const matching = linked ? linkedTerminalShapeEvidence(history, runs) : null;
  const shapes: TerminalShapeQuotaOptions = { enabled: linked || input.shapes.enabled,
    selectedShapes: matching?.selectedShapes ?? unique(input.shapes.selectedShapes),
    shapeOptions: matching?.shapeOptions ?? buildTerminalShapeOptions(history),
    allocationBasis: linked ? "history" : input.shapes.allocationBasis ?? "history", sourceError: matching?.error,
    selectionMode: linked ? undefined : input.shapes.selectionMode };
  const error = (runs.enabled ? terminalRunSelectionError(runs) : null) ?? (shapes.enabled ? terminalShapeSelectionError(shapes) : null);
  if (error) throw new Error(error);
  return { version: "PC-1", sourceDates: history.map(draw => portfolioIsoDate(draw.date)), sourceFingerprint: portfolioHistoryFingerprint(history),
    ratios, ratioOptions: [...counts].map(([ratio, count]) => ({ ratio, count })), shapes, runs, linked };
}

export interface PredictorCompositionConstraintRow {
  family: "Odd/even" | "Terminal shape" | "Terminal run";
  /** Whether this family would restrict the games, as freezePredictorComposition decides it. */
  applies: boolean;
  detail: string;
}

/**
 * What the composition checkbox would actually apply, readable before it is switched on.
 *
 * Mirrors `freezePredictorComposition`'s own rules rather than restating the user's selections:
 * a ratio list is its own switch, shapes are forced on by linking, and linking only counts while
 * the run rule is on. It reports a family that is selected but switched off as not applying,
 * because listing it would overstate what the Predictor does.
 *
 * It deliberately does not name the shapes that linking will derive. Those come from the matching
 * run history, which needs the composition source; the allocation table shows them once the
 * constraints are on, and guessing them here would be inventing a selection the user never made.
 *
 * These three families are all this checkbox applies. Other generator controls are not used by
 * the Predictor at all, so their absence from this list is not an omission.
 */
export function describePredictorCompositionSelections(
  input: Pick<PredictorCompositionInput, "ratios" | "shapes" | "runs" | "linked"> | null | undefined,
): PredictorCompositionConstraintRow[] {
  if (!input) return [];
  const ratios = unique(input.ratios ?? []);
  const runsOn = !!input.runs?.enabled;
  const selectedRuns = unique(input.runs?.selectedRuns ?? []);
  const linked = !!input.linked && runsOn;
  const shapesOn = linked || !!input.shapes?.enabled;
  const selectedShapes = unique(input.shapes?.selectedShapes ?? []);
  const runBasis = input.runs?.allocationBasis === "equal" ? "an equal manual split" : "real WFMQYH counts";

  return [
    { family: "Odd/even", applies: ratios.length > 0,
      detail: ratios.length ? `Allowed ratios: ${ratios.join(", ")}.` : "No ratios selected, so any odd/even ratio is allowed." },
    { family: "Terminal shape", applies: shapesOn,
      detail: linked
        ? "Linked to the selected runs: the shapes come from matching draws in the composition source and are listed in the table once the constraints are on."
        : !shapesOn ? "Off, so any terminal repetition shape is allowed."
          : selectedShapes.length ? `Allowed shapes: ${selectedShapes.join(", ")}.`
            : "On with no shapes selected, which stops the planner rather than allowing everything." },
    { family: "Terminal run", applies: runsOn,
      detail: !runsOn ? "Off, so any run structure is allowed."
        : !selectedRuns.length ? "On with no runs selected, which stops the planner rather than allowing everything."
          : input.runs?.mode === "requireAll"
            ? `Every game must contain all of: ${selectedRuns.join(", ")}.`
            : `Each game must contain at least one of: ${selectedRuns.join(", ")} · split by ${runBasis}.` },
  ];
}

export function predictorCompositionTargets(settings: PredictorCompositionSettings, count: number): PredictorCompositionTargets {
  return { ratios: buildOddEvenRatioQuotas(count, settings.ratios, settings.ratioOptions),
    shapes: buildTerminalShapeQuotas(count, settings.shapes), runs: buildTerminalRunQuotas(count, settings.runs) };
}

const choose = (n: number, k: number) => {
  let value = 1;
  for (let i = 1; i <= k; i++) value = value * (n - i + 1) / i;
  return value;
};

// These are possible compositions, not invented historical draws or prediction results.
function compositionCells(settings: PredictorCompositionSettings, forced: readonly number[], excluded: readonly number[]): Cell[] {
  if (forced.some(n => excluded.includes(n)) || new Set(forced).size > 8) throw new Error("Resolve forced/excluded conflicts before planning composition.");
  const available = allNumbers.filter(n => !excluded.includes(n));
  const families = Array.from({ length: 10 }, (_, digit) => available.filter(n => n % 10 === digit));
  const floors = families.map(family => family.filter(n => forced.includes(n)).length), vector = Array(10).fill(0) as number[];
  const cells = new Map<string, Cell>();
  const visit = (digit: number, remaining: number) => {
    if (digit === 10) {
      if (remaining) return;
      const witness = families.flatMap((family, d) => [...family.filter(n => forced.includes(n)), ...family.filter(n => !forced.includes(n)).slice(0, vector[d] - floors[d])]);
      const ratio = oddEvenRatioForNumbers(witness), shape = terminalRepetitionShape(witness)!;
      if (settings.ratios.length && !settings.ratios.includes(ratio)) return;
      if (settings.shapes.enabled && !settings.shapes.selectedShapes.includes(shape)) return;
      if (!satisfiesTerminalRunRule(witness, settings.runs)) return;
      const runs = settings.runs.enabled && settings.runs.mode === "allocation" ? selectedMaximalRuns(witness, settings.runs).sort() : [];
      const key = `${settings.ratios.length ? ratio : "*"}|${settings.shapes.enabled ? shape : "*"}|${runs.join(";")}`;
      const cell = cells.get(key) ?? { ratio, shape, runs, vectors: [], capacity: 0 };
      const capacity = families.reduce((total, family, d) => total * choose(family.length - floors[d], vector[d] - floors[d]), 1);
      cell.vectors.push({ counts: vector.slice(), capacity }); cell.capacity += capacity; cells.set(key, cell);
      if (cells.size > PREDICTOR_COMPOSITION_LIMITS.cells) throw new Error("Composition plan exceeds the 512-cell safety limit. Narrow selected runs or shapes; no constraints were dropped.");
      return;
    }
    for (let count = floors[digit]; count <= Math.min(remaining, families[digit].length); count++) {
      vector[digit] = count; visit(digit + 1, remaining - count);
    }
  };
  visit(0, 8);
  return [...cells.values()];
}

function allocate(settings: PredictorCompositionSettings, count: number, cells: Cell[], seed?: number) {
  let state = (seed ?? 0) >>> 0;
  const preference = () => {
    state += 0x6d2b79f5;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  const targets = predictorCompositionTargets(settings, count);
  const model: Model = { optimize: "keep", opType: "max", constraints: { total: { max: count } }, variables: {}, ints: {},
    options: { timeout: PREDICTOR_COMPOSITION_LIMITS.solveMs, tolerance: 0, presolve: true } };
  for (const [group, quotas] of Object.entries(targets)) for (const [key, quota] of Object.entries(quotas)) model.constraints[`${group}:${key}`] = { max: Number(quota) };
  const variables: { name: string; cell: Cell; run?: string }[] = [];
  cells.forEach((cell, index) => {
    model.constraints[`cell:${index}`] = { max: Math.min(count, cell.capacity) };
    for (const run of cell.runs.length ? cell.runs : [undefined]) {
      // Cardinality dominates every tie preference. No outcome is supplied to this planner.
      const name = `pick${variables.length}`, coefficients: Record<string, number> = { keep: seed === undefined ? 1 : count + 1 + preference(), total: 1, [`cell:${index}`]: 1 };
      if (settings.ratios.length) coefficients[`ratios:${cell.ratio}`] = 1;
      if (settings.shapes.enabled) coefficients[`shapes:${cell.shape}`] = 1;
      if (run) coefficients[`runs:${run}`] = 1;
      model.variables[name] = coefficients; model.ints![name] = 1; variables.push({ name, cell, run });
    }
  });
  let result: SolveResult;
  try { result = variables.length ? solver.Solve(model) as SolveResult : { feasible: false } as SolveResult; }
  catch { return { targets, slots: [], error: "Joint allocation could not be verified within its safety bounds. No constraints were relaxed." }; }
  const slots: PredictorCompositionSlot[] = [], usage: Record<string, number> = {};
  for (const variable of variables) {
    const value = Number(result[variable.name] ?? 0);
    if (!Number.isFinite(value) || value < 0 || Math.abs(value - Math.round(value)) > 1e-7) return { targets, slots: [], error: "Joint allocation was not an integer assignment. Nothing was substituted." };
    for (let i = 0; i < Math.round(value); i++) slots.push({ vectors: variable.cell.vectors, run: variable.run });
    for (const [key, coefficient] of Object.entries(model.variables[variable.name])) if (key !== "keep") usage[key] = (usage[key] ?? 0) + Math.round(value) * coefficient;
  }
  const verified = result.feasible && slots.length === count && Object.entries(usage).every(([key, value]) => value <= (model.constraints[key] as {max: number}).max)
    && Object.entries(targets).every(([group, quotas]) => Object.entries(quotas).every(([key, quota]) => (usage[`${group}:${key}`] ?? 0) === quota));
  return { targets, slots: verified ? slots : [], error: verified ? null : `No verified joint allocation for ${count} distinct eight-number games under these rounded quotas and forced/excluded numbers. Change the count or composition selections; no constraints were relaxed.` };
}

function countPlan(settings: PredictorCompositionSettings, count: number, cells: Cell[]): PredictorCompositionCount {
  const { targets, error } = allocate(settings, count, cells);
  const omitted = Object.entries(targets).flatMap(([group, quotas]) => Object.entries(quotas).filter(([, quota]) => quota === 0).map(([key]) => `${group}: ${key}`));
  return { count, targets, feasible: !error, error, omitted };
}

export function previewPredictorComposition(input: PredictorCompositionInput, forced: readonly number[], excluded: readonly number[]): PredictorCompositionPreview {
  const settings = freezePredictorComposition(input), cells = compositionCells(settings, forced, excluded);
  const four = countPlan(settings, 4, cells);
  let suggested: PredictorCompositionCount | null = four.feasible && !four.omitted.length ? four : null;
  for (let count = 5; !suggested && count <= PREDICTOR_COMPOSITION_LIMITS.maxGames; count++) {
    const targets = predictorCompositionTargets(settings, count);
    if (Object.values(targets).some(quotas => Object.values(quotas).some(quota => !quota))) continue;
    const candidate = countPlan(settings, count, cells);
    if (candidate.feasible) suggested = candidate;
  }
  return { settings, four, suggested };
}

export function predictorCompositionSlots(settings: PredictorCompositionSettings, count: number, forced: number[], excluded: number[], seed?: number) {
  if (!Number.isInteger(count) || count < 4 || count > PREDICTOR_COMPOSITION_LIMITS.maxGames) throw new Error("Predictor composition count must be a whole number from 4 to 40.");
  if (seed !== undefined && (!Number.isInteger(seed) || seed < 0 || seed > 4294967295)) throw new Error("Joint allocation seed must be an unsigned 32-bit whole number.");
  const result = allocate(settings, count, compositionCells(settings, forced, excluded), seed);
  if (result.error) throw new Error(result.error);
  return result;
}

export function samplePredictorCompositionSlot(slot: PredictorCompositionSlot, forced: number[], excluded: number[], weights: number[], rng: () => number): number[] {
  const pick = <T,>(rows: T[], masses: number[]): T => {
    let threshold = rng() * masses.reduce((sum, value) => sum + value, 0);
    for (let i = 0; i < rows.length; i++) { threshold -= masses[i]; if (threshold < 0) return rows[i]; }
    return rows[rows.length - 1];
  };
  // Exact subset masses within each terminal family avoid rejection storms for rare shapes.
  const families = Array.from({length: 10}, (_, digit) => {
    const fixed = forced.filter(n => n % 10 === digit);
    const pool = allNumbers.filter(n => n % 10 === digit && !forced.includes(n) && !excluded.includes(n));
    const subsets: { numbers: number[]; mass: number }[][] = Array.from({length: 6}, () => []);
    for (let mask = 0; mask < 1 << pool.length; mask++) {
      const ns = pool.filter((_, i) => mask & 1 << i);
      subsets[ns.length].push({numbers: ns, mass: ns.reduce((product, n) => product * weights[n - 1], 1)});
    }
    return { fixed, subsets, totals: subsets.map(rows => rows.reduce((sum, row) => sum + row.mass, 0)) };
  });
  const masses = slot.vectors.map(vector => families.reduce((product, family, digit) => product * (family.totals[vector.counts[digit] - family.fixed.length] ?? 0), 1));
  const vector = pick(slot.vectors, masses);
  return families.flatMap((family, digit) => {
    const subsets = family.subsets[vector.counts[digit] - family.fixed.length];
    return [...family.fixed, ...pick(subsets, subsets.map(row => row.mass)).numbers];
  });
}

export function compositionRowsMatch(rows: { main: number[]; supp: number[]; terminalRunQuota?: string }[], receipt: PredictorCompositionReceipt): boolean {
  const counts: PredictorCompositionTargets = { ratios: {}, shapes: {}, runs: {} }, { settings } = receipt;
  for (const row of rows) {
    const numbers = [...row.main, ...row.supp], ratio = oddEvenRatioForNumbers(numbers), shape = terminalRepetitionShape(numbers);
    if (!shape || !satisfiesTerminalRunRule(numbers, settings.runs)) return false;
    if (settings.ratios.length && !settings.ratios.includes(ratio) || settings.shapes.enabled && !settings.shapes.selectedShapes.includes(shape)) return false;
    counts.ratios[ratio] = (counts.ratios[ratio] ?? 0) + 1; counts.shapes[shape] = (counts.shapes[shape] ?? 0) + 1;
    if (settings.runs.enabled && settings.runs.mode === "allocation") {
      if (!row.terminalRunQuota || !selectedMaximalRuns(numbers, settings.runs).includes(row.terminalRunQuota)) return false;
      counts.runs[row.terminalRunQuota] = (counts.runs[row.terminalRunQuota] ?? 0) + 1;
    }
  }
  return Object.entries(receipt.targets).every(([group, quotas]) => Object.entries(quotas).every(([key, quota]) => counts[group as keyof PredictorCompositionTargets][key] === quota || !quota && !counts[group as keyof PredictorCompositionTargets][key]));
}

export function isPredictorCompositionReceipt(value: unknown, count: number, cutoff: string): value is PredictorCompositionReceipt {
  try {
    const receipt = value as PredictorCompositionReceipt, settings = receipt.settings;
    if (!settings || settings.version !== "PC-1" || receipt.gameCount !== count || !["four", "suggested"].includes(receipt.countChoice)
      || receipt.allocationPolicy !== undefined && receipt.allocationPolicy !== PREDICTOR_JOINT_ALLOCATION_POLICY
      || receipt.countChoice === "four" && count !== 4 || receipt.countChoice === "suggested" && receipt.recommendedCount !== count
      || !(receipt.recommendedCount === null || Number.isInteger(receipt.recommendedCount) && receipt.recommendedCount >= 4 && receipt.recommendedCount <= 40)
      || !Array.isArray(settings.sourceDates) || new Set(settings.sourceDates).size !== settings.sourceDates.length
      || !settings.sourceDates.every(date => typeof date === "string" && portfolioIsoDate(date) === date && date <= cutoff && !!parseDrawDateParts(date) && isScheduledDrawDate(parseDrawDateParts(date)!))
      || !/^[a-f0-9]{8}$/.test(settings.sourceFingerprint) || typeof settings.linked !== "boolean"
      || !Array.isArray(settings.ratios) || !Array.isArray(settings.ratioOptions) || !settings.ratios.every(ratio => /^(?:[0-8]):[0-8]$/.test(ratio) && ratio.split(":").reduce((a, b) => a + Number(b), 0) === 8
        && settings.ratioOptions.some(option => option.ratio === ratio && Number.isInteger(option.count) && option.count > 0 && option.count <= settings.sourceDates.length))
      || typeof settings.shapes.enabled !== "boolean" || typeof settings.runs.enabled !== "boolean"
      || settings.linked && (!settings.shapes.enabled || !settings.runs.enabled || settings.shapes.allocationBasis !== "history")
      || !Array.isArray(settings.shapes.selectedShapes) || !Array.isArray(settings.shapes.shapeOptions) || !Array.isArray(settings.runs.selectedRuns) || !Array.isArray(settings.runs.runOptions)
      || settings.shapes.shapeOptions.some(row => !Number.isInteger(row.count) || row.count < 0 || row.count > settings.sourceDates.length)
      || settings.runs.runOptions.some(row => !Number.isInteger(row.count) || row.count < 0 || row.count > settings.sourceDates.length)
      || settings.shapes.enabled && terminalShapeSelectionError(settings.shapes) || settings.runs.enabled && terminalRunSelectionError(settings.runs)) return false;
    return JSON.stringify(receipt.targets) === JSON.stringify(predictorCompositionTargets(settings, count));
  } catch { return false; }
}
