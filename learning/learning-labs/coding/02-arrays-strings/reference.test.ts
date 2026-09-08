import { expect, it } from "vitest";
import { cleanCells, compressRuns } from "./reference";
it("압축: 마지막 구간과 빈 문자열", () => {
  expect(compressRuns("aaabbccccd")).toBe("a3b2c4d");
  expect(compressRuns("")).toBe("");
  expect(compressRuns("abc")).toBe("abc");
});
it("로봇: 시작 칸·경계", () => {
  expect(cleanCells(2, 3, "FFRFF")).toBe(4);
  expect(cleanCells(1, 1, "FFFF")).toBe(1);
});
