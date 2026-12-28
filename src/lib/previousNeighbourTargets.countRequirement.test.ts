import { describe, expect, it } from "vitest";
import { buildPreviousNeighbourConstraintRows, countRequirementFromTargets } from "./previousNeighbourTargets";
import type { Draw } from "../types";

const draw: Draw = { date: "12/25/26", main: [10, 20, 30, 40, 5, 15], supp: [25, 35] };
const rows = buildPreviousNeighbourConstraintRows(draw, "mains-plus-supps");

describe("turning ticked targets into a count requirement", () => {
  it("asks for nothing when nothing is ticked", () => {
    expect(countRequirementFromTargets(rows, [])).toEqual({ pm1: 0, pm2: 0 });
  });

  it("counts a ±1 neighbour as ±1", () => {
    // 11 is 10 + 1
    expect(countRequirementFromTargets(rows, [11])).toEqual({ pm1: 1, pm2: 0 });
  });

  it("counts a ±2 neighbour as ±2", () => {
    // 22 is 20 + 2 and is no drawn number's ±1
    expect(countRequirementFromTargets(rows, [22])).toEqual({ pm1: 0, pm2: 1 });
  });

  it("counts a number that is both as ±1, the stronger statement, and never twice", () => {
    // Needs two drawn numbers three apart, so one number sits at +1 of the lower and
    // -2 of the upper. 10 and 13 put 11 in exactly that position.
    const overlapping = buildPreviousNeighbourConstraintRows(
      { date: "12/25/26", main: [10, 13, 20, 30, 40, 5], supp: [25, 35] },
      "mains-plus-supps",
    );
    const isWithinOne = overlapping.some((row) => row.minusOne === 11 || row.plusOne === 11);
    const isWithinTwo = overlapping.some((row) => row.minusTwo === 11 || row.plusTwo === 11);
    expect(isWithinOne && isWithinTwo, "11 should be both a ±1 and a ±2 here").toBe(true);

    const requirement = countRequirementFromTargets(overlapping, [11]);
    expect(requirement).toEqual({ pm1: 1, pm2: 0 });
    expect(requirement.pm1 + requirement.pm2).toBe(1);
  });

  it("totals exactly as many as were ticked, however they are classified", () => {
    const ticked = [11, 22, 9, 19, 41];
    const { pm1, pm2 } = countRequirementFromTargets(rows, ticked);
    expect(pm1 + pm2).toBe(ticked.length);
  });

  it("ignores duplicates and anything outside 1 to 45", () => {
    expect(countRequirementFromTargets(rows, [11, 11, 0, 46, -3])).toEqual({ pm1: 1, pm2: 0 });
  });

  it("can ask for more than the eight a forced list could hold", () => {
    const everyTarget = rows.flatMap((row) => row.targets);
    const { pm1, pm2 } = countRequirementFromTargets(rows, everyTarget);
    expect(pm1 + pm2).toBeGreaterThan(8);
  });
});
