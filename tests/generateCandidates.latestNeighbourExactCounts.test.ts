import { describe, expect, it } from "vitest";
import { generateCandidates } from "../src/generateCandidates";
import { buildLatestNeighbourExactCountPlan, normalizeLatestNeighbourCountSettings, type LatestNeighbourExactCounts } from "../src/lib/latestNeighbourExactCounts";
import { analyzeLatestNeighbourSupport } from "../src/lib/latestNeighbourSupport";
import { seededRandom } from "../src/lib/settingsTransparency";
import type { Draw, Knobs } from "../src/types";

const history: Draw[] = [{ date: "11/9/26", main: [43, 23, 39, 5, 33, 36], supp: [15, 29] }];
const knobs: Knobs = { enableSDE1: false, enableHC3: false, enableOGA: false, enableGPWF: false, enableEntropy: false,
  enableHamming: false, enableJaccard: false, F: 0, M: 0, Q: 0, Y: 0, Historical_Weight: 0,
  gpwf_window_size: 0, gpwf_bias_factor: 0, gpwf_floor: 0, gpwf_scale_multiplier: 0, lambda: 0,
  octagonal_top: 9, exact_set_override: false, hamming_relax: false, gpwf_targeted_mode: false };

function input(exactCounts: LatestNeighbourExactCounts, forced: number[] = [], excluded: number[] = []) {
  const trace: string[] = [];
  const args: Parameters<typeof generateCandidates> = [4, history, knobs, line => trace.push(line), excluded, [], false, 0, [], forced, [], undefined, 0, 0, 1, 0];
  args[39] = 1;
  args[48] = { enabled: true, exactCounts };
  args[54] = seededRandom(13);
  return { args, trace };
}

describe("separate latest-draw neighbour counts", () => {
  it("combines a soft selected-ending boost with exact neighbour counts and exclusions", () => {
    const { args, trace } = input({ pm1: 6, pm2: 6 }, [37], [32]);
    args[59] = { enabled: true, digits: [2] };
    const result = generateCandidates(...args);
    expect(result.candidates).toHaveLength(4);
    expect(result.candidates.every(row => row.main.includes(37) && ![...row.main, ...row.supp].includes(32))).toBe(true);
    expect(trace.join("\n")).toContain("selected endings [2]");
    expect(trace.join("\n")).toMatch(/Sampling weight 12: .*selectedEnding=1.50000x/);
    expect(trace.join("\n")).toContain("4 accepted with exact ±1 6 / ±2 6");
  });

  it("preserves legacy mode by default and normalizes stored count controls", () => {
    expect(normalizeLatestNeighbourCountSettings()).toEqual({ enabled: false, pm1: 1, pm2: 1 });
    expect(normalizeLatestNeighbourCountSettings({ enabled: true, pm1: 0, pm2: 12 })).toEqual({ enabled: true, pm1: 0, pm2: 8 });
    const a = input({ pm1: 6, pm2: 6 }).args, b = input({ pm1: 6, pm2: 6 }).args;
    a[48] = { enabled: false, exactCounts: { pm1: 6, pm2: 6 } };
    b[48] = { enabled: false };
    expect(generateCandidates(...a)).toEqual(generateCandidates(...b));
  });

  it("constructs exact counts across eight numbers, allowing a shared target to fill both counts", () => {
    const exactCounts = { pm1: 6, pm2: 6 };
    const { args, trace } = input(exactCounts, [37], [32]);
    const result = generateCandidates(...args);
    const pools = analyzeLatestNeighbourSupport(history, null, { enabled: true, exactCounts, excludedNumbers: [32] });
    const one = new Set(pools.targets.filter(t => t.offsets.some(o => Math.abs(o) === 1)).map(t => t.number));
    const two = new Set(pools.targets.filter(t => t.offsets.some(o => Math.abs(o) === 2)).map(t => t.number));
    expect(result.candidates).toHaveLength(4);
    expect(result.rejectionStats.totalAttempts).toBe(4);
    for (const row of result.candidates) {
      const all = [...row.main, ...row.supp];
      expect(row.main).toHaveLength(6);
      expect(row.supp).toHaveLength(2);
      expect(new Set(all).size).toBe(8);
      expect(all).toContain(37);
      expect(all).not.toContain(32);
      expect(all.filter(n => one.has(n))).toHaveLength(6);
      expect(all.filter(n => two.has(n))).toHaveLength(6);
      expect(all.filter(n => one.has(n) && two.has(n))).toHaveLength(4);
    }
    expect(trace.join("\n")).toContain("4 accepted with exact ±1 6 / ±2 6");
  });

  it("rejects an impossible pair or a forced number above the exact count without sampling", () => {
    const impossible = generateCandidates(...input({ pm1: 8, pm2: 8 }).args);
    expect(impossible.candidates).toEqual([]);
    expect(impossible.rejectionStats.totalAttempts).toBe(0);
    expect(impossible.quotaWarning).toContain("Cannot fit exact ±1 8 / ±2 8");
    const forced = generateCandidates(...input({ pm1: 0, pm2: 1 }, [37]).args);
    expect(forced.rejectionStats.totalAttempts).toBe(0);
    expect(forced.quotaWarning).toContain("Forced numbers already supply ±1 1 / ±2 1");
  });

  it("treats zero as an exact count even when one or both target pools are empty", () => {
    const request = { pm1: 0, pm2: 0 };
    const plan = buildLatestNeighbourExactCountPlan({ latestDrawDate: "11/9/26", targets: [] }, request, [1, 2, 3, 4, 5, 6, 7, 8]);
    expect(plan.errorFor([])).toBeNull();
    expect(plan.allocationsFor([]).allocations).toEqual([{ counts: [8, 0, 0, 0], combinations: 1 }]);
    expect(generateCandidates(...input(request).args).candidates).toHaveLength(4);
  });
});
