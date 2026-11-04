import { describe, expect, it } from "vitest";

import { languageLabels } from "@learning/lib/languages/lesson-id";
import { getLanguageCourse, getLanguageWeek, languageCourses } from "@learning/lib/languages/registry";
import { answerFragments, validateLanguageCourses } from "@learning/lib/languages/validation";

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

  it("requires Japanese word readings and distinguishes duplicate entries from later review", () => {
    const missingReading = structuredClone(languageCourses);
    delete missingReading[1].weeks[0].vocabulary[0].reading;
    expect(() => validateLanguageCourses(missingReading)).toThrow("일본어 어휘에 읽기");

    const duplicate = structuredClone(languageCourses);
    const word = duplicate[0].weeks[0].vocabulary[0];
    duplicate[0].weeks[0].vocabulary.push({ ...word, term: ` ${word.term.toUpperCase()} ` });
    expect(() => validateLanguageCourses(duplicate)).toThrow("표제어가 중복");

    const review = structuredClone(languageCourses);
    review[0].weeks[1].vocabulary = structuredClone(review[0].weeks[0].vocabulary);
    expect(() => validateLanguageCourses(review)).not.toThrow();
  });

  it("classifies every concept and keeps practice answers out of the visible explanation", () => {
    for (const course of languageCourses) {
      expect(course.name).toBe(languageLabels[course.id]);
      expect(course.dailyMinutes).toBe(course.id === "english" ? 35 : 40);
      expect(course.routine).toContain("5분");
      for (const week of course.weeks) {
        const kinds = new Set(week.concepts.map((concept) => concept.kind));
        expect(kinds.has("grammar")).toBe(true);
        expect(kinds.has("practice")).toBe(true);
        expect(kinds.has("method")).toBe(true);
        for (const concept of week.concepts) {
          if (concept.kind === "practice") {
            expect(concept.answer?.trim()).toBeTruthy();
            expect(concept.explanation).not.toContain(concept.answer);
          } else {
            expect(concept.answer).toBeUndefined();
          }
        }
      }
      for (const resource of course.resources) {
        expect(resource.weeks.length).toBeGreaterThan(0);
        expect(resource.weeks.every((week) => course.weeks.some((entry) => entry.week === week))).toBe(true);
      }
    }
    const english = languageCourses[0].weeks[0];
    expect(english.concepts.find((concept) => concept.title === "문법 변형 연습")?.answer).toContain("I am not a teacher");
    expect(english.days[3].task).toContain("'문법 변형 연습'의 정답을 펼쳐");
    expect(english.days[1].task).toContain("듣기 버튼");
    expect(english.days.every((day) => day.task.startsWith("35분: 누적 복습 5분"))).toBe(true);
    expect(languageCourses[1].weeks[0].days.every((day) => day.task.startsWith("40분 안팎: 오류·간격 복습 5분 → 어휘 회상 10분 → 활동 20분"))).toBe(true);
    const japanese = languageCourses[1].weeks[2];
    expect(japanese.concepts.filter((concept) => concept.kind === "practice").map((concept) => concept.title)).toEqual([
      "も・と・ね・よ를 짧게 사용하기 · 직접 해보기와 확인", "처음 묻는 말과 가족 호칭 · 직접 해보기와 확인", "문법 바꾸기",
    ]);
    expect(japanese.concepts.filter((concept) => concept.kind === "foundation")).toHaveLength(2);
    expect(japanese.days[3].task).toContain("'문법 바꾸기'의 확인 답을 펼쳐");
  });

  it("rejects practice cards without answers, leaked answers, bad resource weeks and daily minutes", () => {
    const missingAnswer = structuredClone(languageCourses);
    const practice = missingAnswer[0].weeks[0].concepts.find((concept) => concept.kind === "practice")!;
    delete practice.answer;
    expect(() => validateLanguageCourses(missingAnswer)).toThrow("확인 답이 필요");

    const leaked = structuredClone(languageCourses);
    const leakedPractice = leaked[1].weeks[0].concepts.find((concept) => concept.kind === "practice")!;
    leakedPractice.explanation = `${leakedPractice.explanation} ${leakedPractice.answer}`;
    expect(() => validateLanguageCourses(leaked)).toThrow("확인 답이 드러나");

    const answeredGrammar = structuredClone(languageCourses);
    answeredGrammar[0].weeks[0].concepts.find((concept) => concept.kind === "grammar")!.answer = "답";
    expect(() => validateLanguageCourses(answeredGrammar)).toThrow("연습이 아닌 개념");

    const noPractice = structuredClone(languageCourses);
    noPractice[0].weeks[0].concepts = noPractice[0].weeks[0].concepts.filter((concept) => concept.kind !== "practice");
    expect(() => validateLanguageCourses(noPractice)).toThrow("직접 풀어 보는 연습");

    const badKind = structuredClone(languageCourses);
    (badKind[0].weeks[0].concepts[0] as { kind: string }).kind = "quiz";
    expect(() => validateLanguageCourses(badKind)).toThrow("종류가 올바르지");

    for (const weeks of [[], [0], [25], [1, 1], [1.5]]) {
      const badResource = structuredClone(languageCourses);
      badResource[0].resources[0].weeks = weeks;
      expect(() => validateLanguageCourses(badResource)).toThrow("사용 주차");
    }

    for (const dailyMinutes of [0, 9, 121, 35.5]) {
      const badMinutes = structuredClone(languageCourses);
      badMinutes[1].dailyMinutes = dailyMinutes;
      expect(() => validateLanguageCourses(badMinutes)).toThrow("하루 학습 시간");
    }
    const noRoutine = structuredClone(languageCourses);
    noRoutine[0].routine = " ";
    expect(() => validateLanguageCourses(noRoutine)).toThrow("일과 안내");

    const renamed = structuredClone(languageCourses);
    renamed[0].name = "English";
    expect(() => validateLanguageCourses(renamed)).toThrow("언어 표시명");
  });

  it("splits practice answers into target-language fragments and ignores Korean-only pieces", () => {
    expect(answerFragments("I am not a teacher. / You are not a teacher. 뒤에 not을 둔다.", "en"))
      .toEqual(["I am not a teacher", "You are not a teacher"]);
    expect(answerFragments("학생입니다→学生ですか(학생인가요)→学生ではありません(학생이 아닙니다).", "ja"))
      .toEqual(["学生ですか", "学生ではありません"]);
    expect(answerFragments("読んだ↔読みました(읽었다/읽었습니다). よく(자주).", "ja")).toEqual(["読みました"]);
    expect(answerFragments("Look it up. / For example, it works.", "en")).toEqual(["Look it up", "For example, it works"]);
  });

  it("catches one leaked answer fragment in a prompt or a day task for both languages", () => {
    const englishPrompt = structuredClone(languageCourses);
    const englishPractice = englishPrompt[0].weeks[0].concepts.find((concept) => concept.title === "문법 변형 연습")!;
    englishPractice.explanation = `${englishPractice.explanation} 예: i AM not a teacher.`;
    expect(() => validateLanguageCourses(englishPrompt)).toThrow("english 1주: 연습 '문법 변형 연습'의 설명에 확인 답 'I am not a teacher'이 드러나 있습니다.");

    const englishTask = structuredClone(languageCourses);
    englishTask[0].weeks[0].days[1].task += " You are not a teacher를 소리 내어 읽는다.";
    expect(() => validateLanguageCourses(englishTask)).toThrow("english 1주: 2일차 활동에 연습 '문법 변형 연습'의 확인 답 'You are not a teacher'이 드러나 있습니다.");

    const japanesePrompt = structuredClone(languageCourses);
    const japanesePractice = japanesePrompt[1].weeks[2].concepts.find((concept) => concept.title === "문법 바꾸기")!;
    japanesePractice.explanation = `${japanesePractice.explanation} 부정은 学生ではありません입니다.`;
    expect(() => validateLanguageCourses(japanesePrompt)).toThrow("japanese 3주: 연습 '문법 바꾸기'의 설명에 확인 답 '学生ではありません'이 드러나 있습니다.");

    const japaneseTask = structuredClone(languageCourses);
    japaneseTask[1].weeks[2].days[0].task += " 学生ですか를 읽습니다.";
    expect(() => validateLanguageCourses(japaneseTask)).toThrow("japanese 3주: 1일차 활동에 연습 '문법 바꾸기'의 확인 답 '学生ですか'이 드러나 있습니다.");

    // A Korean gloss or a short form may name the source without being treated as a leak.
    const glossOnly = structuredClone(languageCourses);
    glossOnly[1].weeks[2].days[0].task += " 학생인가요라는 질문과 学生です를 비교합니다.";
    expect(() => validateLanguageCourses(glossOnly)).not.toThrow();
  });

  it("keeps the routine minutes and the day-task prefix tied to dailyMinutes", () => {
    const shortRoutine = structuredClone(languageCourses);
    shortRoutine[0].routine = "누적 복습 5분 → 활동 20분";
    expect(() => validateLanguageCourses(shortRoutine)).toThrow("일과 안내의 분 합계가 하루 학습 시간 35분과 다릅니다");

    const changedMinutes = structuredClone(languageCourses);
    changedMinutes[1].dailyMinutes = 45;
    expect(() => validateLanguageCourses(changedMinutes)).toThrow("일과 안내의 분 합계가 하루 학습 시간 45분과 다릅니다");

    const driftedTask = structuredClone(languageCourses);
    driftedTask[1].weeks[4].days[2].task = driftedTask[1].weeks[4].days[2].task.replace("40분 안팎", "45분 안팎");
    expect(() => validateLanguageCourses(driftedTask)).toThrow("japanese 5주: 매일 활동은 하루 학습 시간 40분으로 시작해야 합니다.");
  });
});
