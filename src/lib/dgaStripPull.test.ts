import { describe, expect, it } from "vitest";
import { DGA_STRIP_SIMULATION_LIMIT, describeDgaStripPull, planDgaStripPull } from "./dgaStripPull";

describe("pulling panel picks onto the DGA simulate strip", () => {
  it("adds only the forced picks the strip does not already hold", () => {
    const plan = planDgaStripPull({ selectedNumbers: [7, 19], forcedNumbers: [19, 23, 41] });

    expect(plan.pullableNumbers).toEqual([23, 41]);
    expect(plan.nextSelection).toEqual([7, 19, 23, 41]);
    expect(plan.simulatedNumbers).toEqual([7, 19, 23, 41]);
    expect(plan.overflowNumbers).toEqual([]);
    expect(plan.blockedByExclusion).toEqual([]);
    expect(describeDgaStripPull(plan)).toBe("Add 23, 41 to the strip selection, making 4 of 8.");
  });

  it("says so rather than offering a button that would do nothing", () => {
    const already = planDgaStripPull({ selectedNumbers: [7, 19, 23], forcedNumbers: [19, 23] });
    expect(already.pullableNumbers).toEqual([]);
    expect(already.nextSelection).toEqual([7, 19, 23]);
    expect(describeDgaStripPull(already)).toBe("Every forced pick is already selected on the strip.");

    const nothingForced = planDgaStripPull({ selectedNumbers: [7], forcedNumbers: [] });
    expect(nothingForced.pullableNumbers).toEqual([]);
  });

  it("holds numbers past the eight the grid simulates, and names them instead of trimming", () => {
    // The grid simulates six mains and two supps. A pull that overshoots must not silently
    // drop picks, because the dropped ones would be invisible on both sides.
    const plan = planDgaStripPull({
      selectedNumbers: [1, 2, 3, 4, 5, 6],
      forcedNumbers: [7, 8, 9, 10],
    });

    expect(plan.pullableNumbers).toEqual([7, 8, 9, 10]);
    expect(plan.nextSelection).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(plan.simulatedNumbers).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(plan.overflowNumbers).toEqual([9, 10]);
    // Nothing is lost: everything pulled is still held somewhere.
    expect([...plan.simulatedNumbers, ...plan.overflowNumbers]).toEqual(plan.nextSelection);
    expect(describeDgaStripPull(plan)).toContain("9, 10 would be held but not simulated");
  });

  it("refuses to pull a pick the strip's own exclusions keep out, and names it", () => {
    // The strip's exclusion list is the wider one, so a number can survive into the forced
    // list and still be unselectable here. Pulling it would be a selection the strip then
    // strips straight back out, which would look like the button had failed.
    const plan = planDgaStripPull({
      selectedNumbers: [7],
      forcedNumbers: [23, 31],
      excludedNumbers: [31],
    });

    expect(plan.pullableNumbers).toEqual([23]);
    expect(plan.blockedByExclusion).toEqual([31]);
    expect(plan.nextSelection).toEqual([7, 23]);
    expect(describeDgaStripPull(plan)).toContain("31 cannot be added while excluded");

    const allBlocked = planDgaStripPull({ selectedNumbers: [7], forcedNumbers: [31], excludedNumbers: [31] });
    expect(describeDgaStripPull(allBlocked)).toBe("Nothing to add: 31 is excluded, so the strip cannot hold it.");
  });

  it("drops an excluded number already sitting in the selection rather than counting it", () => {
    const plan = planDgaStripPull({ selectedNumbers: [7, 19], forcedNumbers: [23], excludedNumbers: [19] });

    expect(plan.nextSelection).toEqual([7, 23]);
    expect(plan.nextSelection).not.toContain(19);
  });

  it("ignores values that are not numbers on the field, and never duplicates", () => {
    const plan = planDgaStripPull({
      selectedNumbers: [7, 7, 0, 46, Number.NaN, 19],
      forcedNumbers: [19, 19, -3, 45],
    });

    expect(plan.nextSelection).toEqual([7, 19, 45]);
    expect(plan.pullableNumbers).toEqual([45]);
  });

  it("uses the eight the grid simulates unless a caller states another limit", () => {
    expect(DGA_STRIP_SIMULATION_LIMIT).toBe(8);
    const six = planDgaStripPull({ selectedNumbers: [1, 2, 3], forcedNumbers: [4, 5, 6, 7], limit: 6 });
    expect(six.simulatedNumbers).toEqual([1, 2, 3, 4, 5, 6]);
    expect(six.overflowNumbers).toEqual([7]);
    // A nonsense limit falls back to the real one rather than simulating nothing.
    const bad = planDgaStripPull({ selectedNumbers: [1], forcedNumbers: [2], limit: 0 });
    expect(bad.simulatedNumbers).toEqual([1, 2]);
  });
});
