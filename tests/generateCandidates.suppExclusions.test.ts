import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { generateCandidates } from "../src/generateCandidates";
import { seededRandom } from "../src/lib/settingsTransparency";
import type { Draw, Knobs } from "../src/types";

const knobs: Knobs = { enableSDE1: false, enableHC3: false, enableOGA: false, enableGPWF: false, enableEntropy: false,
  enableHamming: false, enableJaccard: false, F: 0, M: 0, Q: 0, Y: 0, Historical_Weight: 0,
  gpwf_window_size: 0, gpwf_bias_factor: 0, gpwf_floor: 0, gpwf_scale_multiplier: 0, lambda: 0,
  octagonal_top: 9, exact_set_override: false, hamming_relax: false, gpwf_targeted_mode: false };

const history: Draw[] = [
  { date: "11/02/26", main: [1, 11, 21, 31, 41, 2], supp: [12, 22] },
  { date: "11/04/26", main: [3, 13, 23, 33, 43, 4], supp: [14, 24] },
  { date: "11/06/26", main: [5, 15, 25, 35, 45, 6], supp: [16, 26] },
];

const SUPP_ARG = 60;   // positional slot of suppExcludedNumbers

function run(count: number, barred?: number[], seed = 11, extra?: (args: unknown[]) => void) {
  const trace: string[] = [];
  const args: Parameters<typeof generateCandidates> =
    [count, history, knobs, line => trace.push(line), [], [], false, 0, [], [], [], undefined, 0, 0, 1, 0];
  args[39] = 1;
  args[54] = seededRandom(seed);
  if (barred) args[SUPP_ARG] = barred;
  extra?.(args as unknown[]);
  return { result: generateCandidates(...args), trace: trace.join("\n") };
}

describe("supplementary-only exclusions", () => {
  it("is off unless asked for, and an empty list changes nothing", () => {
    const plain = run(8);
    expect(run(8, []).result).toEqual(plain.result);
    expect(plain.trace).not.toContain("Supp-only exclusions");
  });

  it("keeps a barred number out of the supp slots while leaving it in the played six", () => {
    const barred = [7, 8, 9, 10];
    const { result, trace } = run(40, barred);
    expect(result.candidates.length).toBeGreaterThan(0);
    for (const row of result.candidates) {
      expect(row.supp.some(n => barred.includes(n))).toBe(false);
    }
    // The whole point: barring applies to the slots you do not play, not to the entry.
    const inMains = result.candidates.some(row => row.main.some(n => barred.includes(n)));
    expect(inMains).toBe(true);
    expect(trace).toContain("barred from the two supplementary slots, still available to the played six");
    // There is no longer a separate supplementary pool to report a size for: all eight numbers
    // come from one pool, so the bar is enforced by rejecting a candidate that breaks it.
    expect(trace).toContain("drawn from one pool");
    expect(trace).toContain("enforced by rejecting a candidate");
    expect(trace).not.toContain("numbers remain for supp slots");
    // The trace states the arithmetic rather than implying the bar improves anything.
    expect(trace).toContain("chance 2/45 in every draw regardless of what it did earlier");
  });

  it("still fills both supp slots, and never silently drops to fewer numbers", () => {
    const { result } = run(30, [2, 4, 6, 8, 10, 12, 14, 16, 18, 20]);
    expect(result.candidates.length).toBeGreaterThan(0);
    expect(result.candidates.every(row => (
      row.main.length === 6 && row.supp.length === 2 && new Set([...row.main, ...row.supp]).size === 8
    ))).toBe(true);
  });

  it("catches a barred number in the exact-count mode, which builds all eight at once", () => {
    const barred = [7, 8, 9, 10, 17, 18, 19, 20];
    const { result, trace } = run(6, barred, 23, args => {
      args[48] = { enabled: true, exactCounts: { pm1: 2, pm2: 2 } };
    });
    // That branch splits eight constructed numbers into six and two, so the restricted pool
    // cannot catch it there; the final guard must.
    for (const row of result.candidates) {
      expect(row.supp.some(n => barred.includes(n))).toBe(false);
    }
    // Asserted rather than conditional: with this seed the guard really does fire, so the test
    // cannot pass by the branch never being reached.
    expect(result.rejectionStats.suppExcluded).toBe(2);
    expect(trace).toContain("rejected 2 row(s) that put a barred number in a supp slot");
    // The cost is reported, not hidden: that mode plus barred numbers can return fewer rows.
    expect(result.candidates).toHaveLength(4);
  });

  it("ignores values that are not numbers on the field", () => {
    const clean = run(6, [], 31).result;
    expect(run(6, [0, 46, -3, 99], 31).result).toEqual(clean);
  });

  it("does not bar the number from being forced into the played six", () => {
    const trace: string[] = [];
    const args: Parameters<typeof generateCandidates> =
      [6, history, knobs, line => trace.push(line), [], [], false, 0, [], [7], [], undefined, 0, 0, 1, 0];
    args[39] = 1;
    args[54] = seededRandom(5);
    args[SUPP_ARG] = [7];
    const result = generateCandidates(...args);
    expect(result.candidates.length).toBeGreaterThan(0);
    // Forced into mains and barred from supps are compatible instructions, not a contradiction.
    expect(result.candidates.every(row => row.main.includes(7))).toBe(true);
    expect(result.candidates.every(row => !row.supp.includes(7))).toBe(true);
  });

  it("draws all eight numbers from one pool, with no separate supplementary pool", () => {
    // Kono: "I do want the 2 supps to come from a generated pool of 8. There shouldn't be a
    // separate pool for the supplementary numbers." Every branch of the generator now fills the
    // supp slots from the same pool as the mains; suppDrawPool is gone.
    const src = readFileSync(resolve(process.cwd(), "src/generateCandidates.ts"), "utf8");
    expect(src).not.toContain("suppDrawPool");
    const suppPoolLines = [...src.matchAll(/const suppPool = (\w+)\.filter/g)].map((m) => m[1]);
    expect(suppPoolLines.length).toBeGreaterThanOrEqual(2);
    for (const source of suppPoolLines) expect(source).toBe("suppBasePool");
  });

  it("still bars a number from the supp slots, now by rejection rather than by a pool", () => {
    const barred = [3, 5, 7];
    const { result, trace } = run(40, barred);
    expect(result.candidates.length).toBeGreaterThan(0);
    for (const row of result.candidates) {
      expect(row.supp.some((n) => barred.includes(n))).toBe(false);
      // and the barred numbers are still reachable by the played six
      expect([...row.main, ...row.supp]).toHaveLength(8);
    }
    expect(trace).toContain("barred from the two supplementary slots");
  });
});
