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
    // A foundation lesson keeps its own check inside the card; only the week's grammar change stays a practice card.
    expect(japanese.concepts.filter((concept) => concept.kind === "practice").map((concept) => concept.title)).toEqual(["문법 바꾸기"]);
    const japaneseFoundations = japanese.concepts.filter((concept) => concept.kind === "foundation");
    expect(japaneseFoundations.map((concept) => concept.title)).toEqual(["も・と・ね・よ를 짧게 사용하기", "처음 묻는 말과 가족 호칭"]);
    expect(japaneseFoundations.every((concept) => concept.check?.prompt.trim() && concept.check.answer.trim())).toBe(true);
    // Foundation cards never print an answer inline ("확인: A→B", "정답: …"); every card that checks something folds it.
    const foundationCards = languageCourses.flatMap((course) => course.weeks.flatMap((week) => week.concepts.filter((concept) => concept.kind === "foundation")));
    expect(foundationCards.some((concept) => /(?:확인|정답)\s*:/.test(concept.explanation))).toBe(false);
    expect(languageCourses[0].weeks.flatMap((week) => week.concepts).filter((concept) => concept.check)).toHaveLength(37);
    expect(languageCourses[0].weeks[0].concepts.find((concept) => concept.title === "알파벳 A–M · 글자 이름과 모양")?.check).toEqual({
      prompt: "표를 가리고 ① M의 소문자 ② b의 대문자를 쓴다.",
      answer: "M의 소문자 → m / b의 대문자 → B",
    });
    expect(english.days[0].task).toContain("카드 아래 확인 문제를 먼저 풀어 본 뒤 정답을 펼친다");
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
    expect(() => validateLanguageCourses(leaked)).toThrow("japanese 1주: 연습 '문법 바꾸기'의 설명에 확인 답");

    const answeredGrammar = structuredClone(languageCourses);
    answeredGrammar[0].weeks[0].concepts.find((concept) => concept.kind === "grammar")!.answer = "답";
    expect(() => validateLanguageCourses(answeredGrammar)).toThrow("연습이 아닌 개념");

    const inlineAnswer = structuredClone(languageCourses);
    const inlineCard = inlineAnswer[0].weeks[0].concepts.find((concept) => concept.kind === "foundation")!;
    inlineCard.explanation = `${inlineCard.explanation} 확인: M→m.`;
    expect(() => validateLanguageCourses(inlineAnswer)).toThrow("확인 문제로 분리");

    const grammarCheck = structuredClone(languageCourses);
    grammarCheck[0].weeks[0].concepts.find((concept) => concept.kind === "grammar")!.check = { prompt: "문제", answer: "답" };
    expect(() => validateLanguageCourses(grammarCheck)).toThrow("기초 카드가 아닌");

    const emptyCheck = structuredClone(languageCourses);
    emptyCheck[1].weeks[2].concepts.find((concept) => concept.check)!.check!.answer = " ";
    expect(() => validateLanguageCourses(emptyCheck)).toThrow("확인 문제와 답이 필요");

    // The card's explanation sits right above its check, so an answer repeated there is a leak in either language.
    const leakedEnglishCheck = structuredClone(languageCourses);
    const englishCard = leakedEnglishCheck[0].weeks[0].concepts.find((concept) => concept.title === "주어·동사·목적어·보어로 문장 만들기")!;
    englishCard.explanation = `${englishCard.explanation} You are my friend처럼 쓴다.`;
    expect(() => validateLanguageCourses(leakedEnglishCheck)).toThrow("설명에 확인 답 'You are my friend'");
    const dayLeak = structuredClone(languageCourses);
    dayLeak[0].weeks[0].days[0].task = `${dayLeak[0].weeks[0].days[0].task} You are my friend.`;
    expect(() => validateLanguageCourses(dayLeak)).toThrow("1일차 활동에 확인 답 'You are my friend'");
    // Anything else visible that week counts too: another card, an example sentence, the assignment.
    const siblingLeak = structuredClone(languageCourses);
    const grammarCard = siblingLeak[0].weeks[0].concepts.find((concept) => concept.kind === "grammar")!;
    grammarCard.explanation = `${grammarCard.explanation} 예: I like tea.`;
    expect(() => validateLanguageCourses(siblingLeak)).toThrow(`'${grammarCard.title}' 카드에 확인 답 'I like tea'`);
    const exampleLeak = structuredClone(languageCourses);
    exampleLeak[1].weeks[2].examples[0].text = "母も会社員です。";
    expect(() => validateLanguageCourses(exampleLeak)).toThrow("예문에 확인 답 '母も会社員です'");
    const leakedJapaneseCheck = structuredClone(languageCourses);
    const japaneseCard = leakedJapaneseCheck[1].weeks[2].concepts.find((concept) => concept.title === "も・と・ね・よ를 짧게 사용하기")!;
    japaneseCard.check!.prompt = `${japaneseCard.check!.prompt} 예: 母も会社員です`;
    expect(() => validateLanguageCourses(leakedJapaneseCheck)).toThrow("확인 문제에 확인 답 '母も会社員です'");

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
    // A Korean label or gloss next to a form is split off or ignored, so the form itself stays checkable.
    expect(answerFragments("Although it rains, we walk. / 첫 문장 뒤 → However, it is useful.", "en"))
      .toEqual(["Although it rains, we walk", "However, it is useful"]);
    expect(answerFragments("写真を撮ってください(사진을 찍어 주세요)는 요청, 写真を撮ってもいいですか(찍어도 되나요). 예: 話さない↔話しません.", "ja"))
      .toEqual(["写真を撮ってください", "写真を撮ってもいいですか", "話さない", "話しません"]);
    // A comma left at the edge of a split no longer stretches a two-kana word into a checkable fragment.
    expect(answerFragments("あお→あ・お(파랑), いえ→い・え(집).", "ja")).toEqual([]);
    // "A 또는 B" lists two accepted forms; each one is checked.
    expect(answerFragments("불을 꺼 주세요 → Please turn off the light 또는 Please turn the light off", "en"))
      .toEqual(["Please turn off the light", "Please turn the light off"]);
  });

  it("catches one leaked answer fragment in a prompt or a day task for both languages", () => {
    const englishPrompt = structuredClone(languageCourses);
    const englishPractice = englishPrompt[0].weeks[0].concepts.find((concept) => concept.title === "문법 변형 연습")!;
    englishPractice.explanation = `${englishPractice.explanation} 예: i AM not a teacher.`;
    expect(() => validateLanguageCourses(englishPrompt)).toThrow("english 1주: 연습 '문법 변형 연습'의 설명에 확인 답 'I am not a teacher'이 드러나 있습니다.");

    const englishTask = structuredClone(languageCourses);
    englishTask[0].weeks[0].days[1].task += " You are not a teacher를 소리 내어 읽는다.";
    expect(() => validateLanguageCourses(englishTask)).toThrow("english 1주: 연습 '문법 변형 연습'의 2일차 활동에 확인 답 'You are not a teacher'이 드러나 있습니다.");

    const japanesePrompt = structuredClone(languageCourses);
    const japanesePractice = japanesePrompt[1].weeks[2].concepts.find((concept) => concept.title === "문법 바꾸기")!;
    japanesePractice.explanation = `${japanesePractice.explanation} 부정은 先生ではありません입니다.`;
    expect(() => validateLanguageCourses(japanesePrompt)).toThrow("japanese 3주: 연습 '문법 바꾸기'의 설명에 확인 답 '先生ではありません'이 드러나 있습니다.");

    const japaneseTask = structuredClone(languageCourses);
    japaneseTask[1].weeks[2].days[0].task += " 先生ですか를 읽습니다.";
    expect(() => validateLanguageCourses(japaneseTask)).toThrow("japanese 3주: 연습 '문법 바꾸기'의 1일차 활동에 확인 답 '先生ですか'이 드러나 있습니다.");

    // A Korean gloss or a short form may name the source without being treated as a leak.
    const glossOnly = structuredClone(languageCourses);
    glossOnly[1].weeks[2].days[0].task += " 선생님인가요라는 질문과 先生です를 비교합니다.";
    expect(() => validateLanguageCourses(glossOnly)).not.toThrow();
  });

  it("rejects a practice answer that a worked example, a sample sentence or the assignment already shows", () => {
    // A grammar card must model the rule with a different sentence from the one the practice asks for.
    const workedExample = structuredClone(languageCourses);
    const grammarFocus = workedExample[0].weeks[0].concepts.find((concept) => concept.title.startsWith("문법 초점"))!;
    grammarFocus.explanation = `${grammarFocus.explanation} 예: You are not a teacher.`;
    expect(() => validateLanguageCourses(workedExample)).toThrow(`english 1주: 연습 '문법 변형 연습'의 '${grammarFocus.title}' 카드에 확인 답 'You are not a teacher'이 드러나 있습니다.`);

    const sampleSentence = structuredClone(languageCourses);
    sampleSentence[1].weeks[2].examples[0].text = "先生ですか。";
    expect(() => validateLanguageCourses(sampleSentence)).toThrow("japanese 3주: 연습 '문법 바꾸기'의 예문에 확인 답 '先生ですか'이 드러나 있습니다.");

    const assignment = structuredClone(languageCourses);
    assignment[0].weeks[22].assignment.example += " Look them up.";
    expect(() => validateLanguageCourses(assignment)).toThrow("english 23주: 연습 '문법 변형 연습'의 이번 주 결과물에 확인 답 'Look them up'이 드러나 있습니다.");

    const recovery = structuredClone(languageCourses);
    recovery[0].weeks[0].recovery += " You are not a teacher를 다시 쓴다.";
    expect(() => validateLanguageCourses(recovery)).toThrow("english 1주: 연습 '문법 변형 연습'의 주차 안내에 확인 답 'You are not a teacher'이 드러나 있습니다.");

    const expression = structuredClone(languageCourses);
    expression[1].weeks[2].expressions[0].example = "先生ですか。";
    expect(() => validateLanguageCourses(expression)).toThrow("japanese 3주: 연습 '문법 바꾸기'의 표현에 확인 답 '先生ですか'이 드러나 있습니다.");
  });

  it("treats a contraction, a dropped that or different punctuation as the same English answer", () => {
    const contracted = structuredClone(languageCourses);
    contracted[0].weeks[0].examples[0].text = "You aren't a teacher.";
    expect(() => validateLanguageCourses(contracted)).toThrow("english 1주: 연습 '문법 변형 연습'의 예문에 확인 답 'You are not a teacher'이 드러나 있습니다.");

    const withoutThat = structuredClone(languageCourses);
    withoutThat[0].weeks[17].examples[0].text = "The email says the meeting is online!";
    expect(() => validateLanguageCourses(withoutThat)).toThrow("english 18주: 연습 '문법 변형 연습'의 예문에 확인 답 'The email says that the meeting is online'이 드러나 있습니다.");

    // Korean between two English pieces keeps them apart, so a prompt that names parts of a sentence is not a leak.
    const splitByKorean = structuredClone(languageCourses);
    splitByKorean[0].weeks[0].days[0].task += " I am not을 먼저 쓰고 a teacher를 붙인다.";
    expect(() => validateLanguageCourses(splitByKorean)).not.toThrow();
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
