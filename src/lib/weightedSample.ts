/**
 * Weighted sampling without replacement (same logic as in BatesPanel).
 */
export function weightedSampleWithoutReplacement(
  items: number[],
  weights: number[],
  k: number,
  rng: () => number = Math.random
): number[] {
  if (k <= 0) return [];
  const keyed = items.map((item, idx) => {
    const rawWeight = weights[idx] ?? 0;
    const w = Number.isFinite(rawWeight) ? Math.max(rawWeight, 0) : 0;
    const u = Math.max(Number.EPSILON, Math.min(1 - Number.EPSILON, rng()));
    // ln(u)/w is a monotone transform of u^(1/w) that cannot underflow to 0; larger is better.
    // Zero-weight items sort last and are only returned if k exceeds the positive-weight count.
    const key = w > 0 ? Math.log(u) / w : -Infinity;
    return { item, key };
  });
  keyed.sort((a, b) => (b.key > a.key ? 1 : b.key < a.key ? -1 : 0));
  return keyed.slice(0, k).map(o => o.item);
}
