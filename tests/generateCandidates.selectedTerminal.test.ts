import { describe, expect, it } from "vitest";
import { generateCandidates } from "../src/generateCandidates";
import { seededRandom } from "../src/lib/settingsTransparency";
import { buildSelectedTerminalRule, matchesSelectedTerminalRule } from "../src/lib/selectedTerminalRule";
import { terminalRunEvidence } from "../src/lib/terminalDigitRuns";
import type { Knobs } from "../src/types";

const knobs: Knobs = { enableSDE1: false, enableHC3: false, enableOGA: false, enableGPWF: false, enableEntropy: false, enableHamming: false, enableJaccard: false,
  F: 0, M: 0, Q: 0, Y: 0, Historical_Weight: 0, gpwf_window_size: 0, gpwf_bias_factor: 0, gpwf_floor: 0, gpwf_scale_multiplier: 0, lambda: 0, octagonal_top: 9, exact_set_override: false, hamming_relax: false, gpwf_targeted_mode: false };
const source = [2, 12, 7, 17, 21, 33, 34, 40];
function input(useShape: boolean, useRuns: boolean): Parameters<typeof generateCandidates> {
  const args: Parameters<typeof generateCandidates> = [4, [], knobs, () => undefined, [], [], false, 0, [], [], [], undefined, 0, 0, 1, 0];
  args[39] = 10000; args[54] = seededRandom(91); args[58] = buildSelectedTerminalRule(source, useShape, useRuns).rule;
  return args;
}
describe("normal generator selected terminal templates", () => {
  it.each([[true, false], [false, true], [true, true]])("honors shape %s and runs %s without forcing source numbers", (shape, runs) => {
    const args = input(shape, runs), trace: string[] = []; args[3] = (line) => trace.push(line);
    const result = generateCandidates(...args);
    expect(result.candidates).toHaveLength(4);
    expect(result.candidates.every((row) => matchesSelectedTerminalRule([...row.main, ...row.supp], args[58]))).toBe(true);
    expect(result.candidates.some((row) => !source.every((n) => [...row.main, ...row.supp].includes(n)))).toBe(true);
    expect(trace.join(" ")).toContain("STC-1");
  });
  it("returns the unchanged seeded result for an empty selection even when toggles were on", () => {
    const a = input(false, false), b = input(false, false);
    b[58] = buildSelectedTerminalRule([], true, true).rule;
    expect(generateCandidates(...a)).toEqual(generateCandidates(...b));
  });
  it("checks template compatibility with independent terminal quotas before sampling", () => {
    const args = input(true, true);
    args[56] = { enabled: true, mode: "requireAll", selectedRuns: ["8-9-0"], runOptions: terminalRunEvidence([]).options };
    const result = generateCandidates(...args);
    expect(result.candidates).toEqual([]); expect(result.rejectionStats.totalAttempts).toBe(0);
    expect(result.quotaWarning).toContain("structurally incompatible");
  });
});
