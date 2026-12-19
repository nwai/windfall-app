import { describe, expect, it } from "vitest";
import {
  pressRepeatsLoadedSimulation,
  selectionAfterClearingSimulation,
  simulationMainKey,
  type LoadedDgaSimulation,
} from "./dgaSimulationToggle";

const nothingLoaded: LoadedDgaSimulation = {
  source: "none", candidateIndex: null, mainKey: null, evidencePortfolioKey: null,
};

describe("simulationMainKey", () => {
  it("does not depend on the order the numbers arrive in", () => {
    expect(simulationMainKey([30, 6, 21, 17, 20, 31])).toBe(simulationMainKey([6, 17, 20, 21, 30, 31]));
  });

  it("has no key for an empty or unusable set", () => {
    expect(simulationMainKey([])).toBeNull();
    expect(simulationMainKey([Number.NaN, Number.POSITIVE_INFINITY])).toBeNull();
  });
});

describe("pressRepeatsLoadedSimulation", () => {
  it("is false for every kind of press when nothing is loaded", () => {
    expect(pressRepeatsLoadedSimulation({ kind: "generated-candidate", index: 0 }, nothingLoaded)).toBe(false);
    expect(pressRepeatsLoadedSimulation({ kind: "main-key", origin: "paste-weighted", main: [1, 2, 3, 4, 5, 6] }, nothingLoaded)).toBe(false);
    expect(pressRepeatsLoadedSimulation({ kind: "evidence-portfolio", simulationKey: "k" }, nothingLoaded)).toBe(false);
  });

  it("matches a generated candidate only on its own index and its own source", () => {
    const loaded: LoadedDgaSimulation = { ...nothingLoaded, source: "candidate", candidateIndex: 2 };
    expect(pressRepeatsLoadedSimulation({ kind: "generated-candidate", index: 2 }, loaded)).toBe(true);
    expect(pressRepeatsLoadedSimulation({ kind: "generated-candidate", index: 3 }, loaded)).toBe(false);
    // a DGA strip holding the same index is not this candidate
    expect(pressRepeatsLoadedSimulation(
      { kind: "generated-candidate", index: 2 }, { ...loaded, source: "dga-strip" },
    )).toBe(false);
  });

  it("matches a pasted or portfolio row on its sorted numbers, whatever order they came in", () => {
    const loaded: LoadedDgaSimulation = {
      ...nothingLoaded, source: "candidate", origin: "paste-weighted", mainKey: "6,17,20,21,30,31",
    };
    expect(pressRepeatsLoadedSimulation({ kind: "main-key", origin: "paste-weighted", main: [31, 30, 21, 20, 17, 6] }, loaded)).toBe(true);
    expect(pressRepeatsLoadedSimulation({ kind: "main-key", origin: "paste-weighted", main: [1, 2, 3, 4, 5, 6] }, loaded)).toBe(false);
  });

  it("never treats an unusable set as a match, even against an absent key", () => {
    expect(pressRepeatsLoadedSimulation({ kind: "main-key", origin: "paste-weighted", main: [] }, nothingLoaded)).toBe(false);
  });

  it("matches an Evidence Portfolio row on its simulation key", () => {
    const loaded: LoadedDgaSimulation = { ...nothingLoaded, source: "candidate", evidencePortfolioKey: "snap:portfolio:0" };
    expect(pressRepeatsLoadedSimulation({ kind: "evidence-portfolio", simulationKey: "snap:portfolio:0" }, loaded)).toBe(true);
    expect(pressRepeatsLoadedSimulation({ kind: "evidence-portfolio", simulationKey: "snap:portfolio:1" }, loaded)).toBe(false);
  });

  it("does not let an empty key match an absent one, which would read every row as pressed", () => {
    expect(pressRepeatsLoadedSimulation(
      { kind: "evidence-portfolio", simulationKey: "" }, { ...nothingLoaded, evidencePortfolioKey: null },
    )).toBe(false);
    expect(pressRepeatsLoadedSimulation(
      { kind: "evidence-portfolio", simulationKey: "" }, { ...nothingLoaded, evidencePortfolioKey: undefined },
    )).toBe(false);
  });
});

describe("selectionAfterClearingSimulation", () => {
  it("puts back what was selected before the simulation overwrote it", () => {
    expect(selectionAfterClearingSimulation({
      current: [1, 2, 3, 4, 5, 6], appliedBySimulation: [1, 2, 3, 4, 5, 6], previous: [7, 8, 9],
    })).toEqual([7, 8, 9]);
  });

  it("leaves a selection the user has since edited alone", () => {
    // Their later edit is the newer intent; restoring would throw it away.
    expect(selectionAfterClearingSimulation({
      current: [1, 2, 3, 4, 5, 44], appliedBySimulation: [1, 2, 3, 4, 5, 6], previous: [7, 8, 9],
    })).toEqual([1, 2, 3, 4, 5, 44]);
  });

  it("recognises the simulated set whatever order it is held in", () => {
    expect(selectionAfterClearingSimulation({
      current: [6, 5, 4, 3, 2, 1], appliedBySimulation: [1, 2, 3, 4, 5, 6], previous: [7, 8, 9],
    })).toEqual([7, 8, 9]);
  });

  it("changes nothing when there is no remembered selection", () => {
    expect(selectionAfterClearingSimulation({
      current: [1, 2, 3], appliedBySimulation: null, previous: [7, 8, 9],
    })).toEqual([1, 2, 3]);
    expect(selectionAfterClearingSimulation({
      current: [1, 2, 3], appliedBySimulation: [1, 2, 3], previous: null,
    })).toEqual([1, 2, 3]);
  });

  it("returns a copy, not the caller's array", () => {
    const previous = [7, 8, 9];
    const result = selectionAfterClearingSimulation({
      current: [1, 2, 3], appliedBySimulation: [1, 2, 3], previous,
    });
    result.push(10);
    expect(previous).toEqual([7, 8, 9]);
  });
});

describe("exactly one Simulate button is ever pressed", () => {
  const sixMains = [6, 17, 20, 21, 30, 31];
  const key = simulationMainKey(sixMains);

  it("does not press a paste-weighted row when a generated candidate holding the same six is loaded", () => {
    // The case that prompted this: pressing a generated candidate used to light up a
    // paste-weighted row with identical mains, leaving two buttons pressed at once.
    const loaded: LoadedDgaSimulation = {
      source: "candidate", candidateIndex: 2, mainKey: key,
      origin: "generated-candidate", evidencePortfolioKey: null,
    };
    expect(pressRepeatsLoadedSimulation({ kind: "generated-candidate", index: 2 }, loaded)).toBe(true);
    expect(pressRepeatsLoadedSimulation({ kind: "main-key", origin: "paste-weighted", main: sixMains }, loaded)).toBe(false);
    expect(pressRepeatsLoadedSimulation({ kind: "main-key", origin: "portfolio-core", main: sixMains }, loaded)).toBe(false);
  });

  it("keeps the compression core and a concentrated row apart even with identical numbers", () => {
    // Both reach DGA through one handler, so only the origin can tell them apart.
    const loaded: LoadedDgaSimulation = {
      source: "candidate", candidateIndex: null, mainKey: key,
      origin: "portfolio-core", evidencePortfolioKey: null,
    };
    expect(pressRepeatsLoadedSimulation({ kind: "main-key", origin: "portfolio-core", main: sixMains }, loaded)).toBe(true);
    expect(pressRepeatsLoadedSimulation({ kind: "main-key", origin: "portfolio-concentration", main: sixMains }, loaded)).toBe(false);
  });

  it("presses nothing when the numbers came from somewhere no button owns", () => {
    // A DGA strip, the user's own selection, or one of the one-off Simulate actions.
    const loaded: LoadedDgaSimulation = {
      source: "dga-strip", candidateIndex: null, mainKey: key, origin: null, evidencePortfolioKey: null,
    };
    for (const origin of [
      "paste-weighted", "portfolio-core", "portfolio-concentration", "portfolio-source-row",
    ] as const) {
      expect(pressRepeatsLoadedSimulation({ kind: "main-key", origin, main: sixMains }, loaded)).toBe(false);
    }
    expect(pressRepeatsLoadedSimulation({ kind: "generated-candidate", index: 0 }, loaded)).toBe(false);
  });

  it("presses at most one row across every panel, for any single loaded simulation", () => {
    const origins = [
      "paste-weighted", "portfolio-core", "portfolio-concentration", "portfolio-source-row",
    ] as const;
    for (const loadedOrigin of origins) {
      const loaded: LoadedDgaSimulation = {
        source: "candidate", candidateIndex: null, mainKey: key,
        origin: loadedOrigin, evidencePortfolioKey: null,
      };
      const pressedCount = origins
        .filter((origin) => pressRepeatsLoadedSimulation({ kind: "main-key", origin, main: sixMains }, loaded))
        .length;
      expect(pressedCount).toBe(1);
    }
  });
});
