import { englishCourse } from "../../../content/languages/english";
import { japaneseCourse } from "../../../content/languages/japanese";
import type { LanguageCourse } from "./types";

export const languageCourses: LanguageCourse[] = [englishCourse, japaneseCourse];

export function getLanguageCourse(id: string) {
  return languageCourses.find((course) => course.id === id);
}

export function getLanguageWeek(course: LanguageCourse, week: string) {
  // Reject partial numbers and alternate URLs such as 1abc, 01, and 1.0.
  if (!/^[1-9]\d*$/.test(week)) return undefined;
  return course.weeks.find((entry) => entry.week === Number(week));
}
