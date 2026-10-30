import { describe, expect, it } from "vitest";
import { generateCandidates } from "../src/generateCandidates";
import { buildTerminalShapeOptions, resolveTerminalShapeSelection, terminalRepetitionShape } from "../src/lib/terminalShapeQuotas";
import { seededRandom } from "../src/lib/settingsTransparency";
import type { Knobs } from "../src/types";

describe("unseen terminal shapes in the main engine", () => {
  it("constructs 3+3+1+1 under a custom manual plan without fabricating source observations", () => {
    const shapeOptions = buildTerminalShapeOptions([{date:"2026-10-05",main:[2,12,7,17,21,33],supp:[34,40]}]);
    const selection = resolveTerminalShapeSelection("custom", ["3+3+1+1"], shapeOptions);
    const knobs: Knobs = { enableSDE1: false, enableHC3: false, enableOGA: false, enableGPWF: false, enableEntropy: false, enableHamming: false, enableJaccard: false,
      F: 0, M: 0, Q: 0, Y: 0, Historical_Weight: 0, gpwf_window_size: 0, gpwf_bias_factor: 0, gpwf_floor: 0, gpwf_scale_multiplier: 0, lambda: 0, octagonal_top: 9, exact_set_override: false, hamming_relax: false, gpwf_targeted_mode: false };
    const args: Parameters<typeof generateCandidates> = [4, [], knobs, () => undefined, [], [], false, 0, [], [], [], undefined, 0, 0, 1, 0];
    args[39] = 10000; args[54] = seededRandom(226);
    args[55] = { enabled: true, ...selection, shapeOptions, selectionMode: "custom" };
    const generated = generateCandidates(...args);
    expect(generated.candidates).toHaveLength(4);
    expect(generated.candidates.every(row => terminalRepetitionShape([...row.main, ...row.supp]) === "3+3+1+1")).toBe(true);
    expect(shapeOptions.find(row => row.shape === "3+3+1+1")).toMatchObject({ count: 0, percent: 0 });
  });
});
