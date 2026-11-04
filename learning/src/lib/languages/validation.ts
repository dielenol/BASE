import type { LanguageConcept, LanguageConceptKind, LanguageCourse, LanguageWeek } from "./types";
import { languageLabels } from "./lesson-id";
import { languagePhases } from "./types";

const conceptKinds: LanguageConceptKind[] = ["foundation", "grammar", "practice", "method"];

// Clause-internal commas (`,` `、`) stay out: the joined clause of a "connect these two sentences" exercise
// legitimately repeats its source clause, and the prompt must still be allowed to name that source.
const answerFragmentSeparator = /[/()（）→↔·・。]|[.?!]\s+/;
const trailingPunctuation = /[.。!?！？,、:;]+$/;
const japaneseScript = /[぀-ヿ㐀-䶿一-鿿]/;
const latinWord = /[A-Za-z]+(?:'[A-Za-z]+)?/g;
// "확인: A→B" or "정답: …" inside a foundation explanation shows the answer before the learner tries.
const answerLabel = /(?:확인|정답)\s*:/;

/**
 * The pieces of a practice answer that would give the exercise away if they appeared in its prompt:
 * Japanese fragments of four or more characters containing kana or kanji, English fragments of three or more
 * Latin-letter words. Korean-only fragments are ignored.
 */
export function answerFragments(answer: string, lang: LanguageCourse["lang"]) {
  return answer
    .split(answerFragmentSeparator)
    .map((fragment) => fragment.trim().replace(trailingPunctuation, "").trim())
    .filter((fragment) => (lang === "ja"
      ? fragment.length >= 4 && japaneseScript.test(fragment)
      : (fragment.match(latinWord) ?? []).length >= 3));
}

function findLeakedFragment(answer: string, text: string, lang: LanguageCourse["lang"]) {
  const haystack = text.toLowerCase();
  return answerFragments(answer, lang).find((fragment) => haystack.includes(fragment.toLowerCase()));
}

/**
 * Every text a learner sees on the week page before opening any answer, labelled for error messages.
 * Fragments only cover answers of three or more English words or four or more Japanese characters; a check whose
 * answer is a single word ("forty → 40") still needs a content review against the page.
 */
function visibleWeekTexts(course: LanguageCourse, week: LanguageWeek, owner: LanguageConcept): (readonly [string, string])[] {
  return [
    ["주차 안내", [week.title, week.goal, week.recovery].join(" ")] as const,
    ...week.concepts.flatMap((concept) => [
      [concept === owner ? "설명" : `'${concept.title}' 카드`, concept.explanation] as const,
      ...(concept.check ? [[concept === owner ? "확인 문제" : `'${concept.title}' 확인 문제`, concept.check.prompt] as const] : []),
    ]),
    ...week.examples.map((example) => ["예문", [example.text, example.reading ?? "", example.meaning].join(" ")] as const),
    ...week.vocabulary.map((word) => ["어휘", [word.term, word.reading ?? "", word.meaning].join(" ")] as const),
    ...week.expressions.map((item) => ["표현", [item.phrase, item.reading ?? "", item.meaning, item.usage, item.example, item.exampleReading ?? "", item.exampleMeaning].join(" ")] as const),
    ...week.days.map((day) => [`${day.day}일차 활동`, `${day.title} ${day.task} ${day.output}`] as const),
    ["이번 주 결과물", [week.assignment.prompt, week.assignment.template, week.assignment.example, ...week.assignment.checks].join(" ")] as const,
    ...course.resources.map((resource) => ["공식 자료", `${resource.title} ${resource.guide}`] as const),
  ];
}

function routineMinutes(routine: string) {
  return [...routine.matchAll(/(\d+)분/g)].reduce((sum, match) => sum + Number(match[1]), 0);
}

/** Structural guard; pedagogical and language quality still require human review. */
export function validateLanguageCourses(courses: LanguageCourse[]) {
  if (courses.length !== 2 || new Set(courses.map((course) => course.id)).size !== 2) {
    throw new Error("영어와 일본어 과정이 각각 하나씩 필요합니다.");
  }
  for (const course of courses) {
    if (course.weeks.length !== 24) throw new Error(`${course.id}: 24주 과정이 필요합니다.`);
    if (course.name !== languageLabels[course.id]) throw new Error(`${course.id}: 과정 이름이 언어 표시명과 다릅니다.`);
    if (!Number.isInteger(course.dailyMinutes) || course.dailyMinutes < 10 || course.dailyMinutes > 120 || !course.routine.trim()) {
      throw new Error(`${course.id}: 하루 학습 시간은 10–120분의 정수이고 일과 안내가 필요합니다.`);
    }
    if (routineMinutes(course.routine) !== course.dailyMinutes) {
      throw new Error(`${course.id}: 일과 안내의 분 합계가 하루 학습 시간 ${course.dailyMinutes}분과 다릅니다.`);
    }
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
      if (week.concepts.some((item) => !conceptKinds.includes(item.kind))) {
        throw new Error(`${context}: 개념 카드의 종류가 올바르지 않습니다.`);
      }
      if (!week.concepts.some((item) => item.kind === "grammar") || !week.concepts.some((item) => item.kind === "practice")) {
        throw new Error(`${context}: 문법 설명과 직접 풀어 보는 연습이 각각 하나 이상 필요합니다.`);
      }
      for (const item of week.concepts) {
        if (item.kind === "practice") {
          if (!item.answer?.trim()) throw new Error(`${context}: 연습 '${item.title}'에 확인 답이 필요합니다.`);
          if (item.explanation.includes(item.answer.trim())) throw new Error(`${context}: 연습 '${item.title}'의 설명에 확인 답이 드러나 있습니다.`);
          const leakedInPrompt = findLeakedFragment(item.answer, item.explanation, course.lang);
          if (leakedInPrompt) throw new Error(`${context}: 연습 '${item.title}'의 설명에 확인 답 '${leakedInPrompt}'이 드러나 있습니다.`);
          for (const day of week.days) {
            const leakedInTask = findLeakedFragment(item.answer, day.task, course.lang);
            if (leakedInTask) throw new Error(`${context}: ${day.day}일차 활동에 연습 '${item.title}'의 확인 답 '${leakedInTask}'이 드러나 있습니다.`);
          }
        } else if (item.answer !== undefined) {
          throw new Error(`${context}: 연습이 아닌 개념 '${item.title}'에는 확인 답을 두지 않습니다.`);
        }
        if (item.kind === "foundation" && answerLabel.test(item.explanation)) {
          throw new Error(`${context}: 기초 카드 '${item.title}'의 설명에 정답을 바로 적지 말고 확인 문제로 분리합니다.`);
        }
        if (item.check === undefined) continue;
        if (item.kind !== "foundation") throw new Error(`${context}: 기초 카드가 아닌 '${item.title}'에는 확인 문제를 두지 않습니다.`);
        if (!item.check.prompt.trim() || !item.check.answer.trim()) {
          throw new Error(`${context}: 기초 카드 '${item.title}'의 확인 문제와 답이 필요합니다.`);
        }
        // A foundation check must not be answered anywhere on the page. Practice answers are still only checked against
        // their own prompt and the daily tasks: grammar cards reuse the practice sentence as their worked example, and
        // rewriting those examples is separate content work.
        for (const [where, text] of visibleWeekTexts(course, week, item)) {
          const leaked = text.includes(item.check.answer.trim()) ? item.check.answer.trim() : findLeakedFragment(item.check.answer, text, course.lang);
          if (leaked) throw new Error(`${context}: 기초 카드 '${item.title}'의 ${where}에 확인 답 '${leaked}'이 드러나 있습니다.`);
        }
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
      if (week.days.some((day) => !day.task.startsWith(`${course.dailyMinutes}분`))) {
        throw new Error(`${context}: 매일 활동은 하루 학습 시간 ${course.dailyMinutes}분으로 시작해야 합니다.`);
      }
    });
    if (!course.resources.length || course.resources.some((resource) => !resource.title.trim() || !resource.guide.trim() || new URL(resource.url).protocol !== "https:")) {
      throw new Error(`${course.id}: HTTPS 학습 자료와 읽을 범위가 필요합니다.`);
    }
    for (const resource of course.resources) {
      const valid = resource.weeks.length > 0 && new Set(resource.weeks).size === resource.weeks.length
        && resource.weeks.every((week) => Number.isInteger(week) && week >= 1 && week <= course.weeks.length);
      if (!valid) throw new Error(`${course.id}: 학습 자료 '${resource.title}'의 사용 주차는 1–${course.weeks.length} 사이의 서로 다른 정수여야 합니다.`);
    }
  }
}
