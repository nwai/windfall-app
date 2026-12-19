/**
 * Whether pressing a Simulate button repeats the simulation already loaded in DGA.
 *
 * A Simulate button shows itself as pressed, and a second press clears the DGA
 * simulation. Those two must agree: the button has to clear exactly when it looks
 * pressed, or it tells the user something untrue about what is loaded. So the
 * decision below is keyed on the very same values each panel colours its button
 * with, and nothing else:
 *
 *   - the generated-candidate rows colour on simSource === "candidate" and the
 *     active candidate index
 *   - the paste-weighted and portfolio rows colour on the sorted main key, qualified by
 *     the panel that loaded it, so exactly one button is ever pressed: the one pressed
 *   - the Evidence Portfolio rows colour on the simulation key carried by the
 *     simulated draw
 *
 * If a panel ever changes what it colours on, this must change with it.
 */

/**
 * Which panel's button loaded the simulation. Two panels can hold the same six numbers,
 * so the numbers alone cannot say which button to press-in; this says.
 * Absent means no button owns what is loaded: a DGA strip, the user's own selection, or
 * one of the one-off Simulate actions that are deliberately not per-row toggles.
 */
export type DgaSimulationOrigin =
  | "generated-candidate"
  | "paste-weighted"
  | "portfolio-core"
  | "portfolio-concentration"
  | "portfolio-source-row"
  | "evidence-portfolio";

export type DgaSimulationPress =
  | { readonly kind: "generated-candidate"; readonly index: number }
  | { readonly kind: "main-key"; readonly origin: DgaSimulationOrigin; readonly main: readonly number[] }
  | { readonly kind: "evidence-portfolio"; readonly simulationKey: string };

export interface LoadedDgaSimulation {
  readonly source: "none" | "user" | "candidate" | "dga-strip";
  readonly candidateIndex: number | null;
  readonly mainKey: string | null;
  readonly origin?: DgaSimulationOrigin | null;
  readonly evidencePortfolioKey?: string | null;
}

/** The sorted-mains key App uses to mark which set is loaded. Null when unusable. */
export const simulationMainKey = (numbers: readonly number[]): string | null => {
  const mains = numbers.filter((value) => Number.isFinite(value));
  if (mains.length === 0) return null;
  return [...mains].sort((left, right) => left - right).join(",");
};

export const pressRepeatsLoadedSimulation = (
  press: DgaSimulationPress,
  loaded: LoadedDgaSimulation,
): boolean => {
  switch (press.kind) {
    case "generated-candidate":
      return loaded.source === "candidate" && loaded.candidateIndex === press.index;
    case "main-key": {
      const key = simulationMainKey(press.main);
      // The numbers must match AND the simulation must have come from this panel.
      return key !== null && loaded.origin === press.origin && loaded.mainKey === key;
    }
    case "evidence-portfolio":
      // An absent key must never match an absent loaded key, or every row would read as pressed.
      return Boolean(press.simulationKey) && loaded.evidencePortfolioKey === press.simulationKey;
  }
};

/**
 * What the shared User Selected numbers should be once a simulation is cleared.
 *
 * Pressing Simulate overwrites the shared selection with the simulated numbers, so
 * clearing restores what was there before — but only while the selection still holds
 * exactly what the simulation put there. Once the user has edited it themselves, their
 * edit is the newer intent and is left alone.
 */
export const selectionAfterClearingSimulation = (input: {
  readonly current: readonly number[];
  readonly appliedBySimulation: readonly number[] | null;
  readonly previous: readonly number[] | null;
}): number[] => {
  const { current, appliedBySimulation, previous } = input;
  if (appliedBySimulation === null || previous === null) return [...current];
  if (simulationMainKey(current) !== simulationMainKey(appliedBySimulation)) return [...current];
  return [...previous];
};
