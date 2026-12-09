/**
 * Exact combination counting, shared by the feasibility checks.
 *
 * Multiplying then dividing at each step keeps every intermediate an exact integer for the
 * sizes this app deals in (at most 45 choose k, so well inside a double's exact range), and
 * the rounding guards against drift rather than hiding it.
 */
export const chooseCount = (n: number, k: number): number => {
  if (!Number.isInteger(n) || !Number.isInteger(k)) return 0;
  if (k < 0 || n < 0 || k > n) return 0;
  const span = Math.min(k, n - k);
  let total = 1;
  for (let step = 0; step < span; step++) total = (total * (n - step)) / (step + 1);
  return Math.round(total);
};
