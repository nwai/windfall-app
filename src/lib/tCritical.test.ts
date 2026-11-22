import { describe, expect, it } from "vitest";
import { tCritical99 } from "./tCritical";

describe("tCritical99", () => {
  it("matches published two-sided 99% t values and tends to the normal value", () => {
    expect(tCritical99(5)).toBeCloseTo(4.032, 3);
    expect(tCritical99(10)).toBeCloseTo(3.169, 3);
    expect(tCritical99(45)).toBeGreaterThan(2.66);
    expect(tCritical99(45)).toBeLessThan(2.704);
    expect(tCritical99(100000)).toBeCloseTo(2.576, 2);
    expect(tCritical99(0)).toBe(Infinity);
  });
});
