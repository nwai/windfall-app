import { describe, expect, it } from "vitest";
import { generateCandidates } from "../src/generateCandidates";
import { buildMonthlyBucketQuotaRule, drawMeetsMonthlyQuotas } from "../src/lib/monthlyBucketQuotas";
import { MONTHLY_BUCKET_KEYS, type MonthlyBucketSets, type MonthlyFrequencyConstraints } from "../src/lib/monthlyDrawSummary";
import { seededRandom } from "../src/lib/settingsTransparency";
import type { Draw, Knobs } from "../src/types";

/**
 * Acceptance Needs as MINIMUMS over the eight numbers a draw supplies.
 *
 * This file replaces generateCandidates.monthlyEntryCaps.test.ts, which locked the caps reading
 * decided on 2026-11-27 and included a case named "never uses the supplementary slots to satisfy
 * the selection". That reading existed because eight minimums cannot fit six played numbers.
 * Candidates are now built as eight numbers with the supplementaries taken from them, so the
 * minimum reading is satisfiable and the caps workaround is gone. The supplementary slots are now
 * used on purpose, which is the direct reversal of that old case.
 */

const history: Draw[] = [{ date: "11/9/26", main: [43, 23, 39, 5, 33, 36], supp: [15, 29] }];
const knobs: Knobs = {
  enableSDE1: false, enableHC3: false, enableOGA: false, enableGPWF: false, enableEntropy: false,
  enableHamming: false, enableJaccard: false, F: 0, M: 0, Q: 0, Y: 0, Historical_Weight: 0,
  gpwf_window_size: 0, gpwf_bias_factor: 0, gpwf_floor: 0, gpwf_scale_multiplier: 0, lambda: 0,
  octagonal_top: 9, exact_set_override: false, hamming_relax: false, gpwf_targeted_mode: false,
};

// A realistic mid-month state: 31 numbers undrawn, 12 drawn once, 2 drawn twice.
const buckets = (): MonthlyBucketSets => {
  const sets = {} as MonthlyBucketSets;
  for (const key of MONTHLY_BUCKET_KEYS) sets[key] = new Set<number>();
  for (let n = 1; n <= 31; n++) sets.undrawn.add(n);
  for (let n = 32; n <= 43; n++) sets.times1.add(n);
  sets.times2.add(44); sets.times2.add(45);
  return sets;
};
const counts = (entries: Partial<MonthlyFrequencyConstraints>): MonthlyFrequencyConstraints => ({
  undrawn: 0, times1: 0, times2: 0, times3: 0, times4: 0, times5: 0, times6: 0, times7: 0, times8: 0, ...entries,
});

function run(constraints: MonthlyFrequencyConstraints, requested: number, seed: number, allowShortfall = false) {
  const trace: string[] = [];
  const args: Parameters<typeof generateCandidates> = [
    requested, history, knobs, (line) => trace.push(line), [], [], false, 0, [], [], [], undefined,
    0, 0, 1, 0,
  ];
  args[38] = { constraints, buckets: buckets(), allowShortfall, boostPenalize: false };
  args[39] = 40;
  args[54] = seededRandom(seed);
  return { result: generateCandidates(...args), trace };
}

const drawShape = (numbers: number[], sets: MonthlyBucketSets) =>
  MONTHLY_BUCKET_KEYS.map((key) => numbers.filter((n) => sets[key].has(n)).length).join("/");

describe("Acceptance Needs as minimums over the drawn eight", () => {
  // The selection Kono reported: 3 undrawn and 5 once-drawn, totalling a whole draw.
  const wholeDraw = counts({ undrawn: 3, times1: 5 });

  it("meets a selection that fills a whole draw, which six slots could not", () => {
    const sets = buckets();
    const { result } = run(wholeDraw, 12, 77);
    expect(result.candidates.length).toBeGreaterThan(0);
    for (const candidate of result.candidates) {
      const all8 = [...candidate.main, ...candidate.supp];
      expect(all8).toHaveLength(8);
      expect(all8.filter((n) => sets.undrawn.has(n)).length).toBeGreaterThanOrEqual(3);
      expect(all8.filter((n) => sets.times1.has(n)).length).toBeGreaterThanOrEqual(5);
    }
  });

  it("uses the supplementary slots to carry the shape, reversing the old rule", () => {
    // Under the caps reading the mains alone had to carry it, which made 3+5 unreachable.
    const sets = buckets();
    const { result } = run(wholeDraw, 12, 91);
    const anyInSupps = result.candidates.some((candidate) => (
      candidate.supp.some((n) => sets.undrawn.has(n) || sets.times1.has(n))
    ));
    expect(anyInSupps).toBe(true);
  });

  it("rejects a candidate short of a minimum rather than keeping it quietly", () => {
    const sets = buckets();
    const rule = buildMonthlyBucketQuotaRule(wholeDraw);
    const { result } = run(wholeDraw, 12, 31);
    for (const candidate of result.candidates) {
      expect(drawMeetsMonthlyQuotas([...candidate.main, ...candidate.supp], sets, rule)).toBe(true);
    }
  });

  it("says in the trace what it required and whether anything fell short", () => {
    const { trace } = run(wholeDraw, 12, 44);
    const line = trace.find((t) => t.includes("Acceptance Needs minimums over the drawn eight"));
    expect(line).toBeTruthy();
    expect(line).toContain("undrawn>=3");
    expect(line).toContain("times1>=5");
    expect(line).toContain("clicked total 8 of 8");
    expect(line).toContain("every number must come from a clicked bucket");
    expect(line).toContain("shortfall rejected");
    expect(line).toContain("never the chance of any number being drawn");
  });

  it("keeps and counts a shortfall when that is asked for, instead of hiding it", () => {
    // allowShortfall is the parameter that used to be declared and never read
    const impossible = counts({ times2: 3 });   // only 44 and 45 are twice-drawn
    const { trace } = run(impossible, 6, 12, true);
    const line = trace.find((t) => t.includes("Acceptance Needs minimums over the drawn eight"));
    expect(line).toContain("shortfall allowed");
    expect(line).toMatch(/kept short/);
    expect(line).toMatch(/rejected or kept short by bucket: times2:\d+/);
  });

  it("leaves unclicked buckets open below a whole draw", () => {
    const sets = buckets();
    const small = counts({ undrawn: 2 });
    const { result } = run(small, 12, 55);
    expect(result.candidates.length).toBeGreaterThan(0);
    const usesOthers = result.candidates.some((candidate) => (
      [...candidate.main, ...candidate.supp].some((n) => sets.times1.has(n) || sets.times2.has(n))
    ));
    expect(usesOthers).toBe(true);
  });

  it("closes unclicked buckets once the selection describes a whole draw", () => {
    const sets = buckets();
    const { result } = run(wholeDraw, 12, 66);
    for (const candidate of result.candidates) {
      const all8 = [...candidate.main, ...candidate.supp];
      expect(all8.filter((n) => sets.times2.has(n))).toHaveLength(0);
    }
  });

  it("varies which numbers are chosen rather than returning the same shape every time", () => {
    const sets = buckets();
    const { result } = run(wholeDraw, 12, 23);
    const rows = new Set(result.candidates.map((c) => [...c.main, ...c.supp].sort((a, b) => a - b).join(",")));
    expect(rows.size).toBe(result.candidates.length);
    // every row meets the same shape, so the shape must not be the only thing that varies
    const shapes = new Set(result.candidates.map((c) => drawShape([...c.main, ...c.supp], sets)));
    expect(shapes.size).toBeGreaterThanOrEqual(1);
  });
});
