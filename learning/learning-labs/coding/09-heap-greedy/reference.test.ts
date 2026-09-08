import { expect, it } from "vitest";
import { maxSessions, MinHeap, minimumMergeCost } from "./reference";
it("heap: 빈·한 원소·상향과 하향", () => {
  const h = new MinHeap();
  expect(h.pop()).toBeUndefined();
  h.push(3);
  expect(h.pop()).toBe(3);
  [5, 1, 4, 2].forEach((x) => h.push(x));
  expect([h.pop(), h.pop(), h.pop(), h.pop()]).toEqual([1, 2, 4, 5]);
});
it("greedy와 병합", () => {
  expect(
    maxSessions([
      { start: 0, end: 4 },
      { start: 1, end: 2 },
      { start: 2, end: 3 },
    ]),
  ).toBe(2);
  expect(minimumMergeCost([10, 20, 40])).toBe(100);
});
