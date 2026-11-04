import { z } from "zod";

import type { LanguageId } from "./types";
import { parseLanguageWeekLessonId } from "./lesson-id";
import { getLanguageCourse, getLanguageWeek } from "./registry";

/** Shown for every lessonId problem, including non-string values that never reach the refine. */
export const languageWeekLessonIdMessage = "학습 기록을 연결할 언어 주차를 찾을 수 없습니다.";

export const languageWeekLessonIdSchema = z.string().refine((value) => {
  const parsed = parseLanguageWeekLessonId(value);
  if (!parsed) return false;
  const course = getLanguageCourse(parsed.language);
  return Boolean(course && getLanguageWeek(course, String(parsed.week)));
}, languageWeekLessonIdMessage);

export type LanguageStudyRow = {
  lessonId: string | null;
  durationMinutes: number;
  studiedOn: string;
  createdAt: Date;
};

export type LanguageWeekRecord = {
  sessions: number;
  minutes: number;
  lastStudiedOn: string;
};

export type LanguageCourseRecord = {
  weeks: Partial<Record<number, LanguageWeekRecord>>;
  recordedWeeks: number;
  totalMinutes: number;
  latest?: { week: number; studiedOn: string };
};

/** Aggregates one language's study sessions per week; rows for other languages or unknown weeks are ignored. */
export function summarizeLanguageStudy(rows: LanguageStudyRow[], language: LanguageId): LanguageCourseRecord {
  const course = getLanguageCourse(language);
  const weeks: Partial<Record<number, LanguageWeekRecord>> = {};
  let totalMinutes = 0;
  let latest: { week: number; studiedOn: string; createdAt: Date } | undefined;

  for (const row of rows) {
    const parsed = parseLanguageWeekLessonId(row.lessonId);
    if (!parsed || parsed.language !== language || !course || !getLanguageWeek(course, String(parsed.week))) continue;
    const record = weeks[parsed.week] ?? { sessions: 0, minutes: 0, lastStudiedOn: row.studiedOn };
    record.sessions += 1;
    record.minutes += row.durationMinutes;
    if (row.studiedOn > record.lastStudiedOn) record.lastStudiedOn = row.studiedOn;
    weeks[parsed.week] = record;
    totalMinutes += row.durationMinutes;
    if (!latest || row.studiedOn > latest.studiedOn || (row.studiedOn === latest.studiedOn && row.createdAt.getTime() >= latest.createdAt.getTime())) {
      latest = { week: parsed.week, studiedOn: row.studiedOn, createdAt: row.createdAt };
    }
  }

  return {
    weeks,
    recordedWeeks: Object.keys(weeks).length,
    totalMinutes,
    ...(latest ? { latest: { week: latest.week, studiedOn: latest.studiedOn } } : {}),
  };
}
