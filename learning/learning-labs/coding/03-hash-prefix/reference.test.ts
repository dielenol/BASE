import { expect, it } from "vitest";
import { countTargetSubarrays, firstUniqueId } from "./reference";
it("첫 고유 ID", () => {
  expect(firstUniqueId(["a", "b", "a", "c", "b"])).toBe("c");
  expect(firstUniqueId(["a", "a"])).toBeNull();
});
it("음수 포함 target 구간", () => {
  expect(countTargetSubarrays([1, -1, 1], 1)).toBe(3);
  expect(countTargetSubarrays([], 0)).toBe(0);
});
