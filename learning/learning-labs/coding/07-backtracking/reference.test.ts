import { expect, it } from "vitest";
import { generatePins, maxStudyScore } from "./reference";
it("PIN: 정렬·0길이·방어", () => {
  expect(generatePins([2, 1, 3], 2)).toEqual([
    "12",
    "13",
    "21",
    "23",
    "31",
    "32",
  ]);
  expect(generatePins([1], 0)).toEqual([""]);
  expect(generatePins([1], 2)).toEqual([]);
});
it("겹치지 않는 일정", () =>
  expect(
    maxStudyScore([
      { start: 0, end: 2, score: 4 },
      { start: 1, end: 3, score: 7 },
      { start: 3, end: 4, score: 3 },
    ]),
  ).toBe(10));
