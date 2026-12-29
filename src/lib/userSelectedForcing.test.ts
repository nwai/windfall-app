import { describe, expect, it } from "vitest";
import {
  FORCED_INCLUSION_CAPACITY,
  describeUserSelectedForcing,
} from "./userSelectedNumbers";

const call = (over: Partial<Parameters<typeof describeUserSelectedForcing>[0]> = {}) =>
  describeUserSelectedForcing({
    selectedNumbers: [], pooledForcedNumbers: [], enabled: true, ...over,
  });

describe("the forced-inclusion capacity", () => {
  it("is what a candidate holds, taken from the draw rule", () => {
    expect(FORCED_INCLUSION_CAPACITY).toBe(8);
  });
});

describe("describeUserSelectedForcing", () => {
  it("forces nothing while the switch is off", () => {
    const state = call({ selectedNumbers: [3, 9, 20], enabled: false });
    expect(state.forcedFromSelection).toEqual([]);
  });

  it("reports what ticking would add, while the switch is off", () => {
    // The readout needs this to offer the figure before the user commits to it.
    const state = call({ selectedNumbers: [3, 9, 20], excludedNumbers: [9], enabled: false });
    expect(state.eligibleCount).toBe(2);
    expect(state.forcedFromSelection).toEqual([]);
    expect(state.blockedByExclusion).toBe(1);
  });

  it("forces the selection while the switch is on", () => {
    expect(call({ selectedNumbers: [20, 3, 9] }).forcedFromSelection).toEqual([3, 9, 20]);
  });

  it("leaves out a selected number an exclusion is keeping out, and counts it", () => {
    const state = call({ selectedNumbers: [3, 9, 20], excludedNumbers: [9] });
    expect(state.forcedFromSelection).toEqual([3, 20]);
    expect(state.blockedByExclusion).toBe(1);
    expect(state.eligibleCount).toBe(2);
  });

  it("reports the slots left from the pooled total, not from this panel alone", () => {
    // Three held elsewhere plus this panel's two: five of eight used, three left.
    const state = call({ selectedNumbers: [1, 2], pooledForcedNumbers: [1, 2, 30, 31, 32] });
    expect(state.pooledForcedCount).toBe(5);
    expect(state.remainingCapacity).toBe(3);
    expect(state.atCapacity).toBe(false);
    expect(state.overCapacity).toBe(false);
  });

  it("knows when the slots are exactly full", () => {
    const state = call({ pooledForcedNumbers: [1, 2, 3, 4, 5, 6, 7, 8] });
    expect(state.atCapacity).toBe(true);
    expect(state.overCapacity).toBe(false);
    expect(state.remainingCapacity).toBe(0);
  });

  it("knows when generation will refuse, which is one past full", () => {
    // Nine forced cannot fit in an eight-number candidate; the preflight says so, and
    // this must agree with it rather than quietly reporting zero slots left.
    const state = call({ pooledForcedNumbers: [1, 2, 3, 4, 5, 6, 7, 8, 9] });
    expect(state.overCapacity).toBe(true);
    expect(state.atCapacity).toBe(true);
    expect(state.remainingCapacity).toBe(0);
  });

  it("never reports negative capacity", () => {
    expect(call({ pooledForcedNumbers: Array.from({ length: 20 }, (_u, i) => i + 1) }).remainingCapacity).toBe(0);
  });

  it("ignores rubbish in either list rather than counting it", () => {
    const state = call({
      selectedNumbers: [3, 3, 0, 46, 9.5, 20] as number[],
      pooledForcedNumbers: [3, 20, 999] as number[],
    });
    expect(state.forcedFromSelection).toEqual([3, 20]);
    expect(state.pooledForcedCount).toBe(2);
  });

  it("honours a capacity given to it, for a caller that holds fewer", () => {
    const state = call({ pooledForcedNumbers: [1, 2, 3, 4, 5, 6], capacity: 6 });
    expect(state.atCapacity).toBe(true);
    expect(state.remainingCapacity).toBe(0);
  });
});
