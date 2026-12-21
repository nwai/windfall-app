/**
 * Which generated candidate the DGA grid's "Next candidate" button should move to.
 *
 * Stepping must never land on the candidate already loaded, because a Simulate press on the
 * loaded candidate clears the simulation: a Next button that cleared the grid would be a
 * trap. With fewer than two candidates there is nowhere to step, so the button is disabled
 * rather than silently doing nothing surprising.
 */

export interface CandidateStepState {
  readonly candidateCount: number;
  /** Index of the loaded generated candidate, or null when the grid holds something else. */
  readonly loadedIndex: number | null;
}

/** The index to step to, or null when stepping is not possible. */
export const nextCandidateIndex = (state: CandidateStepState): number | null => {
  const { candidateCount, loadedIndex } = state;
  if (!Number.isInteger(candidateCount) || candidateCount < 2) return null;
  const current = Number.isInteger(loadedIndex) && loadedIndex !== null
    && loadedIndex >= 0 && loadedIndex < candidateCount
    ? loadedIndex
    : -1;
  const next = (current + 1) % candidateCount;
  return next === current ? null : next;
};

/**
 * The index to step back to, or null when stepping is not possible. With nothing loaded this
 * reaches the LAST candidate, mirroring the way stepping forward reaches the first.
 */
export const previousCandidateIndex = (state: CandidateStepState): number | null => {
  const { candidateCount, loadedIndex } = state;
  if (!Number.isInteger(candidateCount) || candidateCount < 2) return null;
  const current = Number.isInteger(loadedIndex) && loadedIndex !== null
    && loadedIndex >= 0 && loadedIndex < candidateCount
    ? loadedIndex
    : candidateCount;
  const previous = (current - 1 + candidateCount) % candidateCount;
  return previous === current ? null : previous;
};

export const candidateStepLabel = (state: CandidateStepState): string => {
  const { candidateCount, loadedIndex } = state;
  if (candidateCount === 0) return "no candidates";
  const loaded = loadedIndex !== null && loadedIndex >= 0 && loadedIndex < candidateCount;
  return loaded
    ? `candidate ${loadedIndex + 1} of ${candidateCount}`
    : `candidate 1 of ${candidateCount} next`;
};
