import { expect, it } from "vitest";
import { minimumCapacity, rankCandidates } from "./reference";
it("안정 순위와 원본 보존", () => {
  const items = [
    { name: "A", score: 90, age: 30 },
    { name: "B", score: 90, age: 25 },
  ];
  expect(rankCandidates(items)).toEqual(["B", "A"]);
  expect(items[0]?.name).toBe("A");
});
it("처리량 경계", () => {
  expect(minimumCapacity([7, 2, 5, 10, 8], 2)).toBe(18);
  expect(minimumCapacity([5, 5], 2)).toBe(5);
});
it("최대 20만 개 작업을 인자 개수 제한 없이 나눈다", () => {
  const jobs = Array<number>(200_000).fill(1);
  expect(minimumCapacity(jobs, 1)).toBe(200_000);
  expect(minimumCapacity(jobs, 3)).toBe(66_667);
  expect(minimumCapacity(jobs, jobs.length)).toBe(1);
});
