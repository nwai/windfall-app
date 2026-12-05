import { normalizeDgaSelectedNumbers } from "./dgaSelectedNumbers";
import { normalizeUserExclusionLocks, removeUserExcludedNumbers } from "./userExclusionLocks";

/** The DGA simulate strip simulates this many numbers: six mains and two supplementaries. */
export const DGA_STRIP_SIMULATION_LIMIT = 8;

export interface DgaStripPullPlan {
  /** Forced picks the strip does not hold yet and can accept. */
  pullableNumbers: number[];
  /** What the strip's selection becomes once they are added. */
  nextSelection: number[];
  /** The part of that selection the DGA grid actually simulates. */
  simulatedNumbers: number[];
  /** Selected but past the limit, so held and not simulated. */
  overflowNumbers: number[];
  /** Forced picks an active exclusion keeps out of the strip, so they cannot be pulled. */
  blockedByExclusion: number[];
}

/**
 * What adding the panels' forced picks to the DGA simulate strip would do.
 *
 * The two lists are separate by design: a number forced into generation tells the generator what
 * to build around, while the strip's own selection is the line being assembled by hand. Pulling
 * is the one deliberate crossing between them, so it reports what it cannot take and what it
 * would hold without simulating, rather than quietly trimming to the limit.
 *
 * Pure set arithmetic over the two lists. Nothing here ranks a pick or claims one is better.
 */
export function planDgaStripPull(options: {
  selectedNumbers?: readonly number[] | null;
  forcedNumbers?: readonly number[] | null;
  excludedNumbers?: readonly number[] | null;
  limit?: number;
}): DgaStripPullPlan {
  const limit = Number.isInteger(options.limit) && (options.limit as number) > 0
    ? (options.limit as number)
    : DGA_STRIP_SIMULATION_LIMIT;
  const excluded = normalizeUserExclusionLocks([...(options.excludedNumbers ?? [])]);
  const excludedSet = new Set(excluded);
  const selected = removeUserExcludedNumbers(normalizeDgaSelectedNumbers(options.selectedNumbers), excluded);
  const selectedSet = new Set(selected);
  const forced = normalizeDgaSelectedNumbers(options.forcedNumbers);

  const candidates = forced.filter((number) => !selectedSet.has(number));
  const blockedByExclusion = candidates.filter((number) => excludedSet.has(number));
  const pullableNumbers = candidates.filter((number) => !excludedSet.has(number));
  const nextSelection = normalizeDgaSelectedNumbers([...selected, ...pullableNumbers]);

  return {
    pullableNumbers,
    nextSelection,
    simulatedNumbers: nextSelection.slice(0, limit),
    overflowNumbers: nextSelection.slice(limit),
    blockedByExclusion,
  };
}

/** One line saying what pulling would do, for the button's title and the trace. */
export function describeDgaStripPull(plan: DgaStripPullPlan, limit = DGA_STRIP_SIMULATION_LIMIT): string {
  if (!plan.pullableNumbers.length) {
    return plan.blockedByExclusion.length
      ? `Nothing to add: ${plan.blockedByExclusion.join(", ")} ${plan.blockedByExclusion.length === 1 ? "is" : "are"} excluded, so the strip cannot hold ${plan.blockedByExclusion.length === 1 ? "it" : "them"}.`
      : "Every forced pick is already selected on the strip.";
  }
  const parts = [`Add ${plan.pullableNumbers.join(", ")} to the strip selection, making ${plan.nextSelection.length} of ${limit}.`];
  if (plan.overflowNumbers.length) {
    parts.push(`${plan.overflowNumbers.join(", ")} would be held but not simulated, because the grid simulates the first ${limit}.`);
  }
  if (plan.blockedByExclusion.length) {
    parts.push(`${plan.blockedByExclusion.join(", ")} cannot be added while excluded.`);
  }
  return parts.join(" ");
}
