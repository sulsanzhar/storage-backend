export interface StandardScaler {
  mean: number[];
  std: number[];
  apply: (row: readonly number[]) => number[];
}

export interface RidgeModel {
  weights: number[];
  mean: number[];
  std: number[];
  predict: (x: readonly number[]) => number;
}

/** Solves a square linear system A * x = b via Gauss-Jordan elimination with partial pivoting. */
export function solve(A: readonly (readonly number[])[], b: readonly number[]): number[] {
  const n = A.length;
  const M: number[][] = A.map((row, i) => [...row, b[i] ?? 0]);

  for (let c = 0; c < n; c++) {
    let pivotRow = c;
    let pivotAbs = Math.abs(M[c]?.[c] ?? 0);
    for (let r = c + 1; r < n; r++) {
      const candidate = Math.abs(M[r]?.[c] ?? 0);
      if (candidate > pivotAbs) {
        pivotAbs = candidate;
        pivotRow = r;
      }
    }

    const rowC = M[c];
    const rowP = M[pivotRow];
    if (!rowC || !rowP) continue;
    M[c] = rowP;
    M[pivotRow] = rowC;

    const currentPivotRow = M[c]!;
    const piv = currentPivotRow[c] || 1e-12;

    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const targetRow = M[r];
      if (!targetRow) continue;
      const factor = (targetRow[c] ?? 0) / piv;
      if (!factor) continue;
      for (let k = c; k <= n; k++) {
        targetRow[k] = (targetRow[k] ?? 0) - factor * (currentPivotRow[k] ?? 0);
      }
    }
  }

  return M.map((row, i) => (row[n] ?? 0) / (row[i] || 1e-12));
}

export function standardize(rows: readonly (readonly number[])[]): StandardScaler {
  const firstRow = rows[0];
  if (!firstRow) {
    return { mean: [], std: [], apply: () => [] };
  }

  const d = firstRow.length;
  const mean: number[] = Array<number>(d).fill(0);
  const std: number[] = Array<number>(d).fill(0);

  for (const row of rows) {
    for (let j = 0; j < d; j++) {
      mean[j] = (mean[j] ?? 0) + (row[j] ?? 0) / rows.length;
    }
  }

  for (const row of rows) {
    for (let j = 0; j < d; j++) {
      const diff = (row[j] ?? 0) - (mean[j] ?? 0);
      std[j] = (std[j] ?? 0) + (diff * diff) / rows.length;
    }
  }

  for (let j = 0; j < d; j++) {
    std[j] = Math.sqrt(std[j] ?? 0) || 1;
  }

  return {
    mean,
    std,
    apply: (row: readonly number[]) =>
      row.map((value, j) => (value - (mean[j] ?? 0)) / (std[j] ?? 1)),
  };
}

/**
 * Fits L2-regularized linear regression (Ridge) with an unregularized intercept term.
 * Returns both the fitted parameters (for DB persistence) and a prediction closure.
 */
export function fitRidge(
  X: readonly (readonly number[])[],
  y: readonly number[],
  lambda = 1,
): RidgeModel {
  const scaler = standardize(X);
  const Z = X.map((row) => [1, ...scaler.apply(row)]);
  const d = Z[0]?.length ?? 1;
  const A: number[][] = Array.from({ length: d }, () => Array<number>(d).fill(0));
  const b: number[] = Array<number>(d).fill(0);

  for (let i = 0; i < Z.length; i++) {
    const row = Z[i]!;
    const yi = y[i] ?? 0;
    for (let a = 0; a < d; a++) {
      const ra = row[a] ?? 0;
      b[a] = (b[a] ?? 0) + ra * yi;
      const rowA = A[a]!;
      for (let c = 0; c < d; c++) {
        rowA[c] = (rowA[c] ?? 0) + ra * (row[c] ?? 0);
      }
    }
  }

  for (let a = 1; a < d; a++) {
    const rowA = A[a]!;
    rowA[a] = (rowA[a] ?? 0) + lambda;
  }

  const weights = solve(A, b);
  return {
    weights,
    mean: scaler.mean,
    std: scaler.std,
    predict: (x: readonly number[]) => predictRidge(weights, scaler.mean, scaler.std, x),
  };
}

export function predictRidge(
  weights: readonly number[],
  mean: readonly number[],
  std: readonly number[],
  x: readonly number[],
): number {
  let sum = weights[0] ?? 0;
  for (let j = 0; j < x.length; j++) {
    const scaled = ((x[j] ?? 0) - (mean[j] ?? 0)) / (std[j] || 1);
    sum += scaled * (weights[j + 1] ?? 0);
  }
  return sum;
}

export function ridge(
  X: readonly (readonly number[])[],
  y: readonly number[],
  lambda = 1,
): (x: readonly number[]) => number {
  return fitRidge(X, y, lambda).predict;
}

export function cosine(a: readonly number[], b: readonly number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    dot += av * bv;
    normA += av * av;
    normB += bv * bv;
  }
  return dot / (Math.sqrt(normA * normB) || 1);
}
