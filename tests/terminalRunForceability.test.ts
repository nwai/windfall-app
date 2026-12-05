import { describe, expect, it } from "vitest";
import {
  terminalRunAvailabilityError,
  terminalRunForceability,
  terminalRunForceabilityPlan,
  terminalRunSelectionError,
} from "../src/lib/terminalDigitRuns";

const field = Array.from({ length: 45 }, (_, index) => index + 1);
const opts = (selectedRuns: string[]) => ({
  enabled: true, mode: "allocation" as const, allocationBasis: "equal" as const, selectedRuns, runOptions: [],
});

describe("which numbers survive a terminal run selection", () => {
  it("closes the ending either side of each selected run, wrapping at 9 and 0", () => {
    // 4-5-6 closes 3 (just before) and 7 (just after).
    const one = terminalRunForceability(opts(["4-5-6"]), field);
    expect(one.blockedEndings).toEqual([3, 7]);
    expect(one.forceableEndings).toEqual([0, 1, 2, 4, 5, 6, 8, 9]);
    // 0-1-2 wraps: the ending before 0 is 9.
    expect(terminalRunForceability(opts(["0-1-2"]), field).blockedEndings).toEqual([3, 9]);
    // 9-0-1 wraps the other way: the ending after 1 is 2, the one before 9 is 8.
    expect(terminalRunForceability(opts(["9-0-1"]), field).blockedEndings).toEqual([2, 8]);
  });

  it("agrees with the engine's own availability check on every number", () => {
    // The notice must never disagree with the rule that actually blocks generation.
    for (const runs of [["4-5-6"], ["4-5-6", "0-1-2"], ["4-5-6", "0-1-2", "1-2-3", "5-6-7", "9-0-1", "2-3-4"]]) {
      const forceability = terminalRunForceability(opts(runs), field);
      const allowed = new Set(forceability.forceableNumbers);
      for (const n of field) {
        const engineBlocks = !!terminalRunAvailabilityError(opts(runs) as never, field, [n]);
        expect(allowed.has(n), `runs ${runs.join("|")} number ${n}`).toBe(!engineBlocks);
      }
    }
  });

  it("shows the cost of each extra run, which is what caught the user out", () => {
    const runs = ["4-5-6", "0-1-2", "1-2-3", "5-6-7", "9-0-1", "2-3-4"];
    const counts = runs.map((_, index) =>
      terminalRunForceability(opts(runs.slice(0, index + 1)), field).forceableNumbers.length);
    expect(counts).toEqual([36, 32, 23, 19, 14, 4]);
    // All six together leave only the ending-6 numbers.
    expect(terminalRunForceability(opts(runs), field).forceableNumbers).toEqual([6, 16, 26, 36]);
  });

  it("names which run each blocked ending would extend", () => {
    const { blockedBy } = terminalRunForceability(opts(["4-5-6", "2-3-4"]), field);
    expect(blockedBy[3]).toEqual(["4-5-6"]);     // 3 sits before 4-5-6
    expect(blockedBy[7]).toEqual(["4-5-6"]);
    expect(blockedBy[1]).toEqual(["2-3-4"]);
    expect(blockedBy[5]).toEqual(["2-3-4"]);
  });

  it("reports nothing closed when the rule is off, and respects the eligible pool", () => {
    expect(terminalRunForceability({ enabled: false, selectedRuns: ["4-5-6"] }, field).blockedEndings).toEqual([]);
    expect(terminalRunForceability({ enabled: false, selectedRuns: ["4-5-6"] }, field).forceableNumbers).toHaveLength(45);
    // Exclusions shrink the pool the notice counts against.
    const narrowed = terminalRunForceability(opts(["4-5-6"]), [6, 16, 26, 36, 7, 17]);
    expect(narrowed.forceableNumbers).toEqual([6, 16, 26, 36]);
  });
});

describe("the terminal run forceability plan", () => {
  const plan = (selectedRuns: string[], available: number[] = field, mode: "allocation" | "requireAll" = "allocation") =>
    terminalRunForceabilityPlan({ ...opts(selectedRuns), mode }, available);

  it("reports the current selection as the best entry when nothing is given up", () => {
    const result = plan(["4-5-6"]);

    expect(result.current?.keptRuns).toEqual(["4-5-6"]);
    expect(result.current?.blockedEndings).toEqual([3, 7]);
    // 3 holds 3, 13, 23, 33, 43 and 7 holds 7, 17, 27, 37: nine numbers closed out of 45.
    expect(result.current?.forceableNumbers).toHaveLength(36);
    expect(result.frontier[0]).toEqual(result.current);
    expect(result.unsatisfiableRuns).toEqual([]);
  });

  it("only offers to give up a run when doing so actually buys back an ending", () => {
    // 1-2-3 closes 0 and 4; 5-6-7 closes 4 and 8. They share the closure of 4, so dropping
    // either one buys back only its own other ending, not both.
    const shared = plan(["1-2-3", "5-6-7"]);
    expect(shared.current?.blockedEndings).toEqual([0, 4, 8]);

    const dropOne = shared.frontier[1];
    expect(dropOne?.keptRuns).toHaveLength(1);
    expect(dropOne?.blockedEndings).toHaveLength(2);
    expect(dropOne!.forceableNumbers.length).toBeGreaterThan(shared.current!.forceableNumbers.length);

    // Every step down the list gives up runs and gains numbers; neither direction ever stalls,
    // so the list never asks for a run in exchange for nothing.
    for (let index = 1; index < shared.frontier.length; index += 1) {
      expect(shared.frontier[index].keptRuns.length).toBeLessThan(shared.frontier[index - 1].keptRuns.length);
      expect(shared.frontier[index].forceableNumbers.length)
        .toBeGreaterThan(shared.frontier[index - 1].forceableNumbers.length);
    }
  });

  it("finds the most runs any subset can keep for its forceable count, checked against every subset", () => {
    // Six runs closing nine of the ten endings between them: the case that leaves almost
    // nothing forceable, so the subset that keeps the most runs is not an obvious one.
    const selected = ["1-2", "3-4", "5-6", "7-8", "9-0", "2-3"];
    const result = plan(selected);

    const brute = new Map<number, number>();
    for (let mask = 1; mask < 1 << selected.length; mask += 1) {
      const kept = selected.filter((_, index) => (mask & (1 << index)) !== 0);
      if (terminalRunSelectionError({ ...opts(kept), mode: "allocation" })) continue;
      const forceable = terminalRunForceability(opts(kept), field).forceableNumbers.length;
      brute.set(forceable, Math.max(brute.get(forceable) ?? 0, kept.length));
    }

    expect(result.frontier.length).toBeGreaterThan(1);
    for (const choice of result.frontier) {
      // Nothing in the list is beaten: no subset keeps more runs for this forceable count.
      expect(choice.keptRuns.length).toBe(brute.get(choice.forceableNumbers.length));
      // And the arithmetic agrees with the single-selection helper the panel already uses.
      expect(terminalRunForceability(opts(choice.keptRuns), field).forceableNumbers)
        .toEqual(choice.forceableNumbers);
    }
    // The best forceable count any non-empty subset can reach is on offer.
    expect(result.frontier[result.frontier.length - 1].forceableNumbers.length)
      .toBe(Math.max(...brute.keys()));
  });

  it("drops a run the eligible pool cannot satisfy and names it, rather than planning around it", () => {
    // Nothing from 1 to 45 ends in 6 once 6, 16, 26 and 36 are excluded, so 5-6-7 is dead.
    const available = field.filter((number) => ![6, 16, 26, 36].includes(number));
    const result = plan(["1-2-3", "5-6-7"], available);

    expect(result.unsatisfiableRuns).toEqual(["5-6-7"]);
    expect(result.current?.keptRuns).toEqual(["1-2-3"]);
    expect(result.current?.droppedRuns).toEqual(["5-6-7"]);
    expect(terminalRunAvailabilityError({ ...opts(result.current!.keptRuns), mode: "allocation" }, available, []))
      .toBeNull();
  });

  it("never proposes a subset that the run rules themselves would reject", () => {
    // In Require all mode, 1-2 and 3-4 merge into 1-2-3-4, so that pair is not a valid selection.
    const result = plan(["1-2", "3-4", "6-7"], field, "requireAll");

    expect(result.current).toBeNull();
    for (const choice of result.frontier) {
      expect(terminalRunSelectionError({ ...opts(choice.keptRuns), mode: "requireAll" })).toBeNull();
    }
    expect(result.frontier.every((choice) => !(choice.keptRuns.includes("1-2") && choice.keptRuns.includes("3-4"))))
      .toBe(true);
  });

  it("leaves every number it offers genuinely forceable, eight at once as well as one at a time", () => {
    // The live case: six consecutive pairs close nine of the ten endings between them and leave
    // 8, 18, 28 and 38 as the only forceable numbers out of 45.
    const selected = ["0-1", "1-2", "2-3", "3-4", "4-5", "5-6"];
    const result = plan(selected);
    expect(result.current?.forceableNumbers).toEqual([8, 18, 28, 38]);

    for (const choice of result.frontier) {
      const kept = { ...opts(choice.keptRuns), mode: "allocation" as const };
      expect(terminalRunSelectionError(kept)).toBeNull();
      // Claimed and actual agree.
      expect(terminalRunForceability(kept, field).forceableNumbers).toEqual(choice.forceableNumbers);
      // Each one really can be forced on its own.
      for (const number of choice.forceableNumbers) {
        expect(terminalRunAvailabilityError(kept, field, [number])).toBeNull();
      }
      // And a whole eight-number line can be forced at once, which is how the app is used.
      const eight = choice.forceableNumbers.slice(0, 8);
      if (eight.length === 8) expect(terminalRunAvailabilityError(kept, field, eight)).toBeNull();
    }

    // A number the full selection refuses becomes forceable on the row that reopens its ending.
    expect(terminalRunAvailabilityError({ ...opts(selected), mode: "allocation" }, field, [1])).not.toBeNull();
    const opener = result.frontier.find((choice) => choice.forceableNumbers.includes(1));
    expect(opener).toBeDefined();
    expect(terminalRunAvailabilityError({ ...opts(opener!.keptRuns), mode: "allocation" }, field, [1])).toBeNull();
  });

  it("stays silent when the rule is off or nothing is selected", () => {
    expect(terminalRunForceabilityPlan({ ...opts(["4-5-6"]), enabled: false }, field).frontier).toEqual([]);
    expect(plan([]).frontier).toEqual([]);
    expect(plan([]).current).toBeNull();
  });
});
