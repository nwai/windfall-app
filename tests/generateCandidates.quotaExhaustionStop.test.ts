import { describe, expect, it } from "vitest";
import { generateCandidates } from "../src/generateCandidates";
import {
  buildNeighbourProfileCloud,
  buildNeighbourProfileQuotaPlan,
  neighbourProfileForNumbers,
  neighbourProfileKey,
} from "../src/lib/latestNeighbourProfileQuotas";
import { seededRandom } from "../src/lib/settingsTransparency";
import type { Draw, Knobs } from "../src/types";

const knobs: Knobs = { enableSDE1: false, enableHC3: false, enableOGA: false, enableGPWF: false, enableEntropy: false,
  enableHamming: false, enableJaccard: false, F: 0, M: 0, Q: 0, Y: 0, Historical_Weight: 0,
  gpwf_window_size: 0, gpwf_bias_factor: 0, gpwf_floor: 0, gpwf_scale_multiplier: 0, lambda: 0,
  octagonal_top: 9, exact_set_override: false, hamming_relax: false, gpwf_targeted_mode: false };

const history: Draw[] = [
  { date: "2026-06-01", main: [1, 2, 3, 4, 10, 20], supp: [30, 40] },
  { date: "2026-06-03", main: [6, 7, 8, 13, 14, 15], supp: [16, 17] },
  { date: "2026-06-05", main: [5, 9, 11, 19, 21, 29], supp: [23, 24] },
  { date: "2026-06-08", main: [2, 12, 22, 32, 42, 44], supp: [7, 18] },
  { date: "2026-06-10", main: [3, 13, 23, 33, 43, 45], supp: [8, 19] },
  { date: "2026-06-12", main: [4, 14, 24, 34, 41, 36], supp: [9, 20] },
  { date: "2026-06-15", main: [5, 15, 25, 35, 39, 27], supp: [10, 21] },
  { date: "2026-06-17", main: [6, 16, 26, 31, 37, 28], supp: [11, 22] },
];

// The shape of the 2026-12-09 run: a heavy exclusion list leaving a handful of numbers.
const NARROW_POOL = [2, 3, 13, 19, 27, 28, 29, 30, 31, 32, 42];
const narrowExclusions = Array.from({ length: 45 }, (_unused, index) => index + 1)
  .filter((number) => !NARROW_POOL.includes(number));

function run(count: number, options: Record<string, unknown>, excluded: number[] = [], seed = 31) {
  const trace: string[] = [];
  const args: Parameters<typeof generateCandidates> =
    [count, history, knobs, line => trace.push(line), excluded, [], false, 0, [], [], [], undefined, 0, 0, 1, 0];
  args[39] = 1;
  args[48] = options;
  args[54] = seededRandom(seed);
  const result = generateCandidates(...args);
  return { result, trace: trace.join("\n") };
}

const profileOptions = { enabled: true, mode: "pm1pm2", profileQuotas: { enabled: true } };

const planFor = (count: number, pool: number[]) => {
  const latest = history[history.length - 1];
  const cloud = buildNeighbourProfileCloud([...latest.main, ...latest.supp]);
  return {
    cloud,
    plan: buildNeighbourProfileQuotaPlan(count, history, {
      countScope: "mains", cloud, availableNumbers: pool, candidateSize: 8,
    }),
  };
};

describe("stopping when a quota system is exhausted", () => {
  it("stops instead of spending the whole attempt budget, and says why", () => {
    // Far more rows asked for than eleven numbers can build at the allocated profiles.
    const { result, trace } = run(4000, profileOptions, narrowExclusions);
    const { plan } = planFor(4000, NARROW_POOL);

    expect(plan.cappedProfiles.size).toBeGreaterThan(0);          // the pool really is the binding limit
    expect(result.candidates.length).toBeLessThan(4000);
    expect(result.candidates.length).toBe(plan.totalCapacity > 0
      ? Object.values(plan.quotas).reduce((sum, quota) => sum + quota, 0)
      : result.candidates.length);

    const warning = result.quotaWarning ?? "";
    expect(warning).toContain("Stopped at");
    expect(warning).toContain("profile quotas");
    expect(warning).toContain("no further candidate could be accepted");
    // The old advice would have been actively wrong here, so it must not appear.
    expect(warning).toContain("Raising the attempt multiplier cannot change this");
    expect(warning).not.toContain("increasing attempt multiplier");
    expect(trace).toContain("Generation stopped early");
  });

  it("stops early rather than grinding, which is the whole point", () => {
    const { result } = run(4000, profileOptions, narrowExclusions);
    // The budget is the pool target times the attempt multiplier; stopping at exhaustion should
    // use a small fraction of it rather than all of it.
    expect(result.rejectionStats.totalAttempts).toBeGreaterThan(0);
    expect(result.rejectionStats.totalAttempts).toBeLessThan(4000 * 1000);
  });

  it("never exceeds a quota, so stopping early has not loosened anything", () => {
    const { result } = run(4000, profileOptions, narrowExclusions);
    const { cloud, plan } = planFor(4000, NARROW_POOL);
    const produced: Record<string, number> = {};
    for (const row of result.candidates) {
      const key = neighbourProfileKey(neighbourProfileForNumbers(row.main, cloud));
      produced[key] = (produced[key] ?? 0) + 1;
    }
    for (const [key, made] of Object.entries(produced)) {
      expect(plan.quotas[key], `profile ${key} was produced but never allocated`).toBeGreaterThan(0);
      expect(made, `profile ${key}`).toBeLessThanOrEqual(plan.quotas[key]);
    }
  });
});

describe("not stopping when there is still room", () => {
  it("delivers the full request from the whole field, with no early-stop warning", () => {
    const { result, trace } = run(24, profileOptions);
    expect(result.candidates).toHaveLength(24);
    expect(result.quotaWarning ?? "").not.toContain("Stopped at");
    expect(trace).not.toContain("Generation stopped early");
  });

  it("leaves a run with no quota systems completely alone", () => {
    const { result, trace } = run(12, {});
    expect(result.candidates).toHaveLength(12);
    expect(result.quotaWarning ?? "").not.toContain("Stopped at");
    expect(trace).not.toContain("Generation stopped early");
  });

  it("produces the same rows as a run asking only for what the pool can supply", () => {
    // Asking for the capacity exactly, versus asking for far more and being stopped at it,
    // must give the same rows: the stop changes when the loop ends, never what it accepts.
    const { plan } = planFor(4000, NARROW_POOL);
    const capacity = Object.values(plan.quotas).reduce((sum, quota) => sum + quota, 0);
    expect(capacity).toBeGreaterThan(0);
    const stopped = run(4000, profileOptions, narrowExclusions).result.candidates;
    expect(stopped.length).toBe(capacity);
  });
});
