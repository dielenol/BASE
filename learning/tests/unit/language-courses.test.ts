import { describe, expect, it } from "vitest";

import { getLanguageCourse, getLanguageWeek, languageCourses } from "@learning/lib/languages/registry";
import { validateLanguageCourses } from "@learning/lib/languages/validation";

describe("language learning courses", () => {
  it("provides independent ordered English and Japanese courses with practice and evidence", () => {
    expect(languageCourses.map((course) => course.id)).toEqual(["english", "japanese"]);
    expect(() => validateLanguageCourses(languageCourses)).not.toThrow();
    for (const course of languageCourses) {
      expect(getLanguageWeek(course, "1")).toBe(course.weeks[0]);
      expect(getLanguageWeek(course, "24")).toBe(course.weeks[23]);
      expect(new Set(course.weeks.map((week) => week.title)).size).toBe(24);
    }
  });

  it.each(["0", "25", "-1", "01", "1abc", "1.0", "Infinity", "1e1", ""])("rejects invalid week URLs: %s", (week) => {
    expect(getLanguageWeek(languageCourses[0], week)).toBeUndefined();
  });

  it("does not substitute another language for unknown course paths", () => {
    expect(getLanguageCourse("english")?.lang).toBe("en");
    expect(getLanguageCourse("japanese")?.lang).toBe("ja");
    expect(getLanguageCourse("unknown")).toBeUndefined();
    expect(getLanguageCourse("English")).toBeUndefined();
  });

  it("catches broken sequencing and incomplete exercise instructions", () => {
    const reordered = structuredClone(languageCourses);
    reordered[0].weeks[0].week = 2;
    expect(() => validateLanguageCourses(reordered)).toThrow("주차 순서");
    const incomplete = structuredClone(languageCourses);
    incomplete[1].weeks[2].days[0].output = "";
    expect(() => validateLanguageCourses(incomplete)).toThrow("5일 연습");
    const missingExample = structuredClone(languageCourses);
    missingExample[0].weeks[0].assignment.example = missingExample[0].weeks[0].assignment.template;
    expect(() => validateLanguageCourses(missingExample)).toThrow("완성 예시");
    const missingUsage = structuredClone(languageCourses);
    missingUsage[0].weeks[0].expressions[0].usage = "";
    expect(() => validateLanguageCourses(missingUsage)).toThrow("숙어의 사용 맥락");
  });
});
