export interface JsCoxOptions {
  /**
   * Ridge strength on standardized covariates, using the same per-observation
   * convention as lifelines: the penalty added to the partial log-likelihood is
   * (n * penalizer / 2) * ||beta||^2.
   */
  penalizer?: number;
  maxIter?: number;
  tol?: number;
}

export interface JsCoxResult {
  /** Coefficients per kept covariate, on STANDARDIZED covariates (hazard ratio per 1 SD). */
  coefficients: Record<string, number>;
  /** Approximate standard errors: sqrt(diag((I(beta) + n*penalizer*Id)^-1)). Not a sandwich estimator. */
  stdErrors: Record<string, number>;
  /** Wald z = coef / se. */
  zScores: Record<string, number>;
  /** Two-sided normal-approximation p-values for the Wald z. */
  pValues: Record<string, number>;
  riskScores: number[]; // exp(beta·x) for each row at "now"
  converged: boolean;
  iterations: number;
}

function emptyResult(nowXraw: number[][]): JsCoxResult {
  return { coefficients: {}, stdErrors: {}, zScores: {}, pValues: {}, riskScores: nowXraw.map(() => 1), converged: false, iterations: 0 };
}

function dot(row: number[], v: number[]) {
  let s = 0;
  for (let i = 0; i < row.length; i++) s += row[i] * v[i];
  return s;
}

/** Abramowitz–Stegun 7.1.26-free erfc via continued high-precision rational approximation (W. J. Cody style, |err| < 1.2e-7). */
function erfc(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))
    );
  return x >= 0 ? r : 2 - r;
}

/** Two-sided p-value of a standard-normal Wald statistic. */
export function twoSidedNormalP(z: number): number {
  if (!Number.isFinite(z)) return NaN;
  return Math.min(1, erfc(Math.abs(z) / Math.SQRT2));
}

/** Solve A x = b for symmetric positive-definite A (Cholesky). Returns null if A is not positive definite. */
function choleskySolve(A: number[][], b: number[]): number[] | null {
  const p = b.length;
  const L = Array.from({ length: p }, () => new Array(p).fill(0));
  for (let i = 0; i < p; i++) {
    for (let j = 0; j <= i; j++) {
      let s = A[i][j];
      for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      if (i === j) {
        if (s <= 1e-14) return null;
        L[i][i] = Math.sqrt(s);
      } else {
        L[i][j] = s / L[j][j];
      }
    }
  }
  const y = new Array(p).fill(0);
  for (let i = 0; i < p; i++) {
    let s = b[i];
    for (let k = 0; k < i; k++) s -= L[i][k] * y[k];
    y[i] = s / L[i][i];
  }
  const x = new Array(p).fill(0);
  for (let i = p - 1; i >= 0; i--) {
    let s = y[i];
    for (let k = i + 1; k < p; k++) s -= L[k][i] * x[k];
    x[i] = s / L[i][i];
  }
  return x;
}

function invertSPD(A: number[][]): number[][] | null {
  const p = A.length;
  const inv: number[][] = Array.from({ length: p }, () => new Array(p).fill(0));
  for (let c = 0; c < p; c++) {
    const e = new Array(p).fill(0);
    e[c] = 1;
    const col = choleskySolve(A, e);
    if (!col) return null;
    for (let r = 0; r < p; r++) inv[r][c] = col[r];
  }
  return inv;
}

/**
 * Ridge-penalized Cox proportional hazards fit: Breslow handling of tied event
 * times and full Newton–Raphson with step halving. Covariates are standardized
 * and zero-variance columns are dropped.
 */
export function fitJsCox(
  durations: number[],
  events: number[],
  Xraw: number[][], // rows align with durations/events
  nowXraw: number[][], // rows of current covariates
  colNamesRaw: string[],
  opts: JsCoxOptions = {}
): JsCoxResult {
  const lambda = opts.penalizer ?? 0.01;
  const maxIter = opts.maxIter ?? 100;
  const tol = opts.tol ?? 1e-7;

  const n = durations.length;
  if (n === 0) return emptyResult(nowXraw);

  // Drop zero-variance columns and standardize (z-score) for stability
  const p0 = colNamesRaw.length;
  const keepIdx: number[] = [];
  const means: number[] = new Array(p0).fill(0);
  const stds: number[] = new Array(p0).fill(0);
  for (let j = 0; j < p0; j++) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += Xraw[i][j] || 0;
    const mu = sum / n;
    means[j] = mu;
    let varSum = 0;
    for (let i = 0; i < n; i++) {
      const v = (Xraw[i][j] || 0) - mu;
      varSum += v * v;
    }
    const sd = Math.sqrt(varSum / n);
    stds[j] = sd;
    if (sd > 1e-12) keepIdx.push(j);
  }

  const colNames = keepIdx.map((j) => colNamesRaw[j]);
  const p = colNames.length;
  if (p === 0) return emptyResult(nowXraw);

  const X: number[][] = Xraw.map((row) => keepIdx.map((j) => ((row[j] || 0) - means[j]) / (stds[j] || 1)));
  const nowX: number[][] = nowXraw.map((row) => keepIdx.map((j) => ((row[j] || 0) - means[j]) / (stds[j] || 1)));

  // Sort by time descending and group tied times so risk sets are "duration >= t".
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => durations[b] - durations[a]);
  const groups: { rows: number[]; eventRows: number[] }[] = [];
  for (const i of order) {
    const last = groups[groups.length - 1];
    if (last && durations[last.rows[0]] === durations[i]) {
      last.rows.push(i);
    } else {
      groups.push({ rows: [i], eventRows: [] });
    }
    if (events[i] === 1) groups[groups.length - 1].eventRows.push(i);
  }
  const nEvents = events.reduce((c, e) => c + (e === 1 ? 1 : 0), 0);
  if (nEvents === 0) return emptyResult(nowXraw);

  const ridge = n * lambda;

  // Penalized partial log-likelihood, gradient and information matrix at beta.
  function evaluate(beta: number[], wantDerivs: boolean) {
    const eta = X.map((row) => dot(row, beta));
    const w = eta.map((v) => Math.exp(Math.min(v, 700)));
    let S0 = 0;
    const S1 = new Array(p).fill(0);
    const S2 = wantDerivs ? Array.from({ length: p }, () => new Array(p).fill(0)) : [];
    let ll = 0;
    const grad = new Array(p).fill(0);
    const info = wantDerivs ? Array.from({ length: p }, () => new Array(p).fill(0)) : [];
    for (const g of groups) {
      for (const i of g.rows) {
        S0 += w[i];
        const xi = X[i];
        for (let a = 0; a < p; a++) {
          S1[a] += w[i] * xi[a];
          if (wantDerivs) for (let b = 0; b <= a; b++) S2[a][b] += w[i] * xi[a] * xi[b];
        }
      }
      const m = g.eventRows.length;
      if (m === 0) continue;
      ll -= m * Math.log(S0);
      for (const i of g.eventRows) {
        ll += eta[i];
        if (wantDerivs) for (let a = 0; a < p; a++) grad[a] += X[i][a];
      }
      if (wantDerivs) {
        for (let a = 0; a < p; a++) {
          grad[a] -= (m * S1[a]) / S0;
          for (let b = 0; b <= a; b++) {
            info[a][b] += m * (S2[a][b] / S0 - (S1[a] * S1[b]) / (S0 * S0));
          }
        }
      }
    }
    let pen = 0;
    for (let a = 0; a < p; a++) pen += beta[a] * beta[a];
    ll -= 0.5 * ridge * pen;
    if (wantDerivs) {
      for (let a = 0; a < p; a++) {
        grad[a] -= ridge * beta[a];
        info[a][a] += ridge;
        for (let b = 0; b < a; b++) info[b][a] = info[a][b];
      }
    }
    return { ll, grad, info };
  }

  let beta = new Array(p).fill(0);
  let cur = evaluate(beta, true);
  let converged = false;
  let iterations = 0;
  for (let iter = 0; iter < maxIter; iter++) {
    iterations = iter + 1;
    const step = choleskySolve(cur.info, cur.grad);
    if (!step) break;
    let scale = 1;
    let accepted = false;
    let next = cur;
    let nextBeta = beta;
    for (let h = 0; h < 30; h++) {
      nextBeta = beta.map((b, j) => b + scale * step[j]);
      next = evaluate(nextBeta, false);
      if (Number.isFinite(next.ll) && next.ll >= cur.ll - 1e-12) {
        accepted = true;
        break;
      }
      scale *= 0.5;
    }
    if (!accepted) break;
    const maxDelta = Math.max(...step.map((s) => Math.abs(scale * s)));
    beta = nextBeta;
    cur = evaluate(beta, true);
    if (maxDelta < tol) {
      converged = true;
      break;
    }
  }

  const coefficients: Record<string, number> = {};
  const stdErrors: Record<string, number> = {};
  const zScores: Record<string, number> = {};
  const pValues: Record<string, number> = {};
  const cov = invertSPD(cur.info);
  colNames.forEach((c, i) => {
    coefficients[c] = beta[i];
    const se = cov ? Math.sqrt(Math.max(0, cov[i][i])) : NaN;
    stdErrors[c] = se;
    const z = se > 0 ? beta[i] / se : NaN;
    zScores[c] = z;
    pValues[c] = twoSidedNormalP(z);
  });
  const riskScores = nowX.map((row) => Math.exp(dot(row, beta)));
  return { coefficients, stdErrors, zScores, pValues, riskScores, converged, iterations };
}
