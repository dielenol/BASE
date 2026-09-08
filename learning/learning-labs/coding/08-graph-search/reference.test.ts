import { expect, it } from "vitest";
import { countStudyGroups, shortestRoute } from "./reference";
it("격자 BFS", () => {
  expect(shortestRoute(["S..", ".#.", "..E"])).toBe(4);
  expect(shortestRoute(["S#E"])).toBe(-1);
});
it("연결 요소", () => {
  expect(
    countStudyGroups(5, [
      [0, 1],
      [1, 2],
      [3, 4],
    ]),
  ).toBe(2);
  expect(countStudyGroups(0, [])).toBe(0);
});
