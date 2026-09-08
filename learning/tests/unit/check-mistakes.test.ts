import { describe, expect, it } from "vitest";

import {
  summarizeCheckMistakes,
  summarizeTrackWeakness,
  type CheckQuestionRef,
} from "@learning/lib/domain/check-mistakes";

const questions: CheckQuestionRef[] = [
  {
    id: "q-web-1",
    lessonId: "lesson-web",
    prompt: "요청 경계 문항",
    correctOptionId: "a",
  },
  {
    id: "q-web-2",
    lessonId: "lesson-web",
    prompt: "캐시 문항",
    correctOptionId: "b",
  },
  {
    id: "q-js-1",
    lessonId: "lesson-js",
    prompt: "이벤트 루프 문항",
    correctOptionId: "c",
  },
];

const correctOption = new Map(
  questions.map((entry) => [entry.id, entry.correctOptionId]),
);

/** 저장 당시 점수를 현재 정답 기준으로 계산해 넣는다(= 정의가 바뀌지 않은 기록). */
function attempt(
  lessonId: string,
  answers: Record<string, string>,
  day: number,
  score?: number,
) {
  const entries = Object.entries(answers);
  const correctCount = entries.filter(
    ([questionId, optionId]) => correctOption.get(questionId) === optionId,
  ).length;

  return {
    lessonId,
    answers,
    score: score ?? Math.round((correctCount / entries.length) * 100),
    createdAt: new Date(`2026-03-${String(day).padStart(2, "0")}T00:00:00Z`),
  };
}

describe("cumulative check mistakes", () => {
  it("omits questions that were never answered wrong", () => {
    const stats = summarizeCheckMistakes(
      [attempt("lesson-web", { "q-web-1": "a", "q-web-2": "b" }, 1)],
      questions,
    );

    expect(stats).toEqual([]);
  });

  it("counts wrong answers and marks whether the latest attempt still missed", () => {
    const stats = summarizeCheckMistakes(
      [
        attempt("lesson-web", { "q-web-1": "b", "q-web-2": "a" }, 1),
        attempt("lesson-web", { "q-web-1": "a", "q-web-2": "c" }, 3),
      ],
      questions,
    );
    const byId = new Map(stats.map((stat) => [stat.questionId, stat]));

    expect(byId.get("q-web-1")).toMatchObject({
      attemptCount: 2,
      wrongCount: 1,
      missedOnLatest: false,
    });
    expect(byId.get("q-web-2")).toMatchObject({
      attemptCount: 2,
      wrongCount: 2,
      missedOnLatest: true,
    });
  });

  it("ranks still-missed questions above ones already recovered", () => {
    const stats = summarizeCheckMistakes(
      [
        // q-web-1 은 세 번 틀렸지만 마지막에 맞혔다.
        attempt("lesson-web", { "q-web-1": "b" }, 1),
        attempt("lesson-web", { "q-web-1": "b" }, 2),
        attempt("lesson-web", { "q-web-1": "b" }, 3),
        attempt("lesson-web", { "q-web-1": "a" }, 4),
        // q-js-1 은 한 번 틀렸고 아직 못 맞혔다.
        attempt("lesson-js", { "q-js-1": "a" }, 5),
      ],
      questions,
    );

    expect(stats[0]?.questionId).toBe("q-js-1");
    expect(stats[0]?.missedOnLatest).toBe(true);
    expect(stats[1]?.questionId).toBe("q-web-1");
  });

  it("ignores answers whose question no longer exists or belongs to another lesson", () => {
    const stats = summarizeCheckMistakes(
      [
        attempt("lesson-web", { "q-removed": "z" }, 1),
        // 같은 문항 id를 다른 lesson 기록에서 보내도 섞이지 않는다.
        attempt("lesson-js", { "q-web-1": "b" }, 2),
      ],
      questions,
    );

    expect(stats).toEqual([]);
  });

  it("drops attempts whose stored score disagrees with the current answer key", () => {
    // 저장 당시에는 만점이었지만 지금 정답 기준으로는 둘 다 오답인 기록.
    // 문항 정의가 바뀐 것이므로 오답으로 뒤집지 않고 통째로 제외한다.
    const stale = {
      lessonId: "lesson-web",
      answers: { "q-web-1": "b", "q-web-2": "a" },
      score: 100,
      createdAt: new Date("2026-03-01T00:00:00Z"),
    };

    expect(summarizeCheckMistakes([stale], questions)).toEqual([]);

    // 같은 답이라도 점수가 실제와 맞으면 정상 집계한다.
    const consistent = { ...stale, score: 0 };
    expect(
      summarizeCheckMistakes([consistent], questions).map(
        (stat) => stat.questionId,
      ),
    ).toEqual(["q-web-1", "q-web-2"]);
  });

  it("uses the newest attempt for the latest flag regardless of input order", () => {
    const stats = summarizeCheckMistakes(
      [
        attempt("lesson-js", { "q-js-1": "c" }, 9),
        attempt("lesson-js", { "q-js-1": "a" }, 2),
      ],
      questions,
    );

    expect(stats[0]).toMatchObject({
      questionId: "q-js-1",
      wrongCount: 1,
      missedOnLatest: false,
    });
  });
});

describe("track weakness", () => {
  it("groups mistakes by lesson track and sorts unresolved first", () => {
    const stats = summarizeCheckMistakes(
      [
        attempt("lesson-web", { "q-web-1": "b", "q-web-2": "a" }, 1),
        attempt("lesson-web", { "q-web-1": "b", "q-web-2": "b" }, 2),
        attempt("lesson-js", { "q-js-1": "a" }, 3),
        attempt("lesson-js", { "q-js-1": "c" }, 4),
      ],
      questions,
    );
    const tracks = summarizeTrackWeakness(
      stats,
      new Map([
        ["lesson-web", "web"],
        ["lesson-js", "javascript"],
      ]),
    );

    expect(tracks[0]).toEqual({
      track: "web",
      wrongCount: 3,
      questionCount: 2,
      unresolvedCount: 1,
    });
    expect(tracks[1]).toMatchObject({
      track: "javascript",
      unresolvedCount: 0,
    });
  });

  it("skips lessons that have no track mapping instead of throwing", () => {
    const stats = summarizeCheckMistakes(
      [attempt("lesson-web", { "q-web-1": "b" }, 1)],
      questions,
    );

    expect(summarizeTrackWeakness(stats, new Map())).toEqual([]);
  });
});
