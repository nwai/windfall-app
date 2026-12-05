import { describe, expect, it } from "vitest";
import {
  attributePredictionNumbers, describePredictionNumberSources, normalizePredictionNumberSourceRecord,
} from "./predictionNumberSources";

const sources = [
  { label: "Number Trends", numbers: [7, 19] },
  { label: "Latest draw ±1/±2 builder", numbers: [19, 23] },
  { label: "Drought-break shortlist", numbers: [41] },
];

describe("which panel held each number of a saved line", () => {
  it("records every source that held a number, not a single winner", () => {
    const record = attributePredictionNumbers([7, 19, 23, 31, 41, 44], sources);

    // 19 sat in two panels. There is no way to know which prompted the pick, so both are kept
    // and neither is preferred.
    expect(record.numbers.find((entry) => entry.number === 19)?.labels)
      .toEqual(["Number Trends", "Latest draw ±1/±2 builder"]);
    expect(record.numbers.find((entry) => entry.number === 7)?.labels).toEqual(["Number Trends"]);
    expect(record.labelCounts).toEqual({
      "Number Trends": 2, "Latest draw ±1/±2 builder": 2, "Drought-break shortlist": 1,
    });
  });

  it("names the numbers no panel held rather than guessing a source for them", () => {
    const record = attributePredictionNumbers([7, 19, 23, 31, 41, 44], sources);

    // 31 and 44 were picked on the strip, or their panel was cleared before saving. Either way
    // the record cannot tell, so it claims nothing.
    expect(record.unattributedNumbers).toEqual([31, 44]);
    expect(record.numbers.find((entry) => entry.number === 31)?.labels).toEqual([]);
    expect(describePredictionNumberSources(record))
      .toBe("Held at save time by Latest draw ±1/±2 builder 2, Number Trends 2, Drought-break shortlist 1 · 31, 44 held by no panel. Where a number was picked, not why.");
  });

  it("says plainly when no panel held anything, instead of an empty record", () => {
    const record = attributePredictionNumbers([3, 8, 15, 22, 30, 44], []);

    expect(record.labelCounts).toEqual({});
    expect(record.unattributedNumbers).toEqual([3, 8, 15, 22, 30, 44]);
    expect(describePredictionNumberSources(record))
      .toBe("No panel held any of these 6 numbers when the line was saved.");
  });

  it("counts a line's own numbers only, so picks that did not make the six are left out", () => {
    // Eight picked, six played: 23 and 41 were the two left over and are not part of the line.
    const record = attributePredictionNumbers([7, 19, 31, 33, 38, 44], sources);

    expect(record.numbers.map((entry) => entry.number)).toEqual([7, 19, 31, 33, 38, 44]);
    expect(record.labelCounts["Drought-break shortlist"]).toBeUndefined();
    expect(record.labelCounts["Number Trends"]).toBe(2);
  });

  it("ignores values off the field, duplicates and nameless sources", () => {
    const record = attributePredictionNumbers([7, 7, 0, 46, Number.NaN, "19" as unknown, 19], [
      { label: "Number Trends", numbers: [7, 0, 99] },
      { label: "", numbers: [19] },
      { label: "Hot vs Cold", numbers: [19, 19] },
    ]);

    expect(record.numbers.map((entry) => entry.number)).toEqual([7, 19]);
    expect(record.labelCounts).toEqual({ "Number Trends": 1, "Hot vs Cold": 1 });
  });

  it("reads a stored record back and rebuilds its counts from the numbers, not a stored total", () => {
    const stored = {
      version: 1,
      numbers: [
        { number: 19, labels: ["Number Trends", "Number Trends"] },
        { number: 7, labels: ["Number Trends"] },
        { number: 31, labels: [] },
        { number: 99, labels: ["Nonsense"] },
        { number: 23, labels: [null, "Hot vs Cold", 5] },
      ],
      unattributedNumbers: [1, 2, 3],
      labelCounts: { "Number Trends": 50 },
    };
    const record = normalizePredictionNumberSourceRecord(stored)!;

    expect(record.numbers.map((entry) => entry.number)).toEqual([7, 19, 23, 31]);
    expect(record.numbers.find((entry) => entry.number === 19)?.labels).toEqual(["Number Trends"]);
    expect(record.numbers.find((entry) => entry.number === 23)?.labels).toEqual(["Hot vs Cold"]);
    // The stored counts and unattributed list are recomputed, so a tampered file cannot
    // overstate how much a source held.
    expect(record.labelCounts).toEqual({ "Number Trends": 2, "Hot vs Cold": 1 });
    expect(record.unattributedNumbers).toEqual([31]);
  });

  it("returns nothing for input that is not a record at all", () => {
    for (const input of [null, undefined, 5, "x", {}, { numbers: "no" }, { numbers: [] }, { numbers: [{ number: 99 }] }]) {
      expect(normalizePredictionNumberSourceRecord(input)).toBeUndefined();
    }
  });
});
