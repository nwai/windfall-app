import { parseOddEvenRatio } from "./oddEvenRatios";
import { chooseCount } from "./combinatorics";

/**
 * Can the numbers actually available reach the odd/even ratios the generator has been asked
 * to fill, and how many distinct candidates exist at each one?
 *
 * This is counted, not sampled. A ratio needing more odd numbers than the pool holds is
 * unreachable however long the generator runs and whatever the attempt multiplier is set to,
 * and saying so before a run beats reporting it afterwards as a shortfall that looks like bad
 * luck. The counts are exact: at ratio odd:even the pool can form C(poolOdd, odd) x
 * C(poolEven, even) distinct sets, and no more.
 *
 * The ceiling reported here comes from the odd/even quotas alone. Every other active quota -
 * neighbour profiles, terminal runs, monthly minimums - can only lower it, never raise it, so
 * `rowCeiling` is an upper bound on what a run can produce and never a promise.
 */

export interface OddEvenRatioReachability {
  ratio: string;
  odd: number;
  even: number;
  /** Distinct candidate sets the pool can form at this ratio. Exact; 0 when unreachable. */
  sets: number;
  /** Distinct whole rows, once the supplementary slots are designated. */
  rows: number;
  reachable: boolean;
  /** How many more odd / even numbers the pool would need. Null when reachable. */
  needs: { odd: number; even: number } | null;
  /** Quota slots this ratio was allocated, when an allocation was supplied. */
  allocated: number | null;
  /** Allocated slots the pool cannot supply, even with every distinct set used once. */
  unfillable: number | null;
}

export interface OddEvenRatioFeasibility {
  poolSize: number;
  poolOdd: number;
  poolEven: number;
  /** Numbers per candidate the ratios describe: 8 for all-eight scope, 6 for the played six. */
  candidateSize: number;
  rows: OddEvenRatioReachability[];
  unreachableRatios: string[];
  /** Ratios whose totals do not match candidateSize, so they were not counted. */
  mismatchedRatios: string[];
  /** Distinct candidate sets across every reachable configured ratio. Exact. */
  reachableSets: number;
  /** Upper bound on distinct pool rows. Other active quotas can only lower this. */
  rowCeiling: number;
  requestedPool: number | null;
  /** Requested pool rows beyond the ceiling, so unfillable by arithmetic rather than effort. */
  poolShortfall: number;
}

export { chooseCount } from "./combinatorics";

export interface OddEvenRatioFeasibilityOptions {
  /** Numbers per candidate. Defaults to the total of the first well-formed ratio. */
  candidateSize?: number;
  /** Slots the generator designates as supplementaries inside each candidate. */
  supplementarySlots?: number;
  /** Pool rows the run was asked to build, for the ceiling comparison. */
  requestedPool?: number | null;
  /** Slots allocated per ratio, keyed by ratio, as buildOddEvenRatioQuotas returns them. */
  allocation?: Readonly<Record<string, number>> | null;
}

export function buildOddEvenRatioFeasibility(
  pool: readonly number[] | null | undefined,
  ratios: readonly string[] | null | undefined,
  options: OddEvenRatioFeasibilityOptions = {},
): OddEvenRatioFeasibility {
  const unique = [...new Set((pool ?? []).filter(value => Number.isInteger(value)))];
  const poolOdd = unique.filter(value => Math.abs(value % 2) === 1).length;
  const poolEven = unique.length - poolOdd;

  const parsed = (ratios ?? [])
    .map(ratio => ({ ratio, parts: parseOddEvenRatio(ratio) }))
    .filter((entry): entry is { ratio: string; parts: { odd: number; even: number; total: number } } =>
      entry.parts !== null);

  const candidateSize = Number.isInteger(options.candidateSize)
    ? (options.candidateSize as number)
    : parsed.length ? parsed[0].parts.total : 0;

  const mismatchedRatios = parsed.filter(e => e.parts.total !== candidateSize).map(e => e.ratio);
  const counted = parsed.filter(e => e.parts.total === candidateSize);

  const rows: OddEvenRatioReachability[] = counted.map(({ ratio, parts }) => {
    const sets = chooseCount(poolOdd, parts.odd) * chooseCount(poolEven, parts.even);
    const reachable = parts.odd <= poolOdd && parts.even <= poolEven;
    const allocated = options.allocation && Number.isFinite(options.allocation[ratio])
      ? Math.max(0, Math.floor(options.allocation[ratio]))
      : null;
    const perSet = chooseCount(candidateSize, Math.max(0, options.supplementarySlots ?? 0));
    return {
      ratio,
      odd: parts.odd,
      even: parts.even,
      sets,
      rows: sets * perSet,
      reachable,
      needs: reachable ? null : {
        odd: Math.max(0, parts.odd - poolOdd),
        even: Math.max(0, parts.even - poolEven),
      },
      allocated,
      unfillable: allocated === null ? null : Math.max(0, allocated - sets * perSet),
    };
  });

  const reachableSets = rows.reduce((sum, row) => sum + row.sets, 0);
  const rowCeiling = reachableSets * chooseCount(candidateSize, Math.max(0, options.supplementarySlots ?? 0));
  const requestedPool = Number.isFinite(options.requestedPool as number)
    ? Math.max(0, Math.floor(options.requestedPool as number))
    : null;

  return {
    poolSize: unique.length,
    poolOdd,
    poolEven,
    candidateSize,
    rows,
    unreachableRatios: rows.filter(row => !row.reachable).map(row => row.ratio),
    mismatchedRatios,
    reachableSets,
    rowCeiling,
    requestedPool,
    poolShortfall: requestedPool === null ? 0 : Math.max(0, requestedPool - rowCeiling),
  };
}

/** One trace line. Reports the arithmetic, and never implies the ceiling is achievable. */
export function describeOddEvenRatioFeasibility(
  feasibility: OddEvenRatioFeasibility | null | undefined,
): string {
  if (!feasibility || !feasibility.rows.length) return "";
  const { poolSize, poolOdd, poolEven, candidateSize, rows, rowCeiling, requestedPool } = feasibility;
  const parts = [
    `pool ${poolSize} (${poolOdd} odd / ${poolEven} even)`,
    `${candidateSize} per candidate`,
  ];
  const blocked = rows.filter(row => !row.reachable);
  if (blocked.length) {
    parts.push(`unreachable ${blocked.map(row =>
      `${row.ratio} (needs ${row.needs?.odd ? `${row.needs.odd} more odd` : ""}${
        row.needs?.odd && row.needs?.even ? " and " : ""}${
        row.needs?.even ? `${row.needs.even} more even` : ""})`).join(", ")}`);
  } else {
    parts.push("every configured ratio reachable");
  }
  const thin = rows.filter(row => row.reachable).sort((a, b) => a.sets - b.sets).slice(0, 3);
  if (thin.length) parts.push(`thinnest ${thin.map(row => `${row.ratio}:${row.sets}`).join(", ")}`);
  parts.push(`at most ${rowCeiling} distinct rows from the odd/even quotas alone`);
  if (requestedPool !== null) {
    parts.push(feasibility.poolShortfall > 0
      ? `pool of ${requestedPool} requested, so ${feasibility.poolShortfall} of it cannot be built`
      : `pool of ${requestedPool} requested, within that ceiling`);
  }
  parts.push("other active quotas can only lower this, never raise it");
  return parts.join(" · ");
}
