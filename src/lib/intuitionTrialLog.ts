import type { Draw } from "../types";

/**
 * Does departing from what the tools point at do better than following them?
 *
 * Pre-registered on 2026-12-17, before any trial was recorded, after a night where the tool
 * shortlist returned none of six and the three mains Kono did hit were all numbers the shortlist
 * had told him to ignore. One draw settles nothing, so this counts them instead.
 *
 * THE STATISTIC. A draw gives one tool shortlist and one or more played sets of six. Every
 * number carries a net signed weight across those sets:
 *
 *     W(n) = (sets that swapped n IN) - (sets that swapped n OUT)
 *
 * and the score for the draw is the sum of W(n) over the numbers drawn as mains. Since each set
 * swaps in exactly as many numbers as it swaps out, the weights sum to zero, so the expected
 * score is exactly zero if judgement adds nothing.
 *
 * The variance must account for every played set facing the SAME draw. Scoring several sets as
 * though they were separate trials would overstate the evidence by up to the square root of their
 * number - 2.45x in sigma for six identical sets, which is exactly sqrt(6). Instead, for a field
 * of N numbers of which n are drawn,
 *
 *     Var = p(1-p) x N/(N-1) x sum of W(n)^2,    p = n/N
 *
 * which collapses to the single-set case and, at the other extreme, gives six identical sets six
 * times the score and six times the standard deviation - no gain in evidence at all, correctly.
 * Checked against 200,000 simulated draws for each of six arrangements, including the real sets
 * played on 2026-12-16.
 *
 * A number cannot be both swapped in and swapped out, since only a shortlist number can be
 * dropped and only a non-shortlist number can be added. So on-shortlist weights are at most zero,
 * off-shortlist weights at least zero, and the two never cancel.
 *
 * A draw whose sets all match the shortlist has every weight at zero. It carries no information
 * either way, and is kept for the record but excluded from the count.
 *
 * THE SECOND COMPARISON. The generator hands over eight-number candidates and the user chooses
 * which six of each to play. That choice, rather than any departure from the shortlist, is where
 * the judgement in question actually sits, so it gets its own score:
 *
 *     hits(the six kept) - 0.75 x hits(all eight)
 *
 * A random six of eight averages six eighths of the eight's hits, so this too has an expected
 * value of exactly zero. It is the same weight scheme as above with different numbers: +1/4 on
 * each kept number and -3/4 on each dropped one, which again sums to zero. Both comparisons
 * therefore run through one scoring core.
 *
 * It is the tighter of the two, because the eight are held fixed and only the choice of which two
 * to drop varies. Four candidates a draw carry a variance of 0.71 against roughly 5.7 for four
 * full six-number swaps against the shortlist, so a given edge resolves in about a quarter of the
 * draws. Checked against 300,000 simulated draws at one, four and six candidates.
 *
 * THE RULE FOR THE TOOL PICK is fixed here and must not be adjusted once trials exist, or the
 * benchmark moves under the test. The six numbers with the longest drought among those not yet
 * drawn this month, lowest number first on a tie. Simple on purpose: an elaborate rule invites
 * adjustment, and an adjustable benchmark measures nothing.
 *
 * The tool pick is recorded when the trial is opened and never recomputed afterwards. A pick
 * rebuilt later from a changed history would silently become a different benchmark.
 */

export const INTUITION_TRIAL_PROTOCOL = "intuition-departures-v1";
export const INTUITION_TRIAL_REGISTERED = "2026-12-17";
const FIELD = 45;
const MAIN_COUNT = 6;
/** Hypergeometric correction for drawing six of forty-five without replacement. */
const FINITE_CORRECTION = (FIELD - MAIN_COUNT) / (FIELD - 1);

export interface IntuitionTrial {
  /** The draw this was entered for. */
  targetDate: string;
  drawOrdinal: number;
  /** Fixed by the rule above at the moment the trial was opened. Never recomputed. */
  toolPick: readonly number[];
  /** Every set of six actually played for this draw. One or more. */
  playedPicks: readonly (readonly number[])[];
  /**
   * The eight-number candidates those sixes were chosen from, positionally matched to
   * `playedPicks`. Optional: a trial can record the played sixes alone, in which case only the
   * shortlist comparison applies. An entry must contain its matching six, or the pair is ignored
   * rather than scored against a candidate it did not come from.
   */
  sourceEights?: readonly (readonly number[])[];
  /** Filled in once the real result is known; absent while the trial is still open. */
  drawnMains?: readonly number[];
}

export interface IntuitionTrialSetBreakdown {
  played: number[];
  departures: number[];
  replaced: number[];
}

export interface IntuitionTrialScore {
  trial: IntuitionTrial;
  sets: IntuitionTrialSetBreakdown[];
  /** Net signed weight per number across every played set. Zero where sets cancel. */
  netWeights: Map<number, number>;
  /** Weighted drawn mains among the numbers swapped in. */
  departureHits: number;
  /** Weighted drawn mains among the numbers swapped out. */
  replacedHits: number;
  /** departureHits - replacedHits. Null expectation is exactly zero. */
  score: number;
  /** Variance under the null, accounting for every set facing the same draw. */
  variance: number;
  /** Zero everywhere means nothing to test, however the draw came out. */
  informative: boolean;
  settled: boolean;
  /** Sum of the squared net weights: the quantity the variance is built from. */
  weightSquares: number;
  /** The 8-to-6 comparison, when the source candidates were recorded. */
  selection: WeightedComparison | null;
  /** How many candidate/played pairs were usable for that comparison. */
  selectionCandidates: number;
}

export interface IntuitionArmSummary {
  trials: number;
  net: number;
  standardError: number;
  sigma: number;
}

export interface IntuitionTrialSummary {
  protocol: string;
  registered: string;
  trials: number;
  /** Settled trials where the picks actually differed. Only these carry evidence. */
  informativeTrials: number;
  totalSwaps: number;
  departureHits: number;
  replacedHits: number;
  /** Summed score; zero is the null. */
  net: number;
  meanPerTrial: number;
  standardError: number;
  sigma: number;
  verdict: string;
  /** The 8-to-6 arm, counted only over trials whose source candidates were recorded. */
  selection: IntuitionArmSummary;
  selectionVerdict: string;
}

const clean = (numbers: readonly number[] | undefined): number[] =>
  [...new Set((numbers ?? []).filter((n) => Number.isInteger(n) && n >= 1 && n <= FIELD))]
    .sort((a, b) => a - b);

/**
 * The fixed rule. Longest drought among numbers not yet drawn this month, lowest number on a tie.
 * `history` must contain only draws before the target, or the benchmark sees the answer.
 */
export function toolPickForTarget(
  history: readonly Draw[],
  monthLabel: string,
): number[] {
  const prior = history.filter((draw) => Array.isArray(draw?.main) && draw.main.length > 0);
  const thisMonth = prior.filter((draw) => String(draw.date ?? "").startsWith(monthLabel));
  const seenThisMonth = new Set(thisMonth.flatMap((draw) => [...draw.main, ...(draw.supp ?? [])]));
  const droughtOf = (number: number): number => {
    for (let index = prior.length - 1; index >= 0; index -= 1) {
      const draw = prior[index];
      if (draw.main.includes(number) || (draw.supp ?? []).includes(number)) return prior.length - 1 - index;
    }
    return prior.length;
  };
  return Array.from({ length: FIELD }, (_unused, index) => index + 1)
    .filter((number) => !seenThisMonth.has(number))
    .map((number) => ({ number, drought: droughtOf(number) }))
    .sort((left, right) => right.drought - left.drought || left.number - right.number)
    .slice(0, MAIN_COUNT)
    .map((entry) => entry.number)
    .sort((a, b) => a - b);
}

export interface WeightedComparison {
  netWeights: Map<number, number>;
  positiveHits: number;
  negativeHits: number;
  score: number;
  variance: number;
  weightSquares: number;
  informative: boolean;
}

/**
 * The one scoring core both comparisons use. Weights must sum to zero, which is what makes the
 * null expectation exactly zero; the variance follows from the squared weights and accounts for
 * every weighted number facing the same single draw.
 */
export function scoreWeights(
  netWeights: Map<number, number>,
  drawnMains: ReadonlySet<number>,
  settled: boolean,
): WeightedComparison {
  let positiveHits = 0;
  let negativeHits = 0;
  let weightSquares = 0;
  for (const [number, weight] of netWeights) {
    weightSquares += weight * weight;
    if (!settled || !drawnMains.has(number)) continue;
    if (weight > 0) positiveHits += weight;
    else if (weight < 0) negativeHits += -weight;
  }
  const p = MAIN_COUNT / FIELD;
  return {
    netWeights, positiveHits, negativeHits,
    score: positiveHits - negativeHits,
    variance: p * (1 - p) * (FIELD / (FIELD - 1)) * weightSquares,
    weightSquares,
    informative: weightSquares > 0,
  };
}

/** +1/4 on each of the six kept, -3/4 on each of the two dropped. Sums to zero. */
export function eightToSixWeights(
  pairs: readonly { eight: readonly number[]; six: readonly number[] }[],
): Map<number, number> {
  const weights = new Map<number, number>();
  const bump = (number: number, by: number) => weights.set(number, (weights.get(number) ?? 0) + by);
  for (const { eight, six } of pairs) {
    const kept = new Set(clean(six));
    const all = clean(eight);
    // score = hits(six) - (6/8) x hits(eight) = (1 - 6/8) per kept, minus (6/8) per dropped.
    const share = kept.size / all.length;
    for (const number of all) bump(number, kept.has(number) ? 1 - share : -share);
  }
  return weights;
}

/** Candidate/played pairs that are usable: the eight must actually contain its six. */
export function usableEightToSixPairs(
  trial: IntuitionTrial,
): { eight: number[]; six: number[] }[] {
  const eights = trial.sourceEights ?? [];
  return trial.playedPicks
    .map((six, index) => ({ eight: clean(eights[index] ?? []), six: clean(six) }))
    .filter(({ eight, six }) => eight.length === 8 && six.every((number) => eight.includes(number)));
}

export function scoreIntuitionTrial(trial: IntuitionTrial): IntuitionTrialScore {
  const tool = clean(trial.toolPick);
  const toolSet = new Set(tool);
  const netWeights = new Map<number, number>();
  const bump = (number: number, by: number) => netWeights.set(number, (netWeights.get(number) ?? 0) + by);

  const sets: IntuitionTrialSetBreakdown[] = (trial.playedPicks ?? []).map((raw) => {
    const played = clean(raw);
    const playedSet = new Set(played);
    const departures = played.filter((number) => !toolSet.has(number));
    const replaced = tool.filter((number) => !playedSet.has(number));
    for (const number of departures) bump(number, 1);
    for (const number of replaced) bump(number, -1);
    return { played, departures, replaced };
  });

  const settled = Array.isArray(trial.drawnMains) && trial.drawnMains.length > 0;
  const drawn = new Set(clean(trial.drawnMains));
  const shortlist = scoreWeights(netWeights, drawn, settled);
  const pairs = usableEightToSixPairs(trial);
  const selection = pairs.length > 0
    ? scoreWeights(eightToSixWeights(pairs), drawn, settled)
    : null;
  return {
    trial, sets, netWeights,
    departureHits: shortlist.positiveHits,
    replacedHits: shortlist.negativeHits,
    score: shortlist.score,
    variance: shortlist.variance,
    informative: shortlist.informative,
    settled,
    weightSquares: shortlist.weightSquares,
    selection,
    selectionCandidates: pairs.length,
  };
}

export function summarizeIntuitionTrials(
  trials: readonly IntuitionTrial[],
): IntuitionTrialSummary {
  const scores = trials.map(scoreIntuitionTrial);
  const counted = scores.filter((row) => row.settled && row.informative);
  const net = counted.reduce((sum, row) => sum + row.score, 0);
  const variance = counted.reduce((sum, row) => sum + row.variance, 0);
  const standardError = Math.sqrt(variance);
  const sigma = standardError > 0 ? net / standardError : 0;
  const totalSwaps = counted.reduce((sum, row) => sum + row.sets.reduce((inner, set) => inner + set.departures.length, 0), 0);
  const selectionRows = scores.filter((row) => row.settled && row.selection?.informative);
  const selectionNet = selectionRows.reduce((sum, row) => sum + (row.selection?.score ?? 0), 0);
  const selectionVariance = selectionRows.reduce((sum, row) => sum + (row.selection?.variance ?? 0), 0);
  const selectionError = Math.sqrt(selectionVariance);
  const selectionSigma = selectionError > 0 ? selectionNet / selectionError : 0;
  return {
    protocol: INTUITION_TRIAL_PROTOCOL,
    registered: INTUITION_TRIAL_REGISTERED,
    trials: trials.length,
    selection: {
      trials: selectionRows.length, net: selectionNet,
      standardError: selectionError, sigma: selectionSigma,
    },
    selectionVerdict: selectionRows.length === 0
      ? "No trial yet records the eight-number candidates the sixes were chosen from."
      : `${selectionRows.length} trial${selectionRows.length === 1 ? "" : "s"}: your choice of which numbers to drop is ${selectionNet > 0 ? "ahead" : selectionNet < 0 ? "behind" : "level"} by ${selectionNet >= 0 ? "+" : ""}${selectionNet.toFixed(2)} mains, ${Math.abs(selectionSigma).toFixed(2)} standard errors. A count, not a verdict on skill.`,
    informativeTrials: counted.length,
    totalSwaps,
    departureHits: counted.reduce((sum, row) => sum + row.departureHits, 0),
    replacedHits: counted.reduce((sum, row) => sum + row.replacedHits, 0),
    net,
    meanPerTrial: counted.length ? net / counted.length : 0,
    standardError,
    sigma,
    verdict: verdictFor(counted.length, net, standardError, sigma),
  };
}

function verdictFor(trials: number, net: number, standardError: number, sigma: number): string {
  if (trials === 0) return "No settled trial where the picks differed. Nothing to report yet.";
  if (standardError === 0) return "No swaps recorded yet, so nothing has been tested.";
  const direction = net > 0 ? "ahead of" : net < 0 ? "behind" : "level with";
  const strength = Math.abs(sigma) >= 2
    ? "past two standard errors, which is the bar this app uses elsewhere"
    : "well inside what chance produces";
  return `${trials} trial${trials === 1 ? "" : "s"}: departures are ${direction} the tool picks by ${net >= 0 ? "+" : ""}${net} main${Math.abs(net) === 1 ? "" : "s"}, ${Math.abs(sigma).toFixed(2)} standard errors, ${strength}. A count, not a verdict on skill.`;
}

/**
 * How many trials it would take to see an effect of a given size, so the wait is known in advance
 * rather than discovered. Assumes a full six-number swap each time, the most informative case;
 * smaller swaps need proportionally more.
 */
export function trialsNeededForEffect(mainsPerDraw: number, sigmas = 2): number {
  const effect = Math.abs(mainsPerDraw);
  if (effect <= 0) return Number.POSITIVE_INFINITY;
  const perTrialVariance = FINITE_CORRECTION * MAIN_COUNT * (2 * MAIN_COUNT / FIELD);
  return Math.ceil((sigmas ** 2) * perTrialVariance / (effect ** 2));
}

export function describeIntuitionTrials(summary: IntuitionTrialSummary): string {
  return [
    `${summary.protocol} registered ${summary.registered}`,
    `${summary.informativeTrials}/${summary.trials} settled trials with a swap`,
    `${summary.totalSwaps} numbers swapped`,
    `departures ${summary.departureHits} vs replaced ${summary.replacedHits}`,
    `net ${summary.net >= 0 ? "+" : ""}${summary.net} (${summary.sigma >= 0 ? "+" : ""}${summary.sigma.toFixed(2)}sd)`,
    "null expectation is exactly zero; the tool rule is fixed and must not be changed",
  ].join(" · ");
}


export const INTUITION_TRIAL_STORAGE_KEY = "windfall:intuition-trials:v1";
export const INTUITION_TRIAL_UPDATED_EVENT = "windfall:intuition-trials:updated";

const isTrial = (value: unknown): value is IntuitionTrial => {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<IntuitionTrial>;
  return typeof row.targetDate === "string"
    && Number.isInteger(row.drawOrdinal)
    && Array.isArray(row.toolPick) && row.toolPick.length === MAIN_COUNT
    && Array.isArray(row.playedPicks) && row.playedPicks.length > 0
    && row.playedPicks.every((set) => Array.isArray(set) && clean(set).length === MAIN_COUNT)
    && (row.sourceEights === undefined
      || (Array.isArray(row.sourceEights)
        && row.sourceEights.every((set) => Array.isArray(set) && clean(set).length === 8)))
    && (row.drawnMains === undefined
      || (Array.isArray(row.drawnMains) && row.drawnMains.length === MAIN_COUNT));
};

/** A trial stored before several sets were supported held a single `playedPick`. */
const normalizeStoredTrial = (value: unknown): unknown => {
  if (!value || typeof value !== "object") return value;
  const row = value as Record<string, unknown>;
  if (Array.isArray(row.playedPick) && !row.playedPicks) {
    return { ...row, playedPicks: [row.playedPick] };
  }
  return row;
};

export function loadIntuitionTrials(storage: Storage = window.localStorage): IntuitionTrial[] {
  try {
    const raw = storage.getItem(INTUITION_TRIAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalizeStoredTrial).filter(isTrial)
      .sort((left, right) => left.targetDate.localeCompare(right.targetDate));
  } catch {
    return [];
  }
}

export function saveIntuitionTrials(trials: readonly IntuitionTrial[], storage: Storage = window.localStorage): void {
  storage.setItem(INTUITION_TRIAL_STORAGE_KEY, JSON.stringify(trials.filter(isTrial)));
  if (typeof window !== "undefined" && storage === window.localStorage) {
    window.dispatchEvent(new Event(INTUITION_TRIAL_UPDATED_EVENT));
  }
}

/**
 * Add or update one trial, keyed on its target date.
 *
 * A trial that already carries a recorded result is closed: neither its tool pick nor the six
 * played can be altered afterwards, because editing either once the outcome is known is how a
 * record of what happened turns into a record of what one wishes had happened. Only an unsettled
 * trial accepts changes, and the result itself can always be filled in or corrected.
 */
export function upsertIntuitionTrial(
  trials: readonly IntuitionTrial[],
  next: IntuitionTrial,
): { trials: IntuitionTrial[]; rejected: string | null } {
  if (!isTrial(next)) return { trials: [...trials], rejected: "The shortlist and every played set must hold six valid numbers." };
  const existing = trials.find((row) => row.targetDate === next.targetDate);
  if (existing && Array.isArray(existing.drawnMains) && existing.drawnMains.length === MAIN_COUNT) {
    const asKey = (sets: readonly (readonly number[])[]) =>
      sets.map((set) => clean(set).join(",")).sort().join(" | ");
    const samePicks = clean(existing.toolPick).join() === clean(next.toolPick).join()
      && asKey(existing.playedPicks) === asKey(next.playedPicks);
    if (!samePicks) {
      return {
        trials: [...trials],
        rejected: `The trial for ${next.targetDate} already has its result recorded, so the picks are locked.`,
      };
    }
  }
  const merged = trials.filter((row) => row.targetDate !== next.targetDate).concat(next);
  return { trials: merged.sort((left, right) => left.targetDate.localeCompare(right.targetDate)), rejected: null };
}
