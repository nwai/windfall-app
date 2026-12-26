/**
 * THE DRAW RULE. One statement of it, for the whole app.
 *
 * Weekday Windfall draws eight numbers out of one pool of 45. The first six are
 * the mains and the last two are the supplementaries. There is no second pool and
 * there never was: the supplementaries are ordinary numbers from the same 45 that
 * simply came out last.
 *
 * THE ARITHMETIC, because it is easy to state it one step wrong.
 *
 *     45  numbers in the pool
 *   -  6  mains, once they are chosen
 *   = 39  the FIRST supplementary is chosen from these
 *   -  1  the first supplementary, once it is chosen
 *   = 38  the SECOND supplementary is chosen from these
 *   -  1  the second supplementary, once it is chosen
 *   = 37  numbers left undrawn AFTER the whole draw
 *
 * Step by step, because the balls come out one at a time and the second
 * supplementary really is chosen from 38: the first one has gone by then. A shorter
 * form that takes 2 off 39 in one step reaches the same 37, but hides that.
 *
 * So supplementary selection BEGINS at 39, and never at 37. Thirty-seven is the
 * remainder after both have already been taken. A rule that waited for the pool to
 * reach 37 before choosing them would be choosing from a pool that had already had
 * them removed, barring two numbers that were legitimately available. 39 is the
 * number that governs selection; 37 is only ever a result.
 *
 * There is deliberately no constant for the 38. The draw is without replacement, so
 * the second pick comes from whatever the first left as a matter of course; a 38
 * that only exists midway through one draw would be a value to keep in step rather
 * than a fact to rely on.
 *
 * WHAT EVERY CANDIDATE AND EVERY RECORDED DRAW MUST SATISFY
 *
 *   1. exactly 6 mains and exactly 2 supplementaries;
 *   2. every number a whole number from 1 to 45;
 *   3. no number repeated within the mains or within the supplementaries;
 *   4. no supplementary equal to a main - which is what makes the eight distinct,
 *      and is the one condition a separate supplementary pool could silently break.
 *
 * WHAT THIS FORBIDS IN CODE
 *
 *   - building the supplementary pool by any route other than "the pool the mains
 *     were drawn from, minus the mains";
 *   - choosing supplementaries before the mains are settled;
 *   - applying a restriction to the supplementary pool that was not applied to the
 *     mains. A user's supplementary-only exclusion is the one deliberate narrowing
 *     Windfall offers, and it is applied by rejecting a finished candidate, never
 *     by withholding numbers from a differently built pool. See the removal of
 *     suppDrawPool in commit ff60ef2.
 *
 * Constraints over the eight as a whole - odd/even ratios, terminal shapes, bucket
 * minimums - are not narrowings of the supplementary pool and are unaffected by
 * this rule. They describe the candidate, not the field it was drawn from.
 *
 * strictValidateDraws in ./strictDrawValidation applies conditions 1 to 4 to
 * recorded history, with date validation on top. This module is the same rule for
 * generated candidates, where there is no date to check.
 */

export const WINDFALL_POOL = 45;
export const WINDFALL_MAINS = 6;
export const WINDFALL_SUPPLEMENTARIES = 2;
export const WINDFALL_DRAWN = WINDFALL_MAINS + WINDFALL_SUPPLEMENTARIES;

/** 45 − 6. The pool the supplementaries are chosen FROM, before any exclusion. */
export const SUPPLEMENTARY_POOL_FROM_FULL_FIELD = WINDFALL_POOL - WINDFALL_MAINS;

/** 45 − 8. What is left undrawn AFTER a draw. Never a pool to choose from. */
export const UNDRAWN_AFTER_A_DRAW = WINDFALL_POOL - WINDFALL_DRAWN;

/**
 * The supplementary pool: the pool the mains came from, minus the mains. This is
 * the only sanctioned way to build it. Pass the same pool the mains were drawn
 * from, exclusions already applied, so that no restriction reaches the
 * supplementaries that did not reach the mains.
 */
export const supplementaryPoolFrom = (
  poolTheMainsCameFrom: readonly number[],
  mains: readonly number[],
): number[] => {
  const taken = new Set(mains);
  return poolTheMainsCameFrom.filter((number) => !taken.has(number));
};

const outOfRangeIn = (numbers: readonly number[]): number[] => numbers.filter(
  (number) => !Number.isInteger(number) || number < 1 || number > WINDFALL_POOL,
);

const hasRepeat = (numbers: readonly number[]): boolean => new Set(numbers).size !== numbers.length;

/**
 * Why a candidate breaks the rule, or null when it does not. One place, so that a
 * generator cannot quietly settle for a weaker check than its neighbours.
 */
export const describeDrawRuleFailure = (
  main: readonly number[],
  supp: readonly number[],
): string | null => {
  if (main.length !== WINDFALL_MAINS) {
    return `${main.length} main numbers, and a draw has exactly ${WINDFALL_MAINS}`;
  }
  if (supp.length !== WINDFALL_SUPPLEMENTARIES) {
    return `${supp.length} supplementary numbers, and a draw has exactly ${WINDFALL_SUPPLEMENTARIES}`;
  }
  const outOfRange = outOfRangeIn([...main, ...supp]);
  if (outOfRange.length > 0) {
    return `${outOfRange.join(", ")} is not a whole number from 1 to ${WINDFALL_POOL}`;
  }
  if (hasRepeat(main)) {
    return `a main number is repeated: ${main.join(", ")}`;
  }
  if (hasRepeat(supp)) {
    return `a supplementary number is repeated: ${supp.join(", ")}`;
  }
  const clash = supp.filter((number) => main.includes(number));
  if (clash.length > 0) {
    return `${clash.join(", ")} appears as both a main and a supplementary, so the supplementaries were not drawn from the pool the mains left`;
  }
  return null;
};

/**
 * THE OTHER SHAPE. Some producers build a played ENTRY rather than a whole draw:
 * the six numbers a ticket plays, designating no supplementaries at all. Paste
 * Weighted is one, and returns `supp: []` on purpose.
 *
 * That is a different shape, not a breach of the draw rule, and applying the draw
 * rule to it would reject every row it makes. A player chooses six numbers; the
 * supplementaries are the lottery's to draw, not the ticket's to nominate. So an
 * entry has its own conditions: exactly six mains, every one a whole number from
 * 1 to 45, none repeated, and no supplementaries claimed.
 */
export const describePlayedEntryFailure = (
  main: readonly number[],
  supp: readonly number[] = [],
): string | null => {
  if (supp.length !== 0) {
    return `${supp.length} supplementary numbers, and a played entry designates none`;
  }
  if (main.length !== WINDFALL_MAINS) {
    return `${main.length} numbers, and an entry plays exactly ${WINDFALL_MAINS}`;
  }
  const outOfRange = outOfRangeIn(main);
  if (outOfRange.length > 0) {
    return `${outOfRange.join(", ")} is not a whole number from 1 to ${WINDFALL_POOL}`;
  }
  if (hasRepeat(main)) {
    return `a number is repeated: ${main.join(", ")}`;
  }
  return null;
};

/**
 * THE THIRD SHAPE. Much of the app works with a draw's eight numbers as one flat
 * list, the main and supplementary roles having already been put aside: audits,
 * replays, bucket counts, drought calibration. The same rule applies, minus the
 * split - exactly eight numbers, all whole, all from 1 to 45, none repeated.
 */
export const describeEightNumbersFailure = (numbers: readonly number[]): string | null => {
  if (numbers.length !== WINDFALL_DRAWN) {
    return `${numbers.length} numbers, and a draw has exactly ${WINDFALL_DRAWN}`;
  }
  const outOfRange = outOfRangeIn(numbers);
  if (outOfRange.length > 0) {
    return `${outOfRange.join(", ")} is not a whole number from 1 to ${WINDFALL_POOL}`;
  }
  if (hasRepeat(numbers)) {
    return `a number is repeated: ${numbers.join(", ")}`;
  }
  return null;
};

export const isWindfallEight = (numbers: readonly number[]): boolean => (
  describeEightNumbersFailure(numbers) === null
);

export const followsPlayedEntryRule = (
  main: readonly number[],
  supp: readonly number[] = [],
): boolean => describePlayedEntryFailure(main, supp) === null;

export const followsWindfallDrawRule = (
  main: readonly number[],
  supp: readonly number[],
): boolean => describeDrawRuleFailure(main, supp) === null;

/**
 * Throw where a generator would otherwise hand back a candidate that breaks the
 * rule. `where` names the producer, so a failure says which one it was.
 */
export function assertWindfallDrawRule(
  main: readonly number[],
  supp: readonly number[],
  where: string,
): void {
  const failure = describeDrawRuleFailure(main, supp);
  if (failure) {
    throw new RangeError(`${where} produced a candidate that breaks the draw rule: ${failure}.`);
  }
}
