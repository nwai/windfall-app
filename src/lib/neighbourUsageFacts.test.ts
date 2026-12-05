import { describe, expect, it } from "vitest";
import type { Draw } from "../types";
import { buildNeighbourUsageFacts, describeNeighbourUsageFacts } from "./neighbourUsageFacts";

const draw = (main: number[], supp: number[]): Draw => ({ date: "2026-01-01", main, supp } as Draw);

describe("what the ±1/±2 counts actually are", () => {
  it("counts only neighbours of the immediately preceding draw", () => {
    // 10 is a ±1 neighbour of 9 and 11; nothing two draws back may contribute.
    const history = [draw([1, 2, 3, 4, 5, 6], [7, 8]), draw([20, 21, 22, 23, 24, 25], [26, 27]), draw([9, 11, 19, 28, 40, 41], [42, 43])];
    const facts = buildNeighbourUsageFacts(history, "mains")!;

    expect(facts.transitions).toBe(2);
    // Third draw against the second: 19 and 28 are ±1 of 20 and 27; 9 and 11 are not, because
    // they neighbour the first draw, which is no longer the source.
    const last = buildNeighbourUsageFacts(history.slice(1), "mains")!;
    expect(last.transitions).toBe(1);
    expect(last.meanPm1).toBe(2);
  });

  it("never counts a repeat of the previous draw as its own neighbour", () => {
    const history = [draw([5, 10, 15, 20, 25, 30], [35, 40]), draw([5, 10, 15, 20, 25, 30], [35, 40])];
    const facts = buildNeighbourUsageFacts(history, "mains")!;

    expect(facts.meanPm1).toBe(0);
    expect(facts.meanPm2).toBe(0);
    expect(facts.withAtLeastOne).toBe(0);
  });

  it("counts the six played numbers or all eight, as asked", () => {
    const history = [draw([1, 10, 20, 30, 40, 44], [5, 15]), draw([2, 11, 21, 31, 41, 45], [6, 16])];
    const mains = buildNeighbourUsageFacts(history, "mains")!;
    const all8 = buildNeighbourUsageFacts(history, "all8")!;

    expect(mains.slots).toBe(6);
    expect(all8.slots).toBe(8);
    // The two supplementaries are themselves ±1 neighbours, so the wider scope counts more.
    expect(all8.meanPm1).toBeGreaterThan(mains.meanPm1);
  });

  it("reports the chance figure beside the observed one, from the same clouds", () => {
    const history = [draw([1, 10, 20, 30, 40, 44], [5, 15]), draw([2, 11, 21, 31, 41, 45], [6, 16])];
    const facts = buildNeighbourUsageFacts(history, "mains")!;

    // Chance is the cloud's own share of the field across the counted slots: an observed count
    // read without it would look like an affinity the comparison does not support.
    expect(facts.chancePm1).toBeCloseTo(6 * facts.meanCloudPm1 / 45, 6);
    expect(facts.chancePm2).toBeCloseTo(6 * facts.meanCloudPm2 / 45, 6);
    expect(facts.chanceCombined).toBeCloseTo(facts.chancePm1 + facts.chancePm2, 6);
    expect(facts.meanCombined).toBeCloseTo(facts.meanPm1 + facts.meanPm2, 6);
  });

  it("states both halves in one sentence, never the count alone", () => {
    const history = [draw([1, 10, 20, 30, 40, 44], [5, 15]), draw([2, 11, 21, 31, 41, 45], [6, 16])];
    const sentence = describeNeighbourUsageFacts(buildNeighbourUsageFacts(history, "mains"));

    expect(sentence).toContain("Chance alone gives");
    expect(sentence).toContain("shapes composition rather than improving any prize division's odds");
    expect(describeNeighbourUsageFacts(null)).toBe("Not enough history to measure neighbour counts.");
  });

  it("returns nothing rather than a figure it cannot support", () => {
    expect(buildNeighbourUsageFacts([], "mains")).toBeNull();
    expect(buildNeighbourUsageFacts([draw([1, 2, 3, 4, 5, 6], [7, 8])], "mains")).toBeNull();
    expect(buildNeighbourUsageFacts(null, "mains")).toBeNull();
  });
});
