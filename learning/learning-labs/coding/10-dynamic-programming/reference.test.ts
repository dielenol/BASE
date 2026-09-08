import { expect, it } from "vitest";
import { countStudyWays, minimumCoins } from "./reference";
it("계단 기저값", () => {
  expect(countStudyWays(0)).toBe(1);
  expect(countStudyWays(4)).toBe(5);
});
it("최소 코인과 불가능", () => {
  expect(minimumCoins([1, 3, 4], 6)).toBe(2);
  expect(minimumCoins([2], 3)).toBe(-1);
});
