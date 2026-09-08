import { describe, expect, it } from "vitest";

import {
  getCodingTestUnitStatus,
  getNextCodingTestProblem,
  isCodingTestReviewDue,
  toCodingTestAttemptMap,
} from "@learning/lib/coding-tests/progress";
import { codingTestAttemptInputSchema } from "@learning/lib/coding-tests/schemas";
import { validateCodingTestEntries } from "@learning/lib/coding-tests/validation";
import { getCodingTestReviewSchedule } from "@learning/lib/db/coding-test-mutations";

function makeProblem(id: string, slug: string) {
  return {
    id,
    slug,
    title: `문제 ${slug}`,
    summary: "검증용 코딩 테스트 문제의 충분한 길이 요약입니다.",
    difficulty: "foundation",
    estimatedMinutes: 30,
    functionSignature: "function solve(values: number[]): number",
    prompt:
      "입력 배열을 규칙에 맞게 처리해 정답을 반환하고 경계 조건과 복잡도를 함께 설명하세요.",
    constraints: ["0 <= values.length <= 100", "모든 값은 정수"],
    examples: [
      { input: "[1, 2]", output: "3", explanation: "두 값을 처리합니다." },
    ],
    edgeCases: ["빈 배열", "원소 한 개"],
    acceptanceCriteria: ["정답을 반환한다", "복잡도를 설명한다"],
    hints: [
      "입력을 관찰하세요.",
      "한 번 순회해 보세요.",
      "누적 상태를 갱신하세요.",
    ],
    reflectionQuestions: ["어떤 경계 조건을 먼저 확인했나요?"],
  };
}

function makeUnit(
  id: string,
  slug: string,
  order: number,
  prerequisites: string[] = [],
) {
  return {
    metadata: {
      id,
      slug,
      order,
      title: `단원 ${order}`,
      summary: "검증용 코딩 테스트 개념 단원의 충분한 길이 요약입니다.",
      estimatedMinutes: 120,
      recommendedWeeks: [2],
      prerequisites,
      relatedLessonIds: ["lesson-known"],
      outcomes: ["복잡도를 설명한다", "경계값을 테스트한다"],
      tags: ["test"],
      resources: [{ title: "공식 자료", url: "https://example.com/docs" }],
    },
    problems: [
      makeProblem(`coding-problem-${slug}-one`, `${slug}-one`),
      makeProblem(`coding-problem-${slug}-two`, `${slug}-two`),
    ],
  };
}

describe("coding-test content contracts", () => {
  it("validates two linked units and their lesson references", () => {
    const entries = [
      makeUnit("coding-unit-first", "first", 1),
      makeUnit("coding-unit-second", "second", 2, ["coding-unit-first"]),
    ];

    expect(
      validateCodingTestEntries(entries, new Set(["lesson-known"])),
    ).toHaveLength(2);
  });

  it("rejects a missing related lesson and duplicate problem id", () => {
    const first = makeUnit("coding-unit-first", "first", 1);
    const second = makeUnit("coding-unit-second", "second", 2);
    second.problems[0]!.id = first.problems[0]!.id;

    expect(() =>
      validateCodingTestEntries([first], new Set(["lesson-other"])),
    ).toThrow("관련 lesson");
    expect(() =>
      validateCodingTestEntries([first, second], new Set(["lesson-known"])),
    ).toThrow("중복 coding test problem id");
  });

  it("rejects cyclic prerequisites", () => {
    expect(() =>
      validateCodingTestEntries([
        makeUnit("coding-unit-first", "first", 1, ["coding-unit-second"]),
        makeUnit("coding-unit-second", "second", 2, ["coding-unit-first"]),
      ]),
    ).toThrow("순환 참조");
  });

  it("requires consecutive unit order", () => {
    expect(() =>
      validateCodingTestEntries([
        makeUnit("coding-unit-first", "first", 1),
        makeUnit("coding-unit-third", "third", 3),
      ]),
    ).toThrow("1부터 연속");
  });

  it("requires HTTPS evidence URLs and Big O notation", () => {
    const baseInput = {
      problemId: "coding-problem-example",
      idempotencyKey: "f8a699cd-f7b5-4bd2-9c65-9f5908fab612",
      result: "solved",
      language: "typescript",
      durationMinutes: 40,
      solutionUrl: "https://github.com/example/solution",
      approach: "한 번 순회하면서 현재 최선 값을 갱신하는 방식으로 해결합니다.",
      timeComplexity: "O(n)",
      spaceComplexity: "O(1)",
      testEvidence:
        "빈 배열과 동률 입력을 포함한 단위 테스트를 실행해 통과했습니다.",
      reflection:
        "동률 조건을 코드보다 테스트에 먼저 명시하는 습관이 필요합니다.",
    };

    expect(codingTestAttemptInputSchema.safeParse(baseInput).success).toBe(
      true,
    );
    expect(
      codingTestAttemptInputSchema.safeParse({
        ...baseInput,
        solutionUrl: "http://example.com/solution",
      }).success,
    ).toBe(false);
    expect(
      codingTestAttemptInputSchema.safeParse({
        ...baseInput,
        timeComplexity: "linear",
      }).success,
    ).toBe(false);
  });
});

describe("coding-test progress and review", () => {
  const now = new Date("2026-08-11T00:00:00.000Z");

  it("advances solved reviews through 3, 7, 14, and 30 days", () => {
    const schedules = [0, 1, 2, 8].map((solvedCount) =>
      getCodingTestReviewSchedule("solved", solvedCount, now),
    );

    expect(schedules.map((schedule) => schedule.reviewStage)).toEqual([
      0, 1, 2, 3,
    ]);
    expect(
      schedules.map(
        (schedule) =>
          (schedule.reviewDueAt.getTime() - now.getTime()) /
          (24 * 60 * 60 * 1000),
      ),
    ).toEqual([3, 7, 14, 30]);
    expect(
      getCodingTestReviewSchedule("review_needed", 5, now).reviewDueAt,
    ).toEqual(new Date("2026-08-12T00:00:00.000Z"));
  });

  it("prioritizes a due review before an unsolved problem", () => {
    const problems = [{ id: "due" }, { id: "new" }];
    const attemptMap = toCodingTestAttemptMap([
      {
        problemId: "due",
        result: "solved",
        reviewDueAt: new Date("2026-08-10T00:00:00.000Z"),
      },
    ]);

    expect(isCodingTestReviewDue(attemptMap.get("due"), now)).toBe(true);
    expect(getNextCodingTestProblem(problems, attemptMap, now)?.id).toBe("due");
    expect(getCodingTestUnitStatus(["due", "new"], attemptMap)).toBe(
      "in_progress",
    );
  });
});
