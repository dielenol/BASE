import { describe, expect, it } from "vitest";

import {
  competencyAssessmentSchema,
  evaluateAssessment,
  parseAssessmentSubmission,
  type CompetencyAssessment,
} from "@learning/lib/curricula/assessment";
import { createEvidenceFingerprint } from "@learning/lib/curricula/evidence";
import { createEvidenceSnapshot, evaluateCompletionRule } from "@learning/lib/curricula/progress";
import type { CompetencyDefinition, EvidenceSnapshot } from "@learning/lib/curricula/schemas";

const common = { version: 1 as const, protocolUrl: "https://example.com/private-protocol", attemptKey: "2026-09-09-a", elapsedMinutes: 40 };
const interview: CompetencyAssessment = {
  ...common, kind: "interview", scores: { accuracy: 2, evidence: 2, alternatives: 1, communication: 1 },
  completedSections: ["technical", "behavioral", "design", "coding"],
};
const coding: CompetencyAssessment = {
  ...common, kind: "coding", timeLimitMinutes: 60, requiredProblemIds: ["problem-a", "problem-b"],
  passedProblemIds: ["problem-a", "problem-b"], complexityExplained: true, boundaryTestsPassed: true,
};
const practical: CompetencyAssessment = {
  ...common, kind: "practical", elapsedMinutes: 180,
  verifiedCriteria: ["search", "empty", "loading", "error-recovery", "lesson-link", "keyboard", "responsive"],
};

describe("self-reported curriculum assessment", () => {
  it("requires every interview dimension, all sections and the fixed time limit", () => {
    const evaluate = (value: unknown) => evaluateAssessment("competency-mock-interview", value);
    expect(evaluate(interview).passed).toBe(true);
    expect(evaluate({ ...interview, scores: { accuracy: 2, evidence: 2, alternatives: 2, communication: 0 } }).passed).toBe(false);
    expect(evaluate({ ...interview, scores: { accuracy: 1, evidence: 1, alternatives: 1, communication: 2 } }).passed).toBe(false);
    expect(evaluate({ ...interview, completedSections: ["technical", "technical", "design", "coding"] }).passed).toBe(false);
    expect(evaluate({ ...interview, elapsedMinutes: 41 }).passed).toBe(false);
  });

  it("requires the predeclared coding problems, deadline, boundaries and complexity", () => {
    const evaluate = (value: unknown) => evaluateAssessment("competency-timed-coding-mock", value);
    expect(evaluate(coding).passed).toBe(true);
    for (const changes of [
      { passedProblemIds: ["problem-a"] }, { elapsedMinutes: 61 },
      { complexityExplained: false }, { boundaryTestsPassed: false },
    ]) expect(evaluate({ ...coding, ...changes }).passed).toBe(false);
    for (const changes of [
      { requiredProblemIds: [] }, { requiredProblemIds: ["problem-a", "problem-a"] },
      { passedProblemIds: ["other"] }, { timeLimitMinutes: 0 },
    ]) expect(competencyAssessmentSchema.safeParse({ ...coding, ...changes }).success).toBe(false);
  });

  it("requires all seven practical criteria within 180 minutes", () => {
    const evaluate = (value: unknown) => evaluateAssessment("competency-frontend-practical", value);
    expect(evaluate(practical).passed).toBe(true);
    expect(evaluate({ ...practical, elapsedMinutes: 181 }).passed).toBe(false);
    expect(evaluate({ ...practical, verifiedCriteria: practical.verifiedCriteria.slice(1) }).passed).toBe(false);
    expect(evaluate({ ...practical, verifiedCriteria: Array(7).fill("search") }).passed).toBe(false);
  });

  it("rejects forged pass flags, wrong kinds, unsafe links and malformed input", () => {
    expect(() => parseAssessmentSubmission(JSON.stringify({ ...interview, passed: true }), "competency-mock-interview")).toThrow();
    expect(() => parseAssessmentSubmission(JSON.stringify(interview), "competency-frontend-practical")).toThrow("형식");
    expect(() => parseAssessmentSubmission(JSON.stringify({ ...interview, protocolUrl: "javascript:alert(1)" }), "competency-mock-interview")).toThrow();
    expect(() => parseAssessmentSubmission("{broken", "competency-mock-interview")).toThrow();
    expect(parseAssessmentSubmission(null, "competency-mock-interview")).toBeNull();
    expect(evaluateAssessment("competency-mock-interview", null)).toMatchObject({ recorded: false, passed: false });
    expect(evaluateAssessment("competency-mock-interview", practical).passed).toBe(false);
  });

  it("preserves legacy fingerprints while including canonical assessment input", () => {
    const summary = "직접 수행한 연습 결과의 관찰 조건과 한계를 남깁니다.";
    expect(createEvidenceFingerprint(summary, null)).toBe(createEvidenceFingerprint(summary, null, null));
    expect(createEvidenceFingerprint(summary, null, interview)).not.toBe(createEvidenceFingerprint(summary, null));
    expect(createEvidenceFingerprint(summary, null, interview)).toBe(createEvidenceFingerprint(summary, null, {
      ...interview, scores: { communication: 1, alternatives: 1, evidence: 2, accuracy: 2 },
      completedSections: [...interview.completedSections].reverse(),
    }));
  });

  it("counts independent assessments but never completes from two failed or legacy attempts", () => {
    const competency: CompetencyDefinition = {
      id: "competency-mock-interview", title: "면접 연습", status: "active", criteriaVersion: 2,
      observableOutcome: "사전 기준에 따라 서로 다른 두 번의 면접 연습을 검증한다.",
      sourceRefs: [{ kind: "guided-activity", id: "guided-activity-mock-interview" }], estimatedMinutes: 120,
      defaultCompletionRule: { kind: "competency-evidence", minimumAttempts: 2, requireAssessmentPass: true },
    };
    const attempt = (key: string, pass = true) => ({
      id: key, competencyId: competency.id, criteriaVersion: 2, demonstratedDepth: 3 as const,
      status: "self_verified" as const, contentFingerprint: key.repeat(64).slice(0, 64),
      assessment: { ...interview, attemptKey: key, elapsedMinutes: pass ? 40 : 41 },
    });
    const evaluate = (attempts: EvidenceSnapshot["competencyEvidence"]) => evaluateCompletionRule(
      competency.defaultCompletionRule, competency, 3, createEvidenceSnapshot({ competencyEvidence: attempts }),
    ).satisfied;
    expect(evaluate([attempt("one"), attempt("two", false)])).toBe(true);
    expect(evaluate([attempt("one", false), attempt("two", false)])).toBe(false);
    expect(evaluate([attempt("one"), { ...attempt("two"), assessment: null }])).toBe(false);
    expect(evaluate([attempt("one"), { ...attempt("two"), assessment: { ...interview, attemptKey: "one" } }])).toBe(false);
    expect(evaluate([attempt("one"), { ...attempt("two"), criteriaVersion: 1 }])).toBe(false);
    expect(evaluate([attempt("one"), { ...attempt("two"), status: "submitted" }])).toBe(false);
  });
});
