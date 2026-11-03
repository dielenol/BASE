import type { LanguageCourse } from "./types";
import { languagePhases } from "./types";

/** Structural guard; pedagogical and language quality still require human review. */
export function validateLanguageCourses(courses: LanguageCourse[]) {
  if (courses.length !== 2 || new Set(courses.map((course) => course.id)).size !== 2) {
    throw new Error("영어와 일본어 과정이 각각 하나씩 필요합니다.");
  }
  for (const course of courses) {
    if (course.weeks.length !== 24) throw new Error(`${course.id}: 24주 과정이 필요합니다.`);
    course.weeks.forEach((week, index) => {
      const context = `${course.id} ${index + 1}주`;
      if (week.week !== index + 1 || week.phase !== languagePhases[Math.floor(index / 6)].id) {
        throw new Error(`${context}: 주차 순서와 단계가 맞지 않습니다.`);
      }
      const texts = [week.title, week.goal, week.recovery, week.assignment.prompt, week.assignment.template, week.assignment.example];
      if (texts.some((text) => !text.trim()) || week.assignment.template === week.assignment.example) {
        throw new Error(`${context}: 설명, 빈 양식, 완성 예시와 복구 안내가 필요합니다.`);
      }
      if (!week.concepts.length || week.concepts.some((item) => !item.title.trim() || !item.explanation.trim())
        || week.examples.length < 2 || week.examples.some((item) => !item.text.trim() || !item.meaning.trim())
        || !week.vocabulary.length || week.vocabulary.some((item) => !item.term.trim() || !item.meaning.trim())
        || !week.expressions.length || week.expressions.some((item) => !item.phrase.trim() || !item.meaning.trim() || !item.usage.trim() || !item.example.trim() || !item.exampleMeaning.trim())
        || week.assignment.checks.length < 3 || week.assignment.checks.some((item) => !item.trim())) {
        throw new Error(`${context}: 문법, 번역 예문, 어휘, 숙어의 사용 맥락과 자기 점검 기준이 필요합니다.`);
      }
      const headwords = week.vocabulary.map((item) => item.term.trim().toLocaleLowerCase(course.lang));
      if (new Set(headwords).size !== headwords.length) {
        throw new Error(`${context}: 같은 주차의 어휘 표제어가 중복되었습니다.`);
      }
      if (course.lang === "ja" && week.vocabulary.some((item) => !item.reading?.trim())) {
        throw new Error(`${context}: 일본어 어휘에 읽기가 필요합니다.`);
      }
      if (week.days.length !== 5 || week.days.some((day, dayIndex) => day.day !== dayIndex + 1 || !day.title.trim() || !day.task.trim() || !day.output.trim())) {
        throw new Error(`${context}: 순서대로 수행하는 5일 연습과 결과물이 필요합니다.`);
      }
    });
    if (!course.resources.length || course.resources.some((resource) => !resource.title.trim() || !resource.guide.trim() || new URL(resource.url).protocol !== "https:")) {
      throw new Error(`${course.id}: HTTPS 학습 자료와 읽을 범위가 필요합니다.`);
    }
  }
}
