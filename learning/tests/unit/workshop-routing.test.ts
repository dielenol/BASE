import { describe, expect, it } from "vitest";
import { validateWorkshops } from "@learning/lib/workshops/validation";

describe("workshop metadata references", () => {
  const entry = {
    id: "week-01",
    title: "첫 실습",
    summary: "시작부터 결과까지",
  };
  it("rejects missing and duplicate references instead of presenting a dead guide", () => {
    expect(() => validateWorkshops([entry], ["week-02"])).toThrow("누락");
    expect(() => validateWorkshops([entry, entry], ["week-01"])).toThrow(
      "중복",
    );
    expect(validateWorkshops([entry], ["week-01"])).toEqual([entry]);
  });
});
