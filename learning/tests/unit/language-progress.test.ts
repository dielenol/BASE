import { describe, expect, it } from "vitest";

import { describeLanguageWeekLessonId, languageLabels, languageWeekLessonId, parseLanguageWeekLessonId } from "@learning/lib/languages/lesson-id";
import { languageWeekLessonIdSchema, summarizeLanguageStudy, type LanguageStudyRow } from "@learning/lib/languages/progress";

function row(lessonId: string | null, overrides: Partial<Omit<LanguageStudyRow, "lessonId">> = {}): LanguageStudyRow {
  return { lessonId, durationMinutes: 30, studiedOn: "2026-11-01", createdAt: new Date("2026-11-01T10:00:00Z"), ...overrides };
}

describe("language week lesson ids", () => {
  it("formats, parses and describes a week id", () => {
    expect(languageWeekLessonId("english", 1)).toBe("language-english-week-1");
    expect(languageWeekLessonId("japanese", 24)).toBe("language-japanese-week-24");
    expect(parseLanguageWeekLessonId("language-japanese-week-13")).toEqual({ language: "japanese", week: 13 });
    expect(describeLanguageWeekLessonId("language-english-week-7")).toEqual({ href: "/learning/languages/english/7", label: "영어 7주차" });
    expect(describeLanguageWeekLessonId("language-japanese-week-24")).toEqual({ href: "/learning/languages/japanese/24", label: "일본어 24주차" });
    expect(languageLabels).toEqual({ english: "영어", japanese: "일본어" });
  });

  it.each([
    "language-english-week-0", "language-english-week-25", "language-english-week-01", "Language-English-Week-1", "language-korean-week-1",
    "lesson-english-week-1", "language-english-week-1 ", "language-english-week-1abc", "history-problem", "", null, undefined,
  ])("rejects %s", (value) => {
    expect(parseLanguageWeekLessonId(value)).toBeUndefined();
    expect(describeLanguageWeekLessonId(value)).toBeUndefined();
  });

  it("accepts only ids whose course week exists in the registry", () => {
    expect(languageWeekLessonIdSchema.safeParse("language-english-week-24").success).toBe(true);
    for (const value of ["language-english-week-25", "language-french-week-1", "", "week-1"]) {
      const result = languageWeekLessonIdSchema.safeParse(value);
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toBe("학습 기록을 연결할 언어 주차를 찾을 수 없습니다.");
    }
  });
});

describe("summarizeLanguageStudy", () => {
  it("aggregates sessions per week for one language and ignores unrelated rows", () => {
    const summary = summarizeLanguageStudy([
      row("language-english-week-1", { durationMinutes: 20, studiedOn: "2026-10-30" }),
      row("language-english-week-1", { durationMinutes: 25, studiedOn: "2026-11-01" }),
      row("language-english-week-3", { durationMinutes: 40, studiedOn: "2026-10-31" }),
      row("language-japanese-week-2", { durationMinutes: 90, studiedOn: "2026-11-02" }),
      row("language-english-week-25", { durationMinutes: 90 }),
      row("history-problem", { durationMinutes: 90 }),
      row(null, { durationMinutes: 90 }),
    ], "english");
    expect(summary).toEqual({
      weeks: { 1: { sessions: 2, minutes: 45, lastStudiedOn: "2026-11-01" }, 3: { sessions: 1, minutes: 40, lastStudiedOn: "2026-10-31" } },
      recordedWeeks: 2,
      totalMinutes: 85,
      latest: { week: 1, studiedOn: "2026-11-01" },
    });
    expect(JSON.parse(JSON.stringify(summary))).toEqual(summary);
  });

  it("breaks a same-day tie for the latest week by creation time and omits latest when nothing was recorded", () => {
    const summary = summarizeLanguageStudy([
      row("language-japanese-week-5", { studiedOn: "2026-11-01", createdAt: new Date("2026-11-01T12:00:00Z") }),
      row("language-japanese-week-4", { studiedOn: "2026-11-01", createdAt: new Date("2026-11-01T09:00:00Z") }),
      row("language-japanese-week-6", { studiedOn: "2026-10-20", createdAt: new Date("2026-11-03T09:00:00Z") }),
    ], "japanese");
    expect(summary.latest).toEqual({ week: 5, studiedOn: "2026-11-01" });
    expect(summary.recordedWeeks).toBe(3);
    expect(summarizeLanguageStudy([row("language-english-week-1")], "japanese")).toEqual({ weeks: {}, recordedWeeks: 0, totalMinutes: 0 });
  });
});
