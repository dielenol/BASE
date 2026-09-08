import { describe, expect, it } from "vitest";
import { parseMinutes, startingRecords, summarize } from "./dashboard";

describe("Week 6 dashboard model", () => {
  it("derives cards from the same records including empty state", () => {
    expect(summarize(startingRecords)).toEqual({
      completed: 1,
      totalMinutes: 35,
      nextTitle: "의미 있는 HTML",
    });
    expect(summarize([])).toEqual({
      completed: 0,
      totalMinutes: 0,
      nextTitle: "모든 학습 완료",
    });
  });
  it.each(["", "0", "601", "-1", "1.5", "abc"])(
    "rejects invalid minutes %s",
    (value) => expect(() => parseMinutes(value)).toThrow(),
  );
  it.each(["1", "25", "600"])("accepts integer minutes %s", (value) =>
    expect(parseMinutes(value)).toBe(Number(value)),
  );
});
