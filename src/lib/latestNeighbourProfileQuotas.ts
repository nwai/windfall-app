import type { Draw } from "../types";
import { sortDrawsChronologically } from "./recentDraws";
import { chooseCount } from "./combinatorics";

/**
 * Joint ±1/±2 neighbour profiles, measured against the previous draw, with the observed
 * distribution of a history window turned into per-profile candidate quotas.
 *
 * Two scopes are involved and they are deliberately NOT the same knob:
 *
 *  - The cloud is always built from all eight of the previous draw's numbers. All eight were
 *    really drawn, so all eight are real evidence of where the next draw sat relative to them.
 *  - The counted numbers are the six a standard entry plays, by default. An entry is six
 *    numbers, so counting a candidate's two unplayed slots would score a profile the buyer
 *    never holds. On this history the two bases disagree for 79.7% of draws, so the choice
 *    is not cosmetic.
 *
 * A number that is ±1 of one previous number and ±2 of another counts once in each column and
 * fills one slot, so pm1 + pm2 can exceed the number of distinct numbers involved.
 *
 * Observed shares are descriptive. They say how often a profile has occurred, not how likely
 * it is to occur next, and matching them is a construction choice with no predictive claim.
 */

export type NeighbourProfileCountScope = "mains" | "all8";

const LOTTERY_MIN = 1;
const LOTTERY_MAX = 45;
export const NEIGHBOUR_PROFILE_ENTRY_SIZE = 6;
export const NEIGHBOUR_PROFILE_DRAW_SIZE = 8;

const validNumber = (value: unknown): value is number => (
  typeof value === "number" && Number.isInteger(value) && Number.isFinite(value)
  && value >= LOTTERY_MIN && value <= LOTTERY_MAX
);

const uniqueValid = (numbers: readonly number[]): number[] => {
  const seen = new Set<number>();
  for (const number of numbers) if (validNumber(number)) seen.add(number);
  return [...seen].sort((left, right) => left - right);
};

export interface NeighbourProfileCloud {
  /** ±1 of at least one previous number. */
  pm1: Set<number>;
  /** ±2 of at least one previous number. */
  pm2: Set<number>;
  /** In both columns, so one slot serves both counts. */
  both: Set<number>;
  /** In either column. */
  union: Set<number>;
  sourceNumbers: number[];
}

export function buildNeighbourProfileCloud(previousDrawNumbers: readonly number[]): NeighbourProfileCloud {
  const sourceNumbers = uniqueValid(previousDrawNumbers);
  const pm1 = new Set<number>();
  const pm2 = new Set<number>();
  for (const source of sourceNumbers) {
    for (const offset of [-1, 1]) {
      const target = source + offset;
      if (validNumber(target)) pm1.add(target);
    }
    for (const offset of [-2, 2]) {
      const target = source + offset;
      if (validNumber(target)) pm2.add(target);
    }
  }
  const both = new Set([...pm1].filter((number) => pm2.has(number)));
  return { pm1, pm2, both, union: new Set([...pm1, ...pm2]), sourceNumbers };
}

export interface NeighbourProfile { pm1: number; pm2: number }

export const neighbourProfileKey = ({ pm1, pm2 }: NeighbourProfile): string => `${pm1}/${pm2}`;

export const parseNeighbourProfileKey = (key: string): NeighbourProfile | null => {
  const match = String(key ?? "").trim().match(/^(\d+)\/(\d+)$/);
  if (!match) return null;
  const pm1 = Number(match[1]);
  const pm2 = Number(match[2]);
  if (!Number.isInteger(pm1) || !Number.isInteger(pm2)) return null;
  return { pm1, pm2 };
};

export const formatNeighbourProfile = ({ pm1, pm2 }: NeighbourProfile): string => `±1 ${pm1} / ±2 ${pm2}`;

export function neighbourProfileForNumbers(
  numbers: readonly number[],
  cloud: NeighbourProfileCloud,
): NeighbourProfile {
  let pm1 = 0;
  let pm2 = 0;
  for (const number of uniqueValid(numbers)) {
    if (cloud.pm1.has(number)) pm1 += 1;
    if (cloud.pm2.has(number)) pm2 += 1;
  }
  return { pm1, pm2 };
}

export const neighbourProfileNumbersForScope = (
  row: { main: readonly number[]; supp?: readonly number[] },
  scope: NeighbourProfileCountScope,
): number[] => (scope === "mains" ? [...row.main] : [...row.main, ...(row.supp ?? [])]);

export const neighbourProfileScopeSize = (scope: NeighbourProfileCountScope): number => (
  scope === "mains" ? NEIGHBOUR_PROFILE_ENTRY_SIZE : NEIGHBOUR_PROFILE_DRAW_SIZE
);

export const neighbourProfileScopeLabel = (scope: NeighbourProfileCountScope): string => (
  scope === "mains" ? "the six played numbers" : "all eight numbers"
);

export interface NeighbourProfileDistributionRow extends NeighbourProfile {
  profile: string;
  observed: number;
  percent: number;
}

export interface NeighbourProfileDistribution {
  /** Consecutive real draw pairs the distribution is measured over. */
  transitions: number;
  countScope: NeighbourProfileCountScope;
  rows: NeighbourProfileDistributionRow[];
  /** Draw pairs dropped because a row did not carry a full set of valid numbers. */
  skipped: number;
}

/**
 * Observed joint profile distribution of a history window. Real counts only: a profile that
 * never occurred gets no row rather than a smoothed share, because inventing a share here
 * would put a number in front of the user that no draw ever produced.
 */
export function buildNeighbourProfileDistribution(
  history: readonly Draw[],
  countScope: NeighbourProfileCountScope = "mains",
): NeighbourProfileDistribution {
  const ordered = sortDrawsChronologically(history.filter((draw) => !draw.isSimulated));
  const counts = new Map<string, NeighbourProfileDistributionRow>();
  let transitions = 0;
  let skipped = 0;
  const wanted = neighbourProfileScopeSize(countScope);

  for (let index = 1; index < ordered.length; index += 1) {
    const previousNumbers = uniqueValid([...ordered[index - 1].main, ...(ordered[index - 1].supp ?? [])]);
    const counted = uniqueValid(neighbourProfileNumbersForScope(ordered[index], countScope));
    if (previousNumbers.length !== NEIGHBOUR_PROFILE_DRAW_SIZE || counted.length !== wanted) {
      skipped += 1;
      continue;
    }
    const profile = neighbourProfileForNumbers(counted, buildNeighbourProfileCloud(previousNumbers));
    const key = neighbourProfileKey(profile);
    const row = counts.get(key);
    if (row) row.observed += 1;
    else counts.set(key, { ...profile, profile: key, observed: 1, percent: 0 });
    transitions += 1;
  }

  const rows = [...counts.values()]
    .map((row) => ({ ...row, percent: transitions > 0 ? (row.observed / transitions) * 100 : 0 }))
    .sort((left, right) => (
      right.observed - left.observed || left.pm1 - right.pm1 || left.pm2 - right.pm2
    ));
  return { transitions, countScope, rows, skipped };
}

export interface NeighbourProfileReachability {
  reachable: Set<string>;
  unreachable: Map<string, string>;
}

/**
 * Which profiles the current cloud and pool can actually produce. Allocating to a profile that
 * cannot be built would quietly return fewer candidates than asked for and look like a broken
 * generator, so the caller is told up front instead.
 */
export function neighbourProfileReachability(
  cloud: NeighbourProfileCloud,
  availableNumbers: readonly number[],
  profiles: readonly NeighbourProfile[],
  scope: NeighbourProfileCountScope = "mains",
): NeighbourProfileReachability {
  const available = uniqueValid(availableNumbers);
  const slots = neighbourProfileScopeSize(scope);
  const inBoth = available.filter((number) => cloud.both.has(number)).length;
  const onlyPm1 = available.filter((number) => cloud.pm1.has(number) && !cloud.both.has(number)).length;
  const onlyPm2 = available.filter((number) => cloud.pm2.has(number) && !cloud.both.has(number)).length;
  const neither = available.filter((number) => !cloud.union.has(number)).length;

  const reachable = new Set<string>();
  const unreachable = new Map<string, string>();
  for (const profile of profiles) {
    const key = neighbourProfileKey(profile);
    const { pm1, pm2 } = profile;
    let ok = false;
    // overlap = numbers counted in both columns; each uses a single slot.
    const maxOverlap = Math.min(pm1, pm2, inBoth);
    for (let overlap = Math.max(0, pm1 + pm2 - slots); overlap <= maxOverlap; overlap += 1) {
      const needPm1Only = pm1 - overlap;
      const needPm2Only = pm2 - overlap;
      const used = needPm1Only + needPm2Only + overlap;
      if (needPm1Only > onlyPm1 || needPm2Only > onlyPm2 || used > slots) continue;
      if (slots - used > neither) continue;
      ok = true;
      break;
    }
    if (ok) reachable.add(key);
    else {
      unreachable.set(key, `${formatNeighbourProfile(profile)} needs more than the pool offers `
        + `(eligible ±1 only ${onlyPm1}, ±2 only ${onlyPm2}, both ${inBoth}, neither ${neither}, slots ${slots})`);
    }
  }
  return { reachable, unreachable };
}

/**
 * The cloud with its ±1 and ±2 columns narrowed to the numbers the eligibility screen kept.
 *
 * Without this the quota system and the eligibility screen disagree about what a neighbour is:
 * a number the screen disqualified for a long drought could still be the only number able to
 * satisfy an allocated profile, so the trace would report it as ineligible while the generator
 * built candidates around it. The screen decides, and the quotas follow.
 *
 * The source numbers are left alone; only membership of the two columns narrows.
 */
export function screenNeighbourProfileCloud(
  cloud: NeighbourProfileCloud,
  eligibleNumbers: readonly number[] | null | undefined,
): NeighbourProfileCloud {
  if (!eligibleNumbers) return cloud;
  const keep = new Set(uniqueValid(eligibleNumbers));
  const pm1 = new Set([...cloud.pm1].filter((number) => keep.has(number)));
  const pm2 = new Set([...cloud.pm2].filter((number) => keep.has(number)));
  return {
    pm1,
    pm2,
    both: new Set([...pm1].filter((number) => pm2.has(number))),
    union: new Set([...pm1, ...pm2]),
    sourceNumbers: cloud.sourceNumbers,
  };
}

export interface NeighbourProfileCapacity {
  profile: string;
  pm1: number;
  pm2: number;
  /** Distinct selections of the counted slots at this profile. */
  countedSets: number;
  /** Distinct whole rows, once the remaining slots are filled from the rest of the pool. */
  rows: number;
}

/**
 * How many distinct rows each profile can actually supply, counted rather than sampled.
 *
 * Knowing a profile is reachable is not enough to allocate to it. A profile with a single
 * arrangement available will take one row and report the rest as a shortfall, which reads as a
 * failing generator rather than a full one. At profile (p, q) the counted slots can be filled
 * C(both, v) x C(pm1 only, p-v) x C(pm2 only, q-v) x C(neither, remaining) ways, summed over the
 * overlap v, because a number in both columns spends one slot while answering both counts.
 */
export function neighbourProfileRowCounts(
  cloud: NeighbourProfileCloud,
  availableNumbers: readonly number[],
  profiles: readonly NeighbourProfile[],
  scope: NeighbourProfileCountScope = "mains",
  candidateSize: number = NEIGHBOUR_PROFILE_DRAW_SIZE,
): Map<string, NeighbourProfileCapacity> {
  const available = uniqueValid(availableNumbers);
  const slots = neighbourProfileScopeSize(scope);
  const inBoth = available.filter((number) => cloud.both.has(number)).length;
  const onlyPm1 = available.filter((number) => cloud.pm1.has(number) && !cloud.both.has(number)).length;
  const onlyPm2 = available.filter((number) => cloud.pm2.has(number) && !cloud.both.has(number)).length;
  const neither = available.filter((number) => !cloud.union.has(number)).length;
  // Slots the profile does not count are filled from whatever the pool has left over.
  const spare = chooseCount(Math.max(0, available.length - slots), Math.max(0, candidateSize - slots));

  const counts = new Map<string, NeighbourProfileCapacity>();
  for (const profile of profiles) {
    const key = neighbourProfileKey(profile);
    if (counts.has(key)) continue;
    const { pm1, pm2 } = profile;
    let countedSets = 0;
    const maxOverlap = Math.min(pm1, pm2, inBoth);
    for (let overlap = Math.max(0, pm1 + pm2 - slots); overlap <= maxOverlap; overlap += 1) {
      const needPm1Only = pm1 - overlap;
      const needPm2Only = pm2 - overlap;
      const used = needPm1Only + needPm2Only + overlap;
      if (needPm1Only < 0 || needPm2Only < 0 || used > slots) continue;
      countedSets += chooseCount(inBoth, overlap)
        * chooseCount(onlyPm1, needPm1Only)
        * chooseCount(onlyPm2, needPm2Only)
        * chooseCount(neither, slots - used);
    }
    counts.set(key, { profile: key, pm1, pm2, countedSets, rows: countedSets * spare });
  }
  return counts;
}

/**
 * Largest-remainder allocation of `requested` candidates across profiles in proportion to their
 * observed counts. Same method as the odd/even ratio quotas, so the two behave alike.
 */
export function allocateNeighbourProfileQuotas(
  requested: number,
  rows: readonly { profile: string; observed: number }[],
): Record<string, number> {
  const target = Math.max(0, Math.floor(Number.isFinite(requested) ? requested : 0));
  const usable = rows.filter((row) => row.observed > 0 && parseNeighbourProfileKey(row.profile));
  const observedTotal = usable.reduce((sum, row) => sum + row.observed, 0);
  if (target <= 0 || observedTotal <= 0) return {};

  const allocations = usable.map((row, index) => {
    const exact = (row.observed / observedTotal) * target;
    const floor = Math.floor(exact);
    return { key: row.profile, index, observed: row.observed, floor, remainder: exact - floor };
  });

  const quotas: Record<string, number> = {};
  let assigned = 0;
  for (const allocation of allocations) {
    quotas[allocation.key] = allocation.floor;
    assigned += allocation.floor;
  }

  [...allocations]
    .sort((left, right) => (
      right.remainder - left.remainder || right.observed - left.observed || left.index - right.index
    ))
    .slice(0, Math.max(0, target - assigned))
    .forEach((allocation) => { quotas[allocation.key] += 1; });

  return Object.fromEntries(Object.entries(quotas).filter(([, quota]) => quota > 0));
}

export interface NeighbourProfileQuotaPlan {
  countScope: NeighbourProfileCountScope;
  distribution: NeighbourProfileDistribution;
  quotas: Record<string, number>;
  /** Profiles the observed history asked for but the current pool cannot build. */
  droppedProfiles: Map<string, string>;
  /** Candidates that could not be allocated because every observed profile was unreachable. */
  unallocated: number;
  /** Distinct rows each allocated profile can supply. Counted, not estimated. */
  capacity: Map<string, NeighbourProfileCapacity>;
  /**
   * Profiles whose proportional share exceeded what the pool holds, with the share asked for
   * and the rows that exist. The quota is lowered to the real figure rather than back-filled
   * from another profile, which would quietly distort the observed distribution.
   */
  cappedProfiles: Map<string, { requested: number; capacity: number }>;
  /** Rows available across every allocated profile: the most a run can produce. */
  totalCapacity: number;
  /** True when the eligibility screen narrowed the cloud the quotas were counted against. */
  screenedByEligibility: boolean;
  summary: string;
}

export function buildNeighbourProfileQuotaPlan(
  requested: number,
  history: readonly Draw[],
  options: {
    countScope?: NeighbourProfileCountScope;
    cloud?: NeighbourProfileCloud | null;
    availableNumbers?: readonly number[];
    /**
     * Numbers the eligibility screen kept. When given, the cloud is narrowed to these before
     * anything is counted, so the quotas and the screen agree on what counts as a neighbour.
     */
    eligibleNeighbours?: readonly number[] | null;
    /** Numbers per candidate, for counting the slots a profile does not itself cover. */
    candidateSize?: number;
  } = {},
): NeighbourProfileQuotaPlan {
  const countScope = options.countScope ?? "mains";
  const distribution = buildNeighbourProfileDistribution(history, countScope);
  let rows = distribution.rows;
  const droppedProfiles = new Map<string, string>();
  const screenedByEligibility = !!options.cloud && !!options.eligibleNeighbours;
  const cloud = options.cloud
    ? screenNeighbourProfileCloud(options.cloud, options.eligibleNeighbours)
    : null;

  let capacity = new Map<string, NeighbourProfileCapacity>();
  if (cloud && options.availableNumbers) {
    const { reachable, unreachable } = neighbourProfileReachability(
      cloud, options.availableNumbers, rows, countScope,
    );
    for (const [key, reason] of unreachable) droppedProfiles.set(key, reason);
    rows = rows.filter((row) => reachable.has(row.profile));
    capacity = neighbourProfileRowCounts(
      cloud, options.availableNumbers, rows, countScope,
      options.candidateSize ?? NEIGHBOUR_PROFILE_DRAW_SIZE,
    );
  }

  const target = Math.max(0, Math.floor(Number.isFinite(requested) ? requested : 0));
  const proportional = allocateNeighbourProfileQuotas(target, rows);
  // Lowered to what exists rather than back-filled from a profile that has room, which would
  // move rows away from the observed distribution the quota is there to reproduce.
  const cappedProfiles = new Map<string, { requested: number; capacity: number }>();
  const quotas: Record<string, number> = {};
  for (const [key, share] of Object.entries(proportional)) {
    const available = capacity.get(key)?.rows;
    if (available !== undefined && share > available) {
      cappedProfiles.set(key, { requested: share, capacity: available });
      if (available > 0) quotas[key] = available;
    } else {
      quotas[key] = share;
    }
  }
  const allocated = Object.values(quotas).reduce((sum, quota) => sum + quota, 0);
  const totalCapacity = [...capacity.values()].reduce((sum, row) => sum + row.rows, 0);
  const summary = [
    `profile quotas over ${neighbourProfileScopeLabel(countScope)}`,
    `${distribution.transitions} draw transitions`,
    rows.length ? `${rows.length} observed profiles` : "no observed profiles",
    screenedByEligibility ? "cloud narrowed to screened-eligible numbers" : null,
    droppedProfiles.size ? `${droppedProfiles.size} unreachable from the current pool` : null,
    capacity.size ? `${totalCapacity} rows available` : null,
    cappedProfiles.size ? `${cappedProfiles.size} capped to what the pool holds` : null,
    `allocated ${allocated}/${target}`,
  ].filter(Boolean).join(" · ");

  return {
    countScope, distribution, quotas, droppedProfiles,
    unallocated: target - allocated,
    capacity, cappedProfiles, totalCapacity, screenedByEligibility, summary,
  };
}

export interface NeighbourProfileQuotaResult<T> {
  candidates: T[];
  quotas: Record<string, number>;
  acceptedProfiles: Record<string, number>;
  shortfalls: Record<string, number>;
}

export function applyNeighbourProfileQuotas<T extends { main: number[]; supp?: number[] }>(
  candidates: readonly T[],
  requested: number,
  quotas: Record<string, number>,
  cloud: NeighbourProfileCloud,
  countScope: NeighbourProfileCountScope = "mains",
): NeighbourProfileQuotaResult<T> {
  const target = Math.max(0, Math.floor(Number.isFinite(requested) ? requested : 0));
  const picked: T[] = [];
  const acceptedProfiles: Record<string, number> = {};

  for (const candidate of candidates) {
    if (picked.length >= target) break;
    const key = neighbourProfileKey(neighbourProfileForNumbers(
      neighbourProfileNumbersForScope(candidate, countScope), cloud,
    ));
    const quota = quotas[key] ?? 0;
    if (quota <= 0 || (acceptedProfiles[key] ?? 0) >= quota) continue;
    picked.push(candidate);
    acceptedProfiles[key] = (acceptedProfiles[key] ?? 0) + 1;
  }

  const shortfalls: Record<string, number> = {};
  for (const [key, quota] of Object.entries(quotas)) {
    const missing = quota - (acceptedProfiles[key] ?? 0);
    if (missing > 0) shortfalls[key] = missing;
  }
  return { candidates: picked, quotas, acceptedProfiles, shortfalls };
}

export function summarizeNeighbourProfileQuotas(quotas: Record<string, number>): string {
  const entries = Object.entries(quotas).sort(([left], [right]) => {
    const a = parseNeighbourProfileKey(left);
    const b = parseNeighbourProfileKey(right);
    if (!a || !b) return left.localeCompare(right);
    return a.pm1 - b.pm1 || a.pm2 - b.pm2;
  });
  return entries.length
    ? entries.map(([key, quota]) => `${key.replace("/", "/±2 ").replace(/^/, "±1 ")}:${quota}`).join(", ")
    : "no quota";
}

/**
 * The cloud expressed in the shape `buildLatestNeighbourExactCountPlan` expects, so the profile
 * mode constructs its numbers with the same combinatorics the exact-count mode already uses
 * rather than a second copy of that arithmetic. The difference is the mask: this is the plain
 * +/-1 / +/-2 cloud of the previous draw, which is the definition the observed distribution was
 * measured with, so target and measurement describe the same thing.
 */
export function neighbourProfileCloudTargets(
  cloud: NeighbourProfileCloud,
): { number: number; offsets: number[] }[] {
  return [...cloud.union].sort((left, right) => left - right).map((number) => ({
    number,
    offsets: [
      ...(cloud.pm1.has(number) ? [1] : []),
      ...(cloud.pm2.has(number) ? [2] : []),
    ],
  }));
}

/**
 * Picks the next profile to build, weighted by how many of its quota are still outstanding, so a
 * run fills its rare profiles instead of leaving them to chance. Returns null once every quota is
 * met. The weighting is over outstanding need only; it carries no claim about likelihood.
 */
export function nextNeighbourProfileTarget(
  quotas: Record<string, number>,
  filled: Record<string, number>,
  random: () => number,
): NeighbourProfile | null {
  const outstanding = Object.entries(quotas)
    .map(([key, quota]) => ({ key, profile: parseNeighbourProfileKey(key), need: quota - (filled[key] ?? 0) }))
    .filter((entry): entry is { key: string; profile: NeighbourProfile; need: number } => (
      entry.profile !== null && entry.need > 0
    ));
  const total = outstanding.reduce((sum, entry) => sum + entry.need, 0);
  if (total <= 0) return null;
  let draw = random() * total;
  for (const entry of outstanding) {
    draw -= entry.need;
    if (draw < 0) return entry.profile;
  }
  return outstanding[outstanding.length - 1].profile;
}

/**
 * The eight numbers of the most recent real draw, chosen after a chronological sort rather than
 * by trusting the array's order, and ignoring simulated rows. Matches how
 * analyzeLatestNeighbourSupport picks its latest draw, so the panel and the generator agree on
 * which draw the cloud comes from. Returns an empty array when there is no usable draw.
 */
export function latestRealDrawNumbers(history: readonly Draw[]): number[] {
  const real = sortDrawsChronologically(history.filter((draw) => !draw.isSimulated));
  const latest = real.length > 0 ? real[real.length - 1] : null;
  if (!latest) return [];
  return uniqueValid([...latest.main, ...(latest.supp ?? [])]);
}

export interface NeighbourSourceLink { offset: -2 | -1 | 1 | 2; source: number }

/**
 * Which of the previous draw's numbers put `number` in the cloud, and at what offset. One number
 * can be reached from several sources and at both distances, so every link is listed.
 */
export function neighbourSourcesFor(
  number: number,
  cloud: NeighbourProfileCloud,
): NeighbourSourceLink[] {
  if (!validNumber(number)) return [];
  const sources = new Set(cloud.sourceNumbers);
  const links: NeighbourSourceLink[] = [];
  for (const offset of [-2, -1, 1, 2] as const) {
    // number = source + offset, so the source sits at number - offset.
    const source = number - offset;
    if (sources.has(source)) links.push({ offset, source });
  }
  return links;
}

export type NeighbourBadge = "pm1" | "pm2" | "both";

/** The badge a number earns against the cloud, or null when it is not a neighbour at all. */
export function neighbourBadgeFor(number: number, cloud: NeighbourProfileCloud): NeighbourBadge | null {
  const inPm1 = cloud.pm1.has(number);
  const inPm2 = cloud.pm2.has(number);
  if (inPm1 && inPm2) return "both";
  if (inPm1) return "pm1";
  if (inPm2) return "pm2";
  return null;
}

export const NEIGHBOUR_BADGE_LABELS: Record<NeighbourBadge, string> = {
  pm1: "\u00b11",
  pm2: "\u00b12",
  both: "\u00b11 & \u00b12",
};

/** Plain-language account of why a number carries its badge, for tooltips and screen readers. */
export function describeNeighbourSources(number: number, cloud: NeighbourProfileCloud): string | null {
  const links = neighbourSourcesFor(number, cloud);
  if (links.length === 0) return null;
  const parts = links.map(({ offset, source }) => (
    `${offset > 0 ? "+" : "\u2212"}${Math.abs(offset)} from ${source}`
  ));
  const list = parts.length === 1
    ? parts[0]
    : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  return `${number} is ${list} in the latest draw`;
}
