import { describe, expect, it } from "vitest";

import { weightedSampleWithoutReplacement } from "./weightedSample";

describe("weightedSampleWithoutReplacement", () => {
  it("selects the larger Efraimidis-Spirakis key so higher weights are favored", () => {
    const picked = weightedSampleWithoutReplacement([1, 2], [100, 1], 1, () => 0.5);

    expect(picked).toEqual([1]);
  });
});

describe("weightedSampleWithoutReplacement robustness", () => {
  it("still ranks tiny weights correctly where u^(1/w) would underflow to 0 for every item", () => {
    const picked = weightedSampleWithoutReplacement([1, 2, 3], [0.001, 0.002, 0.004], 1, () => 0.3);
    expect(picked).toEqual([3]);
  });
  it("never returns a zero-weight item while positive-weight items remain", () => {
    for (let s = 0; s < 50; s++) {
      let x = s + 1;
      const rng = () => ((x = (x * 16807) % 2147483647) / 2147483647);
      const picked = weightedSampleWithoutReplacement([1, 2, 3, 4], [0, 5, 0, 1], 2, rng);
      expect(picked.sort()).toEqual([2, 4]);
    }
  });
});
