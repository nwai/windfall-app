import { describe, expect, it } from "vitest";
import { generateCandidates } from "../src/generateCandidates";
import {
  buildNeighbourProfileCloud,
  buildNeighbourProfileQuotaPlan,
  neighbourProfileForNumbers,
  neighbourProfileKey,
  type NeighbourProfileCountScope,
} from "../src/lib/latestNeighbourProfileQuotas";
import { seededRandom } from "../src/lib/settingsTransparency";
import type { Draw, Knobs } from "../src/types";

const knobs: Knobs = { enableSDE1: false, enableHC3: false, enableOGA: false, enableGPWF: false, enableEntropy: false,
  enableHamming: false, enableJaccard: false, F: 0, M: 0, Q: 0, Y: 0, Historical_Weight: 0,
  gpwf_window_size: 0, gpwf_bias_factor: 0, gpwf_floor: 0, gpwf_scale_multiplier: 0, lambda: 0,
  octagonal_top: 9, exact_set_override: false, hamming_relax: false, gpwf_targeted_mode: false };

// Enough real-shaped transitions to give the distribution several distinct profiles.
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

function run(count: number, options: Record<string, unknown>, seed = 31) {
  const trace: string[] = [];
  const args: Parameters<typeof generateCandidates> =
    [count, history, knobs, line => trace.push(line), [], [], false, 0, [], [], [], undefined, 0, 0, 1, 0];
  args[39] = 1;
  args[48] = options;
  args[54] = seededRandom(seed);
  return { result: generateCandidates(...args), trace: trace.join("\n") };
}

const planFor = (count: number, scope: NeighbourProfileCountScope) => {
  const latest = history[history.length - 1];
  const cloud = buildNeighbourProfileCloud([...latest.main, ...latest.supp]);
  return {
    cloud,
    plan: buildNeighbourProfileQuotaPlan(count, history, {
      countScope: scope, cloud, availableNumbers: Array.from({ length: 45 }, (_, i) => i + 1),
    }),
  };
};

describe("neighbour profile distribution quotas in the generator", () => {
  it("stays off unless asked for, and changes nothing when the rule itself is disabled", () => {
    const plain = run(6, {});
    const disabled = run(6, { enabled: false, profileQuotas: { enabled: true } });
    expect(disabled.result).toEqual(plain.result);
    expect(plain.trace).not.toContain("profile quotas");
  });

  it("fills every allocated profile exactly, measured on the six numbers an entry plays", () => {
    const requested = 24;
    const { cloud, plan } = planFor(requested, "mains");
    const { result, trace } = run(requested, { enabled: true, mode: "pm1pm2", profileQuotas: { enabled: true } });

    expect(result.candidates).toHaveLength(requested);
    const produced: Record<string, number> = {};
    for (const row of result.candidates) {
      const key = neighbourProfileKey(neighbourProfileForNumbers(row.main, cloud));
      produced[key] = (produced[key] ?? 0) + 1;
    }
    expect(produced).toEqual(plan.quotas);
    expect(Object.values(plan.quotas).reduce((sum, quota) => sum + quota, 0)).toBe(requested);
    expect(trace).toContain("profile quotas over the six played numbers");
    expect(trace).toContain("rejected for a full or unallocated profile 0");
    // Rows must still be well formed: six mains, two supplementaries, eight distinct numbers.
    expect(result.candidates.every(row => (
      row.main.length === 6 && row.supp.length === 2 && new Set([...row.main, ...row.supp]).size === 8
    ))).toBe(true);
  });

  it("counts the whole row instead when the draw-shaped scope is chosen", () => {
    const requested = 24;
    const { cloud, plan } = planFor(requested, "all8");
    const { result, trace } = run(requested, {
      enabled: true, mode: "pm1pm2", countScope: "all8", profileQuotas: { enabled: true },
    });

    expect(result.candidates).toHaveLength(requested);
    const produced: Record<string, number> = {};
    for (const row of result.candidates) {
      const key = neighbourProfileKey(neighbourProfileForNumbers([...row.main, ...row.supp], cloud));
      produced[key] = (produced[key] ?? 0) + 1;
    }
    expect(produced).toEqual(plan.quotas);
    expect(trace).toContain("profile quotas over all eight numbers");
  });

  it("produces a different allocation at each scope, so the choice is not cosmetic", () => {
    const mains = planFor(24, "mains").plan;
    const all8 = planFor(24, "all8").plan;
    expect(mains.quotas).not.toEqual(all8.quotas);
  });

  it("honours exclusions and forced inclusions while matching the profiles", () => {
    const requested = 12;
    const trace: string[] = [];
    const args: Parameters<typeof generateCandidates> =
      [requested, history, knobs, line => trace.push(line), [17], [], false, 0, [], [23], [], undefined, 0, 0, 1, 0];
    args[39] = 1;
    args[48] = { enabled: true, mode: "pm1pm2", profileQuotas: { enabled: true } };
    args[54] = seededRandom(5);
    const result = generateCandidates(...args);

    expect(result.candidates.length).toBeGreaterThan(0);
    expect(result.candidates.every(row => row.main.includes(23))).toBe(true);
    expect(result.candidates.every(row => ![...row.main, ...row.supp].includes(17))).toBe(true);
  });

  it("gives exact counts precedence over the distribution, and says so, instead of letting the two fight", () => {
    const requested = 4;
    const both = run(requested, {
      enabled: true, exactCounts: { pm1: 2, pm2: 2 }, profileQuotas: { enabled: true },
    });
    const exactOnly = run(requested, { enabled: true, exactCounts: { pm1: 2, pm2: 2 } });

    // Asking for both must not quietly cost candidates.
    expect(both.result.candidates).toHaveLength(exactOnly.result.candidates.length);
    expect(both.result.candidates).toEqual(exactOnly.result.candidates);
    expect(both.trace).toContain("exact ±1 2 / ±2 2");
    expect(both.trace).toContain("profile distribution skipped: separate exact counts are set");
    expect(both.trace).not.toContain("profile allocation");
  });
});
