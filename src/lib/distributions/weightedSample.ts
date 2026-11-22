// Weighted sampling without replacement (Efraimidis-Spirakis), log-key form.
// key = ln(u) / w is a monotone transform of u^(1/w) that cannot underflow; the LARGEST keys win.

export function weightedSampleWithoutReplacement(items: number[], weights: number[], k: number, rng: () => number = Math.random): number[] {
  if (k <= 0) return [];
  const keyed = items.map((item, idx) => {
    const raw = weights[idx] ?? 0;
    const w = Number.isFinite(raw) ? Math.max(raw, 0) : 0;
    const u = Math.max(Number.EPSILON, Math.min(1 - Number.EPSILON, rng()));
    // zero-weight items sort last and are only returned if k exceeds the positive-weight count
    return { item, key: w > 0 ? Math.log(u) / w : -Infinity };
  });
  keyed.sort((a, b) => (b.key > a.key ? 1 : b.key < a.key ? -1 : 0));
  return keyed.slice(0, k).map(o => o.item);
}
