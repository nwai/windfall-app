import { describe, expect, it } from "vitest";
import { generateCandidates } from "../src/generateCandidates";
import { buildMonthlyEntryCapRule, entryMeetsMonthlyCaps } from "../src/lib/monthlyEntryCaps";
import { MONTHLY_BUCKET_KEYS, type MonthlyBucketSets, type MonthlyFrequencyConstraints } from "../src/lib/monthlyDrawSummary";
import { seededRandom } from "../src/lib/settingsTransparency";
import type { Draw, Knobs } from "../src/types";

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

function run(constraints: MonthlyFrequencyConstraints, requested: number, seed: number) {
  const trace: string[] = [];
  const args: Parameters<typeof generateCandidates> = [
    requested, history, knobs, (line) => trace.push(line), [], [], false, 0, [], [], [], undefined,
    0, 0, 1, 0,
  ];
  args[38] = { constraints, buckets: buckets(), allowShortfall: true, boostPenalize: false };
  args[39] = 40;
  args[54] = seededRandom(seed);
  return { result: generateCandidates(...args), trace };
}

const bucketShape = (mains: number[], sets: MonthlyBucketSets) =>
  MONTHLY_BUCKET_KEYS.map((key) => mains.filter((n) => sets[key].has(n)).length).join("/");

describe("Acceptance Needs as caps on the played six", () => {
  // The selection that used to be impossible: eight numbers across three buckets.
  const eight = counts({ undrawn: 5, times1: 2, times2: 1 });

  it("generates candidates from an eight-number selection instead of dead-ending", () => {
    const { result } = run(eight, 12, 101);
    expect(result.candidates.length).toBeGreaterThan(0);
    for (const candidate of result.candidates) {
      expect(candidate.main).toHaveLength(6);
      expect(candidate.supp).toHaveLength(2);
    }
  });

  it("keeps every played six inside the caps", () => {
    const rule = buildMonthlyEntryCapRule(eight);
    const sets = buckets();
    for (const seed of [1, 2, 3, 7, 19]) {
      const { result } = run(eight, 12, seed);
      for (const candidate of result.candidates) {
        expect(entryMeetsMonthlyCaps(candidate.main, sets, rule), `seed ${seed} mains ${candidate.main}`).toBe(true);
      }
    }
  });

  it("never uses the supplementary slots to satisfy the selection", () => {
    // Under the old spill, a 6-undrawn line could be excused by putting the 1x and 2x numbers in
    // the supp slots. The mains alone must now carry the shape.
    const sets = buckets();
    const { result } = run(eight, 12, 55);
    for (const candidate of result.candidates) {
      expect(candidate.main.filter((n) => sets.undrawn.has(n)).length).toBeLessThanOrEqual(5);
      expect(candidate.main.filter((n) => sets.times1.has(n)).length).toBeLessThanOrEqual(2);
      expect(candidate.main.filter((n) => sets.times2.has(n)).length).toBeLessThanOrEqual(1);
    }
  });

  it("varies which buckets lose numbers, rather than always dropping the same ones", () => {
    const sets = buckets();
    const shapes = new Set<string>();
    for (const seed of [3, 11, 23, 41, 67, 89]) {
      const { result } = run(eight, 12, seed);
      result.candidates.forEach((candidate) => shapes.add(bucketShape(candidate.main, sets)));
    }
    // A fixed fill order would always drop from the last buckets and yield one shape.
    expect(shapes.size).toBeGreaterThan(1);
  });

  it("closes unclicked buckets once the selection describes a whole entry", () => {
    const sets = buckets();
    const { result } = run(counts({ undrawn: 6 }), 10, 71);
    expect(result.candidates.length).toBeGreaterThan(0);
    for (const candidate of result.candidates) {
      expect(candidate.main.every((n) => sets.undrawn.has(n)), `mains ${candidate.main}`).toBe(true);
    }
  });

  it("leaves unclicked buckets open below six", () => {
    const sets = buckets();
    const { result } = run(counts({ times2: 1 }), 12, 83);
    expect(result.candidates.length).toBeGreaterThan(0);
    const usedOutside = result.candidates.some((candidate) => candidate.main.some((n) => sets.undrawn.has(n)));
    expect(usedOutside).toBe(true);
    for (const candidate of result.candidates) {
      expect(candidate.main.filter((n) => sets.times2.has(n)).length).toBeLessThanOrEqual(1);
    }
  });

  it("reports cap rejections rather than hiding them", () => {
    const { result } = run(eight, 12, 101);
    expect(result.rejectionStats).toHaveProperty("monthlyCaps");
    expect(typeof result.rejectionStats.monthlyCaps).toBe("number");
  });
});
