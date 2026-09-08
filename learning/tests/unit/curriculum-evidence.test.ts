import { describe, expect, it } from "vitest";

import {
  competencyEvidenceInputSchema,
  createEvidenceFingerprint,
  curriculumConditionActivationInputSchema,
  parseOptionalEvidenceHttpUrl,
  validateConditionActivationTarget,
  validateConfirmedDepthCriteria,
  validateEvidenceSubmissionTarget,
} from "@learning/lib/curricula/evidence";
import {
  competencyDefinitionById,
  competencyDefinitions,
} from "@learning/lib/curricula/competencies";
import { getCurriculumDefinition } from "@learning/lib/curricula/definitions";

describe("curriculum evidence boundary", () => {
  it("accepts only normalized HTTP(S) evidence URLs", () => {
    expect(parseOptionalEvidenceHttpUrl("")).toBeNull();
    expect(parseOptionalEvidenceHttpUrl("https://example.com/proof?q=1")).toBe(
      "https://example.com/proof?q=1",
    );
    expect(() => parseOptionalEvidenceHttpUrl("javascript:alert(1)")).toThrow(
      "HTTP(S)",
    );
    expect(() => parseOptionalEvidenceHttpUrl("not a url")).toThrow(
      "올바른 URL",
    );
    expect(() =>
      parseOptionalEvidenceHttpUrl(`https://example.com/${"a".repeat(2049)}`),
    ).toThrow("2,048자");
  });

  it("normalizes whitespace for duplicate-attempt fingerprints", () => {
    const first = createEvidenceFingerprint(
      "실행 결과와  검증을\n기록했습니다.",
      "https://example.com/proof",
    );
    const duplicate = createEvidenceFingerprint(
      " 실행 결과와 검증을 기록했습니다. ",
      "https://example.com/proof",
    );
    const differentAttempt = createEvidenceFingerprint(
      "두 번째 실행에서 다른 실패와 회고를 기록했습니다.",
      "https://example.com/proof",
    );

    expect(first).toHaveLength(64);
    expect(duplicate).toBe(first);
    expect(differentAttempt).not.toBe(first);
  });

  it("rejects invalid routes, stale criteria, and ineligible competencies", () => {
    const fallback = getCurriculumDefinition("invalid-route");
    const eligible = competencyDefinitionById.get(
      "competency-target-jd-matrix",
    );

    expect(() =>
      validateEvidenceSubmissionTarget({
        requestedCurriculumId: "invalid-route",
        requestedCriteriaVersion: eligible!.criteriaVersion,
        curriculum: fallback,
        competency: eligible,
      }),
    ).toThrow("커리큘럼을 찾을 수 없습니다");

    expect(() =>
      validateEvidenceSubmissionTarget({
        requestedCurriculumId: fallback.id,
        requestedCriteriaVersion: eligible!.criteriaVersion + 1,
        curriculum: fallback,
        competency: eligible,
      }),
    ).toThrow("평가 기준이 변경");

    expect(() =>
      validateEvidenceSubmissionTarget({
        requestedCurriculumId: fallback.id,
        requestedCriteriaVersion: 1,
        curriculum: fallback,
        competency: competencyDefinitionById.get("competency-complexity"),
      }),
    ).toThrow("증거를 제출할 수 없습니다");
  });

  it("accepts an active current criterion in the requested route", () => {
    const curriculum = getCurriculumDefinition("frontend-career");
    const competency = competencyDefinitionById.get(
      "competency-target-jd-matrix",
    );

    expect(
      validateEvidenceSubmissionTarget({
        requestedCurriculumId: curriculum.id,
        requestedCriteriaVersion: competency!.criteriaVersion,
        curriculum,
        competency,
      }),
    ).toBe(competency);
  });

  it("accepts activation only for a known conditional route requirement", () => {
    const curriculum = getCurriculumDefinition("frontend-career");
    const conditionalRequirementId = "requirement-fe-offer-reference";

    expect(
      curriculumConditionActivationInputSchema.parse({
        curriculumId: curriculum.id,
        requirementId: conditionalRequirementId,
        desiredActive: "true",
      }),
    ).toEqual({
      curriculumId: curriculum.id,
      requirementId: conditionalRequirementId,
      desiredActive: true,
    });
    expect(
      curriculumConditionActivationInputSchema.safeParse({
        curriculumId: curriculum.id,
        requirementId: conditionalRequirementId,
        desiredActive: "on",
      }).success,
    ).toBe(false);

    expect(
      validateConditionActivationTarget({
        requestedCurriculumId: curriculum.id,
        requirementId: conditionalRequirementId,
        curriculum,
      }).importance,
    ).toBe("conditional");
    expect(() =>
      validateConditionActivationTarget({
        requestedCurriculumId: curriculum.id,
        requirementId: "requirement-fe-target-jd-matrix",
        curriculum,
      }),
    ).toThrow("조건부 항목만");
    expect(() =>
      validateConditionActivationTarget({
        requestedCurriculumId: curriculum.id,
        requirementId: "requirement-fe-does-not-exist",
        curriculum,
      }),
    ).toThrow("항목을 찾을 수 없습니다");
    expect(() =>
      validateConditionActivationTarget({
        requestedCurriculumId: "invalid-route",
        requirementId: conditionalRequirementId,
        curriculum,
      }),
    ).toThrow("커리큘럼을 찾을 수 없습니다");
  });

  it("rejects conditional evidence until that owner activates the requirement", () => {
    const curriculum = getCurriculumDefinition("frontend-career");
    const competency = competencyDefinitionById.get(
      "competency-offer-reference",
    );
    const requirementId = "requirement-fe-offer-reference";
    const submission = {
      requestedCurriculumId: curriculum.id,
      requestedCriteriaVersion: competency!.criteriaVersion,
      curriculum,
      competency,
    };

    expect(() =>
      validateEvidenceSubmissionTarget({
        ...submission,
        activeConditionalRequirementIds: new Set(),
      }),
    ).toThrow("먼저 활성화");
    expect(
      validateEvidenceSubmissionTarget({
        ...submission,
        activeConditionalRequirementIds: new Set([requirementId]),
      }),
    ).toBe(competency);
  });

  it("validates evidence length and depth before persistence", () => {
    const valid = {
      curriculumId: "frontend-career",
      competencyId: competencyDefinitions[0]!.id,
      criteriaVersion: 1,
      demonstratedDepth: 3,
      evidenceSummary:
        "구현한 결과와 테스트 방법, 관찰한 실패와 남은 위험을 기록했습니다.",
      evidenceUrl: "",
      rubricConfirmed: true,
      depthCriteria: [1, 2, 3],
    };

    expect(competencyEvidenceInputSchema.safeParse(valid).success).toBe(true);
    expect(
      competencyEvidenceInputSchema.safeParse({
        ...valid,
        demonstratedDepth: 5,
      }).success,
    ).toBe(false);
    expect(
      competencyEvidenceInputSchema.safeParse({
        ...valid,
        evidenceSummary: "너무 짧음",
      }).success,
    ).toBe(false);
  });

  it("requires every lower depth check before self-verification", () => {
    expect(() =>
      validateConfirmedDepthCriteria({
        demonstratedDepth: 4,
        depthCriteria: [1, 2, 4],
        rubricConfirmed: true,
      }),
    ).toThrow("D3 체크");
    expect(() =>
      validateConfirmedDepthCriteria({
        demonstratedDepth: 4,
        depthCriteria: [1, 2, 3, 4],
        rubricConfirmed: true,
      }),
    ).not.toThrow();
    expect(() =>
      validateConfirmedDepthCriteria({
        demonstratedDepth: 4,
        depthCriteria: [],
        rubricConfirmed: false,
      }),
    ).not.toThrow();
  });
});
