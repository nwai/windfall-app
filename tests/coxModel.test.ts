import { describe, expect, it } from "vitest";
import { buildCoxDataset } from "../src/lib/coxDataset";
import { fitJsCox, twoSidedNormalP } from "../src/lib/jsCox";

// Seeded generator so these tests are deterministic. The data below is synthetic
// TEST FIXTURE data used only to check the maths; it is never shown in the app.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function uniformDraws(L: number, seed: number) {
  const r = rng(seed);
  return Array.from({ length: L }, () => {
    const pool = Array.from({ length: 45 }, (_, k) => k + 1);
    for (let a = 44; a > 0; a--) {
      const b = Math.floor(r() * (a + 1));
      [pool[a], pool[b]] = [pool[b], pool[a]];
    }
    return { date: "2024-01-01", main: pool.slice(0, 6), supp: pool.slice(6, 8) };
  });
}
const OFF = { useOdd: false, useLow: false, useGroups: false, dropFirstGroup: false, usePrevGap: false, useFreq: false, useRecency: false };

describe("buildCoxDataset has no look-ahead", () => {
  it("completed spells keep identical covariates when later draws are appended", () => {
    const all = uniformDraws(260, 7);
    const early = all.slice(0, 200);
    const cfg = { ...OFF, usePrevGap: true, useFreq: true, useHot12: true, useRecency: true };
    const a = buildCoxDataset(early, undefined, cfg).dataset;
    const b = buildCoxDataset(all, undefined, cfg).dataset;
    const eventRows = (d: typeof a) => d.rows.filter((r) => r[1] === 1).map((r) => JSON.stringify(r));
    const later = new Map<string, number>();
    for (const k of eventRows(b)) later.set(k, (later.get(k) ?? 0) + 1);
    for (const k of eventRows(a)) {
      expect(later.get(k) ?? 0).toBeGreaterThan(0);
      later.set(k, (later.get(k) ?? 0) - 1);
    }
  });

  it("uses the same prev_gap definition for training rows and the 'now' row", () => {
    // number 1 appears in draws 0, 3 and 7 (of 9): completed spells have lengths 1, 3, 4.
    const hist = Array.from({ length: 9 }, (_, i) => ({ date: "d", main: [i === 0 || i === 3 || i === 7 ? 1 : 2, 3, 4, 5, 6, 7], supp: [8, 9] }));
    const { dataset, now } = buildCoxDataset(hist, undefined, { ...OFF, usePrevGap: true });
    const ci = dataset.columns.indexOf("prev_gap");
    const n1 = dataset.rows.filter((r) => r[2] === 1).map((r) => [r[0], r[1], r[ci]]);
    expect(n1).toEqual([[1, 1, 0], [3, 1, 1], [4, 1, 3], [1, 0, 4]]);
    const nowRow = now.rows.find((r) => r[0] === 1)!;
    expect(nowRow[now.columns.indexOf("prev_gap")]).toBe(4);
  });
});

describe("fitJsCox", () => {
  it("recovers a known effect and reports finite SE / z / p", () => {
    const r = rng(11);
    const n = 600;
    const x: number[][] = [];
    const d: number[] = [];
    const e: number[] = [];
    for (let i = 0; i < n; i++) {
      const xi = Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
      const t = -Math.log(r() + 1e-12) / Math.exp(0.7 * xi);
      const c = 3 * r();
      x.push([xi]);
      d.push(Math.min(t, c));
      e.push(t <= c ? 1 : 0);
    }
    const res = fitJsCox(d, e, x, [[0]], ["x"], { penalizer: 1e-6 });
    expect(res.converged).toBe(true);
    const sd = Math.sqrt(x.reduce((s, v) => s + (v[0] - x.reduce((a, b) => a + b[0], 0) / n) ** 2, 0) / n);
    const beta = res.coefficients.x / sd; // per-SD coefficient back to the raw scale
    expect(Math.abs(beta - 0.7)).toBeLessThan(0.15);
    expect(res.stdErrors.x).toBeGreaterThan(0);
    expect(res.pValues.x).toBeLessThan(1e-6);
  });

  it("does not depend on row order when event times are tied", () => {
    const r = rng(5);
    const n = 300;
    const rows = Array.from({ length: n }, () => ({ x: [r() < 0.5 ? 1 : 0, r()], d: 1 + Math.floor(r() * 6), e: r() < 0.7 ? 1 : 0 }));
    const fit = (rs: typeof rows) => fitJsCox(rs.map((q) => q.d), rs.map((q) => q.e), rs.map((q) => q.x), [[0, 0]], ["a", "b"], { penalizer: 0.01 });
    const f1 = fit(rows);
    const f2 = fit(rows.slice().reverse());
    expect(f2.coefficients.a).toBeCloseTo(f1.coefficients.a, 8);
    expect(f2.coefficients.b).toBeCloseTo(f1.coefficients.b, 8);
  });

  it("null data gives well-calibrated p-values (no phantom significance)", () => {
    let sig = 0;
    const trials = 40;
    for (let s = 0; s < trials; s++) {
      const r = rng(100 + s);
      const n = 300;
      const x = Array.from({ length: n }, () => [r()]);
      const d = Array.from({ length: n }, () => 1 + Math.floor(r() * 20));
      const e = Array.from({ length: n }, () => (r() < 0.8 ? 1 : 0));
      const res = fitJsCox(d, e, x, [[0]], ["x"], { penalizer: 0.01 });
      if (res.pValues.x < 0.05) sig++;
    }
    expect(sig / trials).toBeLessThan(0.2);
  });

  it("twoSidedNormalP matches known values", () => {
    expect(twoSidedNormalP(0)).toBeCloseTo(1, 6);
    expect(twoSidedNormalP(1.96)).toBeCloseTo(0.05, 3);
    expect(twoSidedNormalP(-2.576)).toBeCloseTo(0.01, 3);
  });

  it("covariate-free-of-signal fit on uniform lottery data is not spuriously 'significant'", () => {
    let sig = 0;
    const trials = 20;
    for (let s = 1; s <= trials; s++) {
      const { dataset } = buildCoxDataset(uniformDraws(391, s), undefined, { ...OFF, useFreq: true });
      const c = dataset.columns;
      const res = fitJsCox(
        dataset.rows.map((q) => Number(q[c.indexOf("duration")])),
        dataset.rows.map((q) => Number(q[c.indexOf("event")])),
        dataset.rows.map((q) => [Number(q[c.indexOf("freq_total_norm")])]),
        [[0]],
        ["freq_total_norm"],
        { penalizer: 0.01 }
      );
      if (res.pValues.freq_total_norm < 0.05) sig++;
    }
    expect(sig / trials).toBeLessThan(0.25);
  });
});
