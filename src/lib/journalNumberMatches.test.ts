import { describe, expect, it } from "vitest";
import { bestJournalNumberMatch } from "./journalNumberMatches";
import type { Draw } from "../types";

const target: Draw = { date: "2026-06-26", main: [1, 2, 3, 4, 5, 6], supp: [7, 8] };
const next: Draw = { date: "2026-06-29", main: [9, 10, 11, 12, 13, 14], supp: [15, 16] };

describe("journal target-number matches", () => {
  it("counts unique number overlap across both real draw roles", () => {
    const match = bestJournalNumberMatch([[8, 1, 1, 42]], [target]);
    expect(match?.hits).toEqual([8, 1]);
    expect(match?.draw.date).toBe("2026-06-26");
  });

  it("chooses one game and one target rather than pooling games or draws", () => {
    const match = bestJournalNumberMatch([[1, 2, 9, 10], [3, 4, 5, 20]], [next, target]);
    expect(match).toMatchObject({ lineIndex: 1, hits: [3, 4, 5], draw: { date: target.date } });
  });

  it("breaks overlap ties by saved row order then earliest target date", () => {
    const match = bestJournalNumberMatch([[9, 10, 1, 2], [3, 4]], [next, target]);
    expect(match).toMatchObject({ lineIndex: 0, hits: [1, 2], draw: { date: target.date } });
  });

  it("keeps a real zero match distinct from a pending outcome", () => {
    expect(bestJournalNumberMatch([[30, 31]], [target])?.hits).toEqual([]);
    expect(bestJournalNumberMatch([[30, 31]], [])).toBeUndefined();
    expect(bestJournalNumberMatch([[]], [target])).toBeUndefined();
  });

  it.each([
    { ...target, isSimulated: true },
    { ...target, main: [1, 1, 3, 4, 5, 6] },
    { ...target, supp: [7] },
    { ...target, date: "2026-06-27" },
    { ...target, date: "not a date" },
  ])("does not mark matches from simulated, malformed or off-schedule rows: %j", draw => {
    expect(bestJournalNumberMatch([[1, 7]], [draw])).toBeUndefined();
  });

  it("withholds ambiguous duplicate-date targets and never mutates saved inputs", () => {
    const lines = [[1, 7]];
    const targets = [target, { ...target, main: [9, 10, 11, 12, 13, 14] }];
    const before = JSON.stringify({ lines, targets });
    expect(bestJournalNumberMatch(lines, targets)).toBeUndefined();
    expect(JSON.stringify({ lines, targets })).toBe(before);
  });
});
