import { describe, expect, it } from "vitest";
import { generateCandidates } from "../src/generateCandidates";
import { seededRandom } from "../src/lib/settingsTransparency";
import type { Draw, Knobs } from "../src/types";

const knobs: Knobs = { enableSDE1: false, enableHC3: false, enableOGA: false, enableGPWF: false, enableEntropy: false,
  enableHamming: false, enableJaccard: false, F: 0, M: 0, Q: 0, Y: 0, Historical_Weight: 0,
  gpwf_window_size: 0, gpwf_bias_factor: 0, gpwf_floor: 0, gpwf_scale_multiplier: 0, lambda: 0,
  octagonal_top: 9, exact_set_override: false, hamming_relax: false, gpwf_targeted_mode: false };

const history: Draw[] = [{ date: "11/27/26", main: [8, 11, 19, 29, 31, 35], supp: [23, 26] }];

// The configuration Apply Simple Setup leaves behind: run allocation on an equal basis with
// several selected runs, every odd/even ratio selected, shape quotas off.
const RUNS = ["4-5-6", "0-1-2", "1-2-3", "5-6-7", "9-0-1", "2-3-4"];
const RATIOS = ["4:4", "3:5", "5:3", "6:2", "2:6", "7:1", "1:7", "8:0"];
const RATIO_OPTIONS = [
  { ratio: "4:4", count: 112 }, { ratio: "3:5", count: 94 }, { ratio: "5:3", count: 85 },
  { ratio: "6:2", count: 46 }, { ratio: "2:6", count: 35 }, { ratio: "7:1", count: 11 },
  { ratio: "1:7", count: 5 }, { ratio: "8:0", count: 2 },
];

function run(pool: number, finalRequested: number, seed = 7) {
  const trace: string[] = [];
  const args: Parameters<typeof generateCandidates> =
    [pool, history, knobs, line => trace.push(line), [], RATIOS, false, 0, [], [], [], undefined, 0, 0, 1, 0];
  args[16] = RATIO_OPTIONS;
  args[39] = 1;
  args[54] = seededRandom(seed);
  args[56] = { enabled: true, mode: "allocation", allocationBasis: "equal",
    selectedRuns: RUNS, runOptions: [], finalRequested };
  return { result: generateCandidates(...args), trace: trace.join("\n") };
}

describe("over-generation pool versus the count actually requested", () => {
  it("still produces candidates when the pool exceeds the joint composition space", () => {
    // A request of four with a 2000x over-generation factor asks the generator for a pool of
    // 8000. The joint odd/even and run composition space holds 7959 slots, which used to abort
    // the whole run even though four candidates were comfortably available.
    const { result, trace } = run(8000, 4);
    expect(result.candidates.length).toBeGreaterThanOrEqual(4);
    expect(trace).toContain("Over-generation pool capped by the composition space");
    expect(trace).toContain("7959/8000 feasible");
    expect(trace).toContain("The requested 4 candidates are unaffected");
  });

  it("scales the same way at every pool size, not only the small ones", () => {
    for (const pool of [4, 40, 400, 4000, 8000]) {
      const { result } = run(pool, 4);
      expect(result.candidates.length, `pool ${pool}`).toBeGreaterThan(0);
    }
  });

  it("still refuses a request that is genuinely infeasible at the requested size", () => {
    // The guard must keep working where it matters: here the user really is asking for 8000.
    const { result } = run(8000, 8000);
    expect(result.candidates).toEqual([]);
    expect(result.quotaWarning).toContain("structurally incompatible for 8000 candidates");
    expect(result.rejectionStats.totalAttempts).toBe(0);
  });

  it("reports the cap as a pool note rather than as a blocking conflict", () => {
    const { result, trace } = run(8000, 4);
    const capLine = trace.split("\n").find(line => line.includes("Over-generation pool capped"))!;
    // The wording must separate the internal pool from the user's request, so the note cannot be
    // read as "your settings conflict".
    expect(capLine).toContain("only the internal pool is smaller");
    expect(capLine).toContain("over-generation factor");
    expect(result.candidates.length).toBeGreaterThan(0);
  });
});
