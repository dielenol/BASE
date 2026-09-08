import { describe, expect, it } from "vitest";
import {
  assignmentSpecSchema,
  lessonMetaSchema,
  submissionInputSchema,
  validateSubmissionInput,
} from "./domain-schemas";
import {
  lessonFixture,
  assignmentFixture,
  submissionFixture,
} from "./fixtures";
import * as productSchemas from "../../src/lib/content/schemas";

describe("세 실제 도메인 경계", () => {
  it.each([
    [
      "lesson",
      lessonMetaSchema,
      productSchemas.lessonMetaSchema,
      lessonFixture,
    ],
    [
      "assignment",
      assignmentSpecSchema,
      productSchemas.assignmentSpecSchema,
      assignmentFixture,
    ],
    [
      "submission",
      submissionInputSchema,
      productSchemas.submissionInputSchema,
      submissionFixture,
    ],
  ] as const)(
    "%s의 정상 입력과 모든 필수 필드 누락을 검사한다",
    (_name, schema, productSchema, fixture) => {
      expect(schema.parse(fixture)).toEqual(productSchema.parse(fixture));
      for (const field of Object.keys(fixture)) {
        const missing = { ...fixture } as Record<string, unknown>;
        delete missing[field];
        expect(schema.safeParse(missing).success, `missing ${field}`).toBe(
          false,
        );
        expect(
          productSchema.safeParse(missing).success,
          `product missing ${field}`,
        ).toBe(false);
      }
      if (_name === "lesson") {
        for (const field of ["title", "url"] as const) {
          const resource: Record<string, unknown> = {
            ...lessonFixture.resources[0],
          };
          delete resource[field];
          const missing = { ...lessonFixture, resources: [resource] };
          expect(
            lessonMetaSchema.safeParse(missing).success,
            `missing resources[0].${field}`,
          ).toBe(false);
          expect(
            productSchemas.lessonMetaSchema.safeParse(missing).success,
            `product missing resources[0].${field}`,
          ).toBe(false);
        }
      }
      expect(schema.safeParse({ ...fixture, hidden: true }).success).toBe(
        false,
      );
    },
  );
  it("값 경계와 URL 정책을 검사하고 빈 선택 링크를 구분한다", () => {
    expect(
      lessonMetaSchema.safeParse({ ...lessonFixture, outcomes: ["하나"] })
        .success,
    ).toBe(false);
    expect(
      assignmentSpecSchema.safeParse({
        ...assignmentFixture,
        estimatedMinutes: 481,
      }).success,
    ).toBe(false);
    expect(
      submissionInputSchema.safeParse({
        ...submissionFixture,
        commitUrl: "https://example.com/repo/commit/abcdef1",
      }).success,
    ).toBe(false);
    expect(
      submissionInputSchema.safeParse({
        ...submissionFixture,
        repositoryUrl: "",
        commitUrl: "",
      }).success,
    ).toBe(true);
    expect(
      submissionInputSchema.safeParse({
        ...submissionFixture,
        implementationSummary: "짧음",
      }).success,
    ).toBe(false);
  });
  it("사용자 입력 오류 메시지를 UI로 전달한다", () => {
    const result = validateSubmissionInput({});
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.messages.length).toBe(10);
  });
});
