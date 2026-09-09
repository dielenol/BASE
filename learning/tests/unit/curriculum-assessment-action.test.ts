import { beforeEach, describe, expect, it, vi } from "vitest";

import { saveCompetencyEvidenceAction } from "@learning/lib/actions/curricula";
import { initialActionState } from "@learning/lib/actions/action-state";
import { insertCompetencyEvidenceAttempt } from "@learning/lib/db/curriculum-mutations";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@learning/lib/auth/owner", () => ({ OwnerAccessError: class extends Error {}, requireOwnerResource: vi.fn().mockResolvedValue("test-owner") }));
vi.mock("@learning/lib/curricula/registry", async () => {
  const { competencyDefinitions } = await import("@learning/lib/curricula/competencies");
  const { getCurriculumDefinition } = await import("@learning/lib/curricula/definitions");
  return { competencyById: new Map(competencyDefinitions.map((item) => [item.id, item])), getCurriculum: getCurriculumDefinition };
});
vi.mock("@learning/lib/db/curriculum-queries", () => ({ getActiveCurriculumConditionRequirementIds: vi.fn().mockResolvedValue([]) }));
vi.mock("@learning/lib/db/curriculum-mutations", () => ({
  insertCompetencyEvidenceAttempt: vi.fn().mockResolvedValue({ id: "saved" }),
  insertConditionalCompetencyEvidenceAttempt: vi.fn(), activateCurriculumCondition: vi.fn(),
  deactivateCurriculumCondition: vi.fn(), deleteOwnedCompetencyEvidence: vi.fn(), updatePrimaryCurriculum: vi.fn(),
}));

const assessment = {
  version: 1, kind: "interview", protocolUrl: "https://example.com/protocol", attemptKey: "2026-09-09-first", elapsedMinutes: 40,
  scores: { accuracy: 2, evidence: 2, alternatives: 2, communication: 0 }, completedSections: ["technical", "behavioral", "design", "coding"],
};
function form(assessmentValue?: unknown) {
  const data = new FormData();
  for (const [key, value] of Object.entries({
    curriculumId: "frontend-career", competencyId: "competency-mock-interview", criteriaVersion: "2", demonstratedDepth: "3",
    evidenceSummary: "전달 기준의 반례 설명이 빠진 첫 시도를 기록하고 다음 재연습 항목을 정했습니다.",
    evidenceUrl: "", rubricConfirmed: "on",
  })) data.set(key, value);
  for (const depth of ["1", "2", "3"]) data.append("depthCriteria", depth);
  if (assessmentValue !== undefined) data.set("assessment", JSON.stringify(assessmentValue));
  return data;
}
beforeEach(() => vi.clearAllMocks());

describe("assessment server-action validation", () => {
  it("persists a failed attempt but reports a recomputed failure rather than a claimed pass", async () => {
    const result = await saveCompetencyEvidenceAction(initialActionState, form(assessment));
    expect(result.status).toBe("success");
    expect(result.message).toContain("미통과");
    expect(insertCompetencyEvidenceAttempt).toHaveBeenCalledWith(expect.objectContaining({ assessment, userId: "test-owner" }));
  });
  it("rejects a forged pass field before persistence", async () => {
    const result = await saveCompetencyEvidenceAction(initialActionState, form({ ...assessment, passed: true }));
    expect(result.status).toBe("error");
    expect(insertCompetencyEvidenceAttempt).not.toHaveBeenCalled();
  });
  it("requires structured results for new self-verification while preserving drafts", async () => {
    const data = form();
    expect((await saveCompetencyEvidenceAction(initialActionState, data)).status).toBe("error");
    expect(insertCompetencyEvidenceAttempt).not.toHaveBeenCalled();
    data.delete("rubricConfirmed");
    expect((await saveCompetencyEvidenceAction(initialActionState, data)).status).toBe("success");
    expect(insertCompetencyEvidenceAttempt).toHaveBeenCalledWith(expect.objectContaining({ assessment: null, status: "submitted" }));
  });
  it("rejects out-of-date criteria even with otherwise valid assessment input", async () => {
    const data = form(assessment);
    data.set("criteriaVersion", "1");
    const result = await saveCompetencyEvidenceAction(initialActionState, data);
    expect(result.status).toBe("error");
    expect(result.message).toContain("변경");
    expect(insertCompetencyEvidenceAttempt).not.toHaveBeenCalled();
  });
});
