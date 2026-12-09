import { cosine, fitRidge, predictRidge, ridge, solve, standardize } from "./linalg";

describe("linalg", () => {
  describe("solve", () => {
    it("solves a 2x2 linear system accurately", () => {
      // 2x + y = 5, x + 3y = 10 -> x = 1, y = 3
      const result = solve(
        [
          [2, 1],
          [1, 3],
        ],
        [5, 10],
      );
      expect(result[0]).toBeCloseTo(1, 10);
      expect(result[1]).toBeCloseTo(3, 10);
    });

    it("handles partial pivoting when the first diagonal entry is zero", () => {
      // 0x + 2y = 6, 3x + y = 9 -> x = 2, y = 3
      const result = solve(
        [
          [0, 2],
          [3, 1],
        ],
        [6, 9],
      );
      expect(result[0]).toBeCloseTo(2, 10);
      expect(result[1]).toBeCloseTo(3, 10);
    });

    it("solves a 3x3 system accurately", () => {
      // x + y + z = 6, 2y + 5z = -4, 2x + 5y - z = 27 -> x = 5, y = 3, z = -2
      const result = solve(
        [
          [1, 1, 1],
          [0, 2, 5],
          [2, 5, -1],
        ],
        [6, -4, 27],
      );
      expect(result[0]).toBeCloseTo(5, 10);
      expect(result[1]).toBeCloseTo(3, 10);
      expect(result[2]).toBeCloseTo(-2, 10);
    });
  });

  describe("standardize", () => {
    it("computes mean, population std, and zero-centered scaling", () => {
      const scaler = standardize([
        [10, 5],
        [20, 5],
        [30, 5],
      ]);
      expect(scaler.mean).toEqual([20, 5]);
      expect(scaler.std[0]).toBeCloseTo(Math.sqrt(200 / 3), 10);
      // Constant feature falls back to std = 1 to avoid division by zero
      expect(scaler.std[1]).toBe(1);

      const transformed = scaler.apply([20, 5]);
      expect(transformed[0]).toBeCloseTo(0, 10);
      expect(transformed[1]).toBe(0);
    });
  });

  describe("ridge", () => {
    it("recovers a linear relationship with small regularization", () => {
      // y = 10 + 3*x1 - 2*x2
      const X = [
        [1, 2],
        [2, 1],
        [3, 4],
        [4, 2],
        [5, 5],
        [6, 1],
        [7, 3],
        [8, 4],
      ];
      const y = X.map((row) => 10 + 3 * row[0]! - 2 * row[1]!);

      const model = fitRidge(X, y, 1e-6);
      expect(model.predict([10, 3])).toBeCloseTo(34, 4);
      expect(predictRidge(model.weights, model.mean, model.std, [10, 3])).toBeCloseTo(34, 4);
      expect(ridge(X, y, 1e-6)([10, 3])).toBeCloseTo(34, 4);
    });
  });

  describe("cosine", () => {
    it("returns 1 for identical vectors, 0 for orthogonal, and 0 for zero vectors", () => {
      expect(cosine([1, 2, 3], [2, 4, 6])).toBeCloseTo(1, 10);
      expect(cosine([1, 0], [0, 1])).toBeCloseTo(0, 10);
      expect(cosine([0, 0], [1, 2])).toBe(0);
      expect(cosine([1, 0], [-1, 0])).toBeCloseTo(-1, 10);
    });
  });
});
