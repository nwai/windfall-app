import { chooseBounded } from "./monthlyBucketCoveragePlanner";

export interface LatestNeighbourExactCounts { pm1: number; pm2: number }
export interface LatestNeighbourCountSettings extends LatestNeighbourExactCounts { enabled: boolean }

export function normalizeLatestNeighbourCountSettings(value?: Partial<LatestNeighbourCountSettings>): LatestNeighbourCountSettings {
  const count = (n: number | undefined) => typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.min(8, Math.trunc(n))) : 1;
  return { enabled: value?.enabled === true, pm1: count(value?.pm1), pm2: count(value?.pm2) };
}

export const formatLatestNeighbourExactCounts = ({ pm1, pm2 }: LatestNeighbourExactCounts) => `exact ±1 ${pm1} / ±2 ${pm2}`;

// Pools are indexed by membership: neither, ±1 only, ±2 only, both.
export function buildLatestNeighbourExactCountPlan(
  // Only the mask and the draw date are used, so the contract asks for only those. That lets the
  // profile mode pass the plain +/-1 / +/-2 cloud while the exact-count mode passes its screened
  // target list, with one copy of the combinatorics serving both.
  analysis: {
    targets: readonly { number: number; offsets: readonly number[] }[];
    latestDrawDate: string | null;
  },
  requested: LatestNeighbourExactCounts,
  available: readonly number[],
  /**
   * How many slots the counts must fit into. Defaults to a whole draw's eight, which is what the
   * exact-count mode constructs. Pass 6 to build the counts inside the played six instead, which
   * is what the profile-distribution mode needs.
   */
  totalSlots = 8,
) {
  const mask = new Map(analysis.targets.map(({ number, offsets }) => [number,
    Number(offsets.some(offset => Math.abs(offset) === 1)) + 2 * Number(offsets.some(offset => Math.abs(offset) === 2)),
  ]));
  const availableSet = new Set(available);
  const pools = [[], [], [], []] as number[][];
  for (const number of availableSet) pools[mask.get(number) ?? 0].push(number);
  const countsFor = (numbers: readonly number[]) => {
    let pm1 = 0, pm2 = 0;
    for (const number of numbers) {
      const membership = mask.get(number) ?? 0;
      pm1 += membership & 1;
      pm2 += (membership >> 1) & 1;
    }
    return { pm1, pm2 };
  };
  const availability = { pm1: pools[1].length + pools[3].length, pm2: pools[2].length + pools[3].length,
    both: pools[3].length, neither: pools[0].length };
  const allocationsFor = (seeds: readonly number[]) => {
    const picked = new Set(seeds);
    const remaining = pools.map(pool => pool.filter(number => !picked.has(number)));
    const allocations: { counts: number[]; combinations: number }[] = [];
    if ([requested.pm1, requested.pm2].some(n => !Number.isInteger(n) || n < 0 || n > 8) ||
      picked.size !== seeds.length || seeds.some(number => !availableSet.has(number))) return { remaining, allocations };
    const slots = totalSlots - seeds.length;
    const seeded = countsFor(seeds);
    const need1 = requested.pm1 - seeded.pm1, need2 = requested.pm2 - seeded.pm2;
    for (let both = 0; both <= Math.min(remaining[3].length, need1, need2, slots); both += 1) {
      const one = need1 - both, two = need2 - both;
      const counts = [slots - one - two - both, one, two, both];
      if (counts.some((n, i) => n < 0 || n > remaining[i].length)) continue;
      allocations.push({ counts, combinations: counts.reduce((weight, n, i) => weight * chooseBounded(remaining[i].length, n), 1) });
    }
    return { remaining, allocations };
  };
  const errorFor = (forced: readonly number[], feasible = allocationsFor(forced).allocations.length > 0) => {
    if (!analysis.latestDrawDate) return "Separate neighbour counts need a usable latest real draw";
    const forcedCounts = countsFor(forced);
    if (forcedCounts.pm1 > requested.pm1 || forcedCounts.pm2 > requested.pm2) {
      return `Forced numbers already supply ±1 ${forcedCounts.pm1} / ±2 ${forcedCounts.pm2}, exceeding the requested ${formatLatestNeighbourExactCounts(requested)}`;
    }
    return feasible ? null : `Cannot fit ${formatLatestNeighbourExactCounts(requested)} in ${totalSlots === 8 ? "eight" : totalSlots} slots after exclusions and forced inclusions (eligible ±1 ${availability.pm1}, ±2 ${availability.pm2}, both ${availability.both}, neither ${availability.neither})`;
  };
  return { availability, countsFor, allocationsFor, errorFor };
}
