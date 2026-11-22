/**
 * Two-sided 99% critical value of Student's t distribution (alpha = 0.01).
 * Month-level screens use as few as six monthly means, where the normal value
 * 2.576 understates the interval width; the t value is used instead.
 */
const TABLE: Record<number, number> = {
  1: 63.657, 2: 9.925, 3: 5.841, 4: 4.604, 5: 4.032, 6: 3.707, 7: 3.499, 8: 3.355, 9: 3.25, 10: 3.169,
  11: 3.106, 12: 3.055, 13: 3.012, 14: 2.977, 15: 2.947, 16: 2.921, 17: 2.898, 18: 2.878, 19: 2.861, 20: 2.845,
  21: 2.831, 22: 2.819, 23: 2.807, 24: 2.797, 25: 2.787, 26: 2.779, 27: 2.771, 28: 2.763, 29: 2.756, 30: 2.75,
  40: 2.704, 60: 2.66, 120: 2.617,
};
const NORMAL_99 = 2.576;

export function tCritical99(df: number): number {
  if (!Number.isFinite(df) || df < 1) return Infinity;
  const d = Math.floor(df);
  if (TABLE[d] !== undefined) return TABLE[d];
  const knots = [30, 40, 60, 120];
  if (d > 120) return NORMAL_99 + ((TABLE[120] - NORMAL_99) * 120) / d;
  for (let i = 0; i < knots.length - 1; i++) {
    const lo = knots[i], hi = knots[i + 1];
    if (d > lo && d < hi) {
      const f = (1 / d - 1 / hi) / (1 / lo - 1 / hi); // interpolate in 1/df
      return TABLE[hi] + f * (TABLE[lo] - TABLE[hi]);
    }
  }
  return NORMAL_99;
}
