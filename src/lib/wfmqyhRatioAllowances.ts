import type { Draw } from "../types";
import {
  computeOddEvenRatioOptions,
  parseOddEvenRatio,
  type OddEvenRatioOption,
} from "./oddEvenRatios";
import { buildOddEvenRatioFeasibility } from "./oddEvenRatioFeasibility";

/**
 * How many rows of each odd/even ratio a run may hold, taken from what the WFMQYH window
 * actually drew rather than from a proportion of some chosen total.
 *
 * A ratio's allowance is the count of real draws in the window at that ratio. Seven draws at
 * 3:3 permit seven rows at 3:3, and no more. There is no share arithmetic and no rounding, so
 * the figure on screen is a thing that happened rather than a thing worked out, and a ratio the
 * window never produced has no allowance at all.
 *
 * Two separate limits are reported for every ratio, and they answer different questions:
 *
 *  - `allowance` is the window's own count of draws at that ratio. What the window showed.
 *  - `buildable` is how many distinct rows the available numbers can form at that ratio. What
 *    arithmetic permits.
 *
 * Both are hard, so the usable figure is the lower of the two, and a ratio the window drew but
 * the pool cannot build is reported as such rather than left to come up short during a run with
 * no stated reason.
 */

export interface WfmqyhRatioAllowance {
  ratio: string;
  odd: number;
  even: number;
  /** Real draws in the window at this ratio. */
  observed: number;
  /** This ratio's share of the window, as a percentage. Descriptive, not a next-draw chance. */
  percent: number;
  /** Rows permitted: the window's own count of real draws at this ratio. */
  allowance: number;
  /** Distinct rows the available numbers can form at this ratio. Exact. */
  buildable: number;
  /** The lower of allowance and buildable: what can really be asked for. */
  usable: number;
  /** True when the window permits rows the pool cannot build. */
  limitedByPool: boolean;
}

export interface WfmqyhRatioAllowances {
  /** Numbers per row the ratios describe: six for a played line. */
  rowSize: number;
  windowDraws: number;
  rows: WfmqyhRatioAllowance[];
  /** Rows the window permits that the pasted numbers cannot build. */
  unbuildable: number;
  /** Total rows actually askable across every ratio. */
  usableTotal: number;
}

export function buildWfmqyhRatioAllowances(
  windowHistory: readonly Draw[] | null | undefined,
  availableNumbers: readonly number[] | null | undefined,
  rowSize = 6,
): WfmqyhRatioAllowances {
  const draws = (windowHistory ?? []).filter(
    (draw) => Array.isArray(draw?.main) && draw.main.length === rowSize,
  );
  // Measured on the numbers a line actually plays, which is the basis these ratios use.
  const options: OddEvenRatioOption[] = computeOddEvenRatioOptions(draws, "mains")
    .filter((option) => parseOddEvenRatio(option.ratio)?.total === rowSize);

  const empty: WfmqyhRatioAllowances = {
    rowSize, windowDraws: draws.length, rows: [], unbuildable: 0, usableTotal: 0,
  };
  if (!draws.length || !options.length) return empty;

  const feasibility = buildOddEvenRatioFeasibility(
    availableNumbers ?? [], options.map((option) => option.ratio),
    { candidateSize: rowSize, supplementarySlots: 0 },
  );
  const buildableByRatio = new Map(feasibility.rows.map((row) => [row.ratio, row.rows]));

  const rows: WfmqyhRatioAllowance[] = options.map((option) => {
    const parts = parseOddEvenRatio(option.ratio);
    // The window's own count of draws at this ratio. Nothing derived.
    const allowance = Math.max(0, option.count);
    const buildable = Math.max(0, buildableByRatio.get(option.ratio) ?? 0);
    return {
      ratio: option.ratio,
      odd: parts?.odd ?? 0,
      even: parts?.even ?? 0,
      observed: option.count,
      percent: Number.isFinite(option.percent) ? (option.percent as number) : 0,
      allowance,
      buildable,
      usable: Math.min(allowance, buildable),
      limitedByPool: buildable < allowance,
    };
  });

  const usableTotal = rows.reduce((sum, row) => sum + row.usable, 0);
  const unbuildable = rows.reduce((sum, row) => sum + (row.allowance - row.usable), 0);
  return { rowSize, windowDraws: draws.length, rows, unbuildable, usableTotal };
}

/** One line for the trace or the panel. States both limits, and never implies either is a forecast. */
export function describeWfmqyhRatioAllowances(
  allowances: WfmqyhRatioAllowances | null | undefined,
): string {
  if (!allowances || !allowances.rows.length) return "";
  const { windowDraws, rows, usableTotal, unbuildable } = allowances;
  const blocked = rows.filter((row) => row.limitedByPool);
  const parts = [
    `${windowDraws} real window draw${windowDraws === 1 ? "" : "s"}`,
    rows.map((row) => `${row.ratio} ${row.usable}/${row.allowance}`).join(", "),
  ];
  if (blocked.length) {
    parts.push(`pasted numbers cannot build ${blocked.map((row) =>
      `${row.ratio} beyond ${row.buildable}`).join(", ")}`);
  }
  if (unbuildable > 0) parts.push(`${unbuildable} permitted row${unbuildable === 1 ? "" : "s"} unbuildable`);
  parts.push(`${usableTotal} askable in total`);
  parts.push("allowances are counts of real draws, not next-draw chances");
  return parts.join(" · ");
}
