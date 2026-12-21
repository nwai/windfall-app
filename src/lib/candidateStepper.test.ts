import { describe, expect, it } from "vitest";
import { candidateStepLabel, nextCandidateIndex, previousCandidateIndex } from "./candidateStepper";

describe("nextCandidateIndex", () => {
  it("starts at the first candidate when the grid holds something else", () => {
    expect(nextCandidateIndex({ candidateCount: 4, loadedIndex: null })).toBe(0);
  });

  it("advances one at a time", () => {
    expect(nextCandidateIndex({ candidateCount: 4, loadedIndex: 0 })).toBe(1);
    expect(nextCandidateIndex({ candidateCount: 4, loadedIndex: 2 })).toBe(3);
  });

  it("wraps from the last candidate back to the first", () => {
    expect(nextCandidateIndex({ candidateCount: 4, loadedIndex: 3 })).toBe(0);
  });

  it("refuses to step when there is only one candidate", () => {
    // Stepping onto the loaded candidate would clear the simulation instead of showing it.
    expect(nextCandidateIndex({ candidateCount: 1, loadedIndex: 0 })).toBeNull();
    expect(nextCandidateIndex({ candidateCount: 1, loadedIndex: null })).toBeNull();
  });

  it("refuses to step with no candidates at all", () => {
    expect(nextCandidateIndex({ candidateCount: 0, loadedIndex: null })).toBeNull();
  });

  it("never returns the index already loaded, for any count", () => {
    for (let count = 2; count <= 12; count += 1) {
      for (let loaded = 0; loaded < count; loaded += 1) {
        const next = nextCandidateIndex({ candidateCount: count, loadedIndex: loaded });
        expect(next).not.toBe(loaded);
        expect(next).toBeGreaterThanOrEqual(0);
        expect(next).toBeLessThan(count);
      }
    }
  });

  it("visits every candidate exactly once before repeating", () => {
    const seen: number[] = [];
    let loaded: number | null = null;
    for (let step = 0; step < 4; step += 1) {
      loaded = nextCandidateIndex({ candidateCount: 4, loadedIndex: loaded });
      seen.push(loaded!);
    }
    expect(seen).toEqual([0, 1, 2, 3]);
    expect(nextCandidateIndex({ candidateCount: 4, loadedIndex: loaded })).toBe(0);
  });

  it("treats an out-of-range loaded index as nothing loaded", () => {
    // A stale index from a previous, larger batch must not step past the end.
    expect(nextCandidateIndex({ candidateCount: 3, loadedIndex: 9 })).toBe(0);
    expect(nextCandidateIndex({ candidateCount: 3, loadedIndex: -2 })).toBe(0);
  });
});

describe("candidateStepLabel", () => {
  it("names the position when a candidate is loaded", () => {
    expect(candidateStepLabel({ candidateCount: 4, loadedIndex: 2 })).toBe("candidate 3 of 4");
  });

  it("says what pressing next will reach when nothing is loaded", () => {
    expect(candidateStepLabel({ candidateCount: 4, loadedIndex: null })).toBe("candidate 1 of 4 next");
  });

  it("says plainly when there is nothing to step through", () => {
    expect(candidateStepLabel({ candidateCount: 0, loadedIndex: null })).toBe("no candidates");
  });

  it("does not claim a position from a stale out-of-range index", () => {
    expect(candidateStepLabel({ candidateCount: 3, loadedIndex: 7 })).toBe("candidate 1 of 3 next");
  });
});

describe("previousCandidateIndex", () => {
  it("reaches the last candidate when the grid holds something else", () => {
    // The mirror of stepping forward, which reaches the first.
    expect(previousCandidateIndex({ candidateCount: 4, loadedIndex: null })).toBe(3);
  });

  it("steps back one at a time", () => {
    expect(previousCandidateIndex({ candidateCount: 4, loadedIndex: 3 })).toBe(2);
    expect(previousCandidateIndex({ candidateCount: 4, loadedIndex: 1 })).toBe(0);
  });

  it("wraps from the first candidate round to the last", () => {
    expect(previousCandidateIndex({ candidateCount: 4, loadedIndex: 0 })).toBe(3);
  });

  it("refuses to step with fewer than two candidates", () => {
    expect(previousCandidateIndex({ candidateCount: 1, loadedIndex: 0 })).toBeNull();
    expect(previousCandidateIndex({ candidateCount: 0, loadedIndex: null })).toBeNull();
  });

  it("never returns the index already loaded, for any count", () => {
    for (let count = 2; count <= 12; count += 1) {
      for (let loaded = 0; loaded < count; loaded += 1) {
        const previous = previousCandidateIndex({ candidateCount: count, loadedIndex: loaded });
        expect(previous).not.toBe(loaded);
        expect(previous).toBeGreaterThanOrEqual(0);
        expect(previous).toBeLessThan(count);
      }
    }
  });

  it("undoes a forward step exactly, which is the whole point of having it", () => {
    for (let count = 2; count <= 9; count += 1) {
      for (let loaded = 0; loaded < count; loaded += 1) {
        const forward = nextCandidateIndex({ candidateCount: count, loadedIndex: loaded })!;
        expect(previousCandidateIndex({ candidateCount: count, loadedIndex: forward })).toBe(loaded);
      }
    }
  });

  it("treats a stale out-of-range index as nothing loaded", () => {
    expect(previousCandidateIndex({ candidateCount: 3, loadedIndex: 9 })).toBe(2);
    expect(previousCandidateIndex({ candidateCount: 3, loadedIndex: -2 })).toBe(2);
  });
});
