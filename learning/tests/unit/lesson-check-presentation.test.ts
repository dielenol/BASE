import { describe, expect, it } from "vitest";

import {
  getPublicLessonCheckQuestions,
  lessonCheckRegistry,
} from "@learning/lib/content/check-questions";

describe("lesson check presentation", () => {
  it("preserves answer identities without exposing answers or mutating the catalog", () => {
    const original = structuredClone(lessonCheckRegistry);
    for (const [lessonId, questions] of Object.entries(lessonCheckRegistry)) {
      const publicQuestions = getPublicLessonCheckQuestions(lessonId)!;
      expect(getPublicLessonCheckQuestions(lessonId)).toEqual(publicQuestions);
      for (const question of questions) {
        const displayed = publicQuestions.find(
          (item) => item.id === question.id,
        )!;
        expect(Object.keys(displayed).sort()).toEqual([
          "id",
          "options",
          "prompt",
        ]);
        expect(displayed.prompt).toBe(question.prompt);
        expect(
          [...displayed.options].sort((a, b) => a.id.localeCompare(b.id)),
        ).toEqual(question.options);
        expect(
          displayed.options.find(
            (option) => option.id === question.correctOptionId,
          ),
        ).toEqual(
          question.options.find(
            (option) => option.id === question.correctOptionId,
          ),
        );
      }
    }
    expect(lessonCheckRegistry).toEqual(original);
    expect(getPublicLessonCheckQuestions("missing-lesson")).toBeUndefined();
  });

  it("distributes correct positions and prevents passing most lessons by a fixed position", () => {
    const positions = [0, 0, 0];
    const fixedPositionPasses = [0, 0, 0];
    const entries = Object.entries(lessonCheckRegistry);
    for (const [lessonId, questions] of entries) {
      const displayed = getPublicLessonCheckQuestions(lessonId)!;
      const correctPositions = questions.map((question) =>
        displayed
          .find((item) => item.id === question.id)!
          .options.findIndex(
            (option) => option.id === question.correctOptionId,
          ),
      );
      for (const position of correctPositions) positions[position]! += 1;
      for (let position = 0; position < 3; position += 1) {
        if (correctPositions.every((value) => value === position)) {
          fixedPositionPasses[position]! += 1;
        }
      }
    }
    const total = positions.reduce((sum, count) => sum + count, 0);
    for (const count of positions) {
      expect(count).toBeGreaterThanOrEqual(total / 6);
      expect(count).toBeLessThanOrEqual(total / 2);
    }
    for (const count of fixedPositionPasses) {
      expect(count).toBeLessThanOrEqual(entries.length / 4);
    }
  });
});
