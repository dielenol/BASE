import { expect, it } from "vitest";
import { countDistinctPairs, shortestStreak } from "./reference";
it("서로 다른 값 쌍", () => {
  expect(countDistinctPairs([1, 1, 2, 3, 3, 4], 5)).toBe(2);
  expect(countDistinctPairs([2, 2], 4)).toBe(0);
});
it("양수 window", () => {
  expect(shortestStreak([20, 10, 30, 40], 60)).toBe(2);
  expect(shortestStreak([], 1)).toBe(0);
});
