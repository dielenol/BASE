import { describe, expect, it } from "vitest";
import { closestTemperature, countPairsAtMost } from "./reference";
describe("reference", () => {
  it("온도: 빈 배열·동률·0", () => {
    expect(closestTemperature([])).toBeNull();
    expect(closestTemperature([-8, 4, 2, -2])).toBe(2);
    expect(closestTemperature([5, 0, -1])).toBe(0);
  });
  it("쌍: 원본 보존", () => {
    const values = [1, 2, 3, 4];
    expect(countPairsAtMost(values, 5)).toBe(4);
    expect(values).toEqual([1, 2, 3, 4]);
    expect(countPairsAtMost([-2, 0, 2], 0)).toBe(2);
  });
});
