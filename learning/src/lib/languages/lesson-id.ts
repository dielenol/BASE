import type { LanguageId } from "./types";

// Pure and client-safe: no registry or content import so client bundles stay small.
export const languageLabels: Record<LanguageId, string> = { english: "영어", japanese: "일본어" };

const LESSON_ID_PATTERN = /^language-(english|japanese)-week-([1-9]|1\d|2[0-4])$/;

export function languageWeekLessonId(language: LanguageId, week: number) {
  return `language-${language}-week-${week}`;
}

export function parseLanguageWeekLessonId(value: string | null | undefined): { language: LanguageId; week: number } | undefined {
  if (typeof value !== "string") return undefined;
  const match = LESSON_ID_PATTERN.exec(value);
  if (!match) return undefined;
  return { language: match[1] as LanguageId, week: Number(match[2]) };
}

export function describeLanguageWeekLessonId(value: string | null | undefined): { href: string; label: string } | undefined {
  const parsed = parseLanguageWeekLessonId(value);
  if (!parsed) return undefined;
  return {
    href: `/learning/languages/${parsed.language}/${parsed.week}`,
    label: `${languageLabels[parsed.language]} ${parsed.week}주차`,
  };
}
