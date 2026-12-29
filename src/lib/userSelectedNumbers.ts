export const MIN_USER_SELECTED_NUMBER = 1;
export const MAX_USER_SELECTED_NUMBER = 45;
export const MIN_SIMULATION_MAIN_COUNT = 6;
export const MAX_SIMULATION_NUMBER_COUNT = 8;

export interface UserSelectionSimulation {
  ready: boolean;
  numbers: number[];
  main: number[];
  supp: number[];
  reason: string;
}

function coerceSelectionNumber(value: unknown): number | null {
  const numeric = typeof value === "number"
    ? value
    : typeof value === "string" && value.trim() !== ""
      ? Number(value)
      : Number.NaN;

  if (!Number.isInteger(numeric)) return null;
  if (numeric < MIN_USER_SELECTED_NUMBER || numeric > MAX_USER_SELECTED_NUMBER) return null;
  return numeric;
}

export function normalizeUserSelectedNumbers(values: readonly unknown[] | undefined): number[] {
  if (!Array.isArray(values)) return [];

  const unique = new Set<number>();
  for (const value of values) {
    const number = coerceSelectionNumber(value);
    if (number !== null) unique.add(number);
  }

  return Array.from(unique).sort((left, right) => left - right);
}

export function areUserSelectedNumberListsEqual(left: readonly unknown[], right: readonly unknown[]): boolean {
  const normalizedLeft = normalizeUserSelectedNumbers(left);
  const normalizedRight = normalizeUserSelectedNumbers(right);
  if (normalizedLeft.length !== normalizedRight.length) return false;
  return normalizedLeft.every((value, index) => value === normalizedRight[index]);
}

export function toggleUserSelectedNumber(current: readonly unknown[], value: unknown): number[] {
  const selectedNumber = coerceSelectionNumber(value);
  const selected = new Set(normalizeUserSelectedNumbers(current));
  if (selectedNumber === null) return Array.from(selected);

  if (selected.has(selectedNumber)) {
    selected.delete(selectedNumber);
  } else {
    selected.add(selectedNumber);
  }

  return Array.from(selected).sort((left, right) => left - right);
}

export function buildUserSelectionSimulation(values: readonly unknown[]): UserSelectionSimulation {
  const normalized = normalizeUserSelectedNumbers(values);
  if (normalized.length < MIN_SIMULATION_MAIN_COUNT) {
    return {
      ready: false,
      numbers: [],
      main: [],
      supp: [],
      reason: `Select at least ${MIN_SIMULATION_MAIN_COUNT} numbers to simulate (${normalized.length}/${MIN_SIMULATION_MAIN_COUNT}).`,
    };
  }

  const numbers = normalized.slice(0, MAX_SIMULATION_NUMBER_COUNT);
  const main = numbers.slice(0, MIN_SIMULATION_MAIN_COUNT);
  const supp = numbers.slice(MIN_SIMULATION_MAIN_COUNT, MAX_SIMULATION_NUMBER_COUNT);

  return {
    ready: true,
    numbers,
    main,
    supp,
    reason: supp.length === 0
      ? "Simulating six main numbers; add up to two more selections for supplementary positions."
      : "Ready to simulate the selected numbers.",
  };
}

export function buildAutoExcludedFromUserSelection(values: readonly unknown[], enabled: boolean): number[] {
  if (!enabled) return [];

  const selectedNumbers = normalizeUserSelectedNumbers(values);
  if (selectedNumbers.length === 0) return [];

  const selected = new Set(selectedNumbers);
  const excluded: number[] = [];
  for (let number = MIN_USER_SELECTED_NUMBER; number <= MAX_USER_SELECTED_NUMBER; number += 1) {
    if (!selected.has(number)) excluded.push(number);
  }
  return excluded;
}

/**
 * A candidate holds eight numbers, so at most eight can be forced into one, pooled
 * across every panel that contributes a forced number. Imported from the draw rule
 * rather than written as 8 here, so there is one statement of what a candidate holds.
 */
export { WINDFALL_DRAWN as FORCED_INCLUSION_CAPACITY } from "./windfallDrawRule";

export interface UserSelectedForcingState {
  /** Selected numbers that would be forced, once exclusions have taken their share. */
  forcedFromSelection: number[];
  /** Forced numbers held by every panel, this one included. */
  pooledForcedCount: number;
  /** Slots left before a candidate cannot hold another forced number. */
  remainingCapacity: number;
  /** True when the pooled total has already filled every slot. */
  atCapacity: boolean;
  /** True when the pooled total cannot fit at all, so generation will refuse. */
  overCapacity: boolean;
  /** How many selected numbers an exclusion is keeping out of the forced pool. */
  blockedByExclusion: number;
  /**
   * Selected numbers that an exclusion is not keeping out, whether the switch is on or
   * off. The readout needs this to say what ticking the switch would add.
   */
  eligibleCount: number;
}

/**
 * Works out what ticking "Force selected" would mean, given what the other panels are
 * already holding. Pure, so the arithmetic behind the readout can be tested without
 * rendering anything.
 *
 * `pooledForcedNumbers` is the app's own forced list, which has already dropped
 * excluded numbers and duplicates; passing it in rather than recomputing it here keeps
 * this from becoming a second opinion about what is forced.
 */
export function describeUserSelectedForcing(args: {
  selectedNumbers: readonly number[];
  pooledForcedNumbers: readonly number[];
  excludedNumbers?: readonly number[];
  enabled: boolean;
  capacity?: number;
}): UserSelectedForcingState {
  const capacity = Number.isFinite(args.capacity) ? Math.max(0, Math.round(args.capacity as number)) : 8;
  const selected = normalizeUserSelectedNumbers(args.selectedNumbers);
  const excluded = new Set(normalizeUserSelectedNumbers(args.excludedNumbers ?? []));
  const pooled = normalizeUserSelectedNumbers(args.pooledForcedNumbers);
  const eligible = selected.filter((number) => !excluded.has(number));
  const forcedFromSelection = args.enabled ? eligible : [];
  const pooledForcedCount = pooled.length;
  return {
    forcedFromSelection,
    pooledForcedCount,
    remainingCapacity: Math.max(0, capacity - pooledForcedCount),
    atCapacity: pooledForcedCount >= capacity,
    overCapacity: pooledForcedCount > capacity,
    blockedByExclusion: selected.length - eligible.length,
    eligibleCount: eligible.length,
  };
}
