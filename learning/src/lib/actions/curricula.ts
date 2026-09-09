"use server";

import { revalidatePath } from "next/cache";

import { requireOwnerResource } from "@learning/lib/auth/owner";
import { assessmentKindForCompetency, evaluateAssessment, parseAssessmentSubmission } from "@learning/lib/curricula/assessment";
import {
  competencyEvidenceInputSchema,
  createEvidenceFingerprint,
  curriculumConditionActivationInputSchema,
  curriculumFormIdSchema,
  evidenceIdSchema,
  findCurriculumRequirementByCompetency,
  parseOptionalEvidenceHttpUrl,
  validateConditionActivationTarget,
  validateConfirmedDepthCriteria,
  validateEvidenceSubmissionTarget,
} from "@learning/lib/curricula/evidence";
import { competencyById, getCurriculum } from "@learning/lib/curricula/registry";
import {
  activateCurriculumCondition,
  deactivateCurriculumCondition,
  deleteOwnedCompetencyEvidence,
  insertConditionalCompetencyEvidenceAttempt,
  insertCompetencyEvidenceAttempt,
  type NewCompetencyEvidenceAttempt,
  updatePrimaryCurriculum,
} from "@learning/lib/db/curriculum-mutations";
import { getActiveCurriculumConditionRequirementIds } from "@learning/lib/db/curriculum-queries";
import { userFacingError } from "@learning/lib/errors/user-facing-error";

import type { ActionState } from "./state";
import { actionFailure, actionSuccess } from "./state";

function revalidateCurriculumPaths() {
  revalidatePath("/learning", "layout");
  revalidatePath("/learning/roadmap");
  revalidatePath("/learning/settings");
}

export async function setPrimaryCurriculumAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const userId = await requireOwnerResource();
    const curriculumId = curriculumFormIdSchema.parse(
      formData.get("curriculumId"),
    );
    const curriculum = getCurriculum(curriculumId);
    if (curriculum.id !== curriculumId) {
      throw userFacingError("커리큘럼을 찾을 수 없습니다.");
    }

    const updated = await updatePrimaryCurriculum(userId, curriculum.id);
    if (!updated) throw userFacingError("사용자 설정을 찾을 수 없습니다.");

    revalidateCurriculumPaths();
    return actionSuccess(
      `${curriculum.shortTitle}을 주력 루트로 설정했습니다.`,
    );
  } catch (error) {
    return actionFailure(error);
  }
}

export async function saveCompetencyEvidenceAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const userId = await requireOwnerResource();
    const input = competencyEvidenceInputSchema.parse({
      curriculumId: formData.get("curriculumId"),
      competencyId: formData.get("competencyId"),
      criteriaVersion: formData.get("criteriaVersion"),
      demonstratedDepth: formData.get("demonstratedDepth"),
      evidenceSummary: formData.get("evidenceSummary"),
      evidenceUrl: formData.get("evidenceUrl") ?? "",
      rubricConfirmed: formData.get("rubricConfirmed") === "on",
      depthCriteria: formData.getAll("depthCriteria"),
    });
    const curriculum = getCurriculum(input.curriculumId);
    if (curriculum.id !== input.curriculumId) {
      throw userFacingError("커리큘럼을 찾을 수 없습니다.");
    }

    const activeConditionalRequirementIds = new Set(
      await getActiveCurriculumConditionRequirementIds(userId, curriculum.id),
    );

    const competency = validateEvidenceSubmissionTarget({
      requestedCurriculumId: input.curriculumId,
      requestedCriteriaVersion: input.criteriaVersion,
      curriculum,
      competency: competencyById.get(input.competencyId),
      activeConditionalRequirementIds,
    });

    const evidenceUrl = parseOptionalEvidenceHttpUrl(input.evidenceUrl);
    validateConfirmedDepthCriteria(input);
    const assessment = parseAssessmentSubmission(formData.get("assessment"), competency.id);
    if (input.rubricConfirmed && assessmentKindForCompetency(competency.id) && !assessment)
      throw userFacingError("이 역량은 시간·점수·필수 항목의 평가 기록을 작성해야 자기검증으로 저장할 수 있습니다. 초안은 기록 없이 보관할 수 있습니다.");
    const status = input.rubricConfirmed ? "self_verified" : "submitted";
    const evidenceAttempt: NewCompetencyEvidenceAttempt = {
      userId,
      competencyId: competency.id,
      criteriaVersion: competency.criteriaVersion,
      demonstratedDepth: input.demonstratedDepth,
      status,
      evidenceSummary: input.evidenceSummary,
      evidenceUrl,
      assessment,
      evidenceFingerprint: createEvidenceFingerprint(
        input.evidenceSummary,
        evidenceUrl,
        assessment,
      ),
    };
    const routeRequirement = findCurriculumRequirementByCompetency(
      curriculum,
      competency.id,
    );
    const insertResult =
      routeRequirement?.importance === "conditional"
        ? await insertConditionalCompetencyEvidenceAttempt(evidenceAttempt, {
            curriculumId: curriculum.id,
            requirementId: routeRequirement.id,
          })
        : await insertCompetencyEvidenceAttempt(evidenceAttempt);

    if (
      routeRequirement?.importance === "conditional" &&
      insertResult &&
      "status" in insertResult &&
      insertResult.status === "inactive"
    ) {
      throw userFacingError(
        "조건부 항목이 해제되었습니다. 다시 활성화한 뒤 증거를 제출해 주세요.",
      );
    }

    if (
      !insertResult ||
      ("status" in insertResult && insertResult.status === "duplicate")
    ) {
      throw userFacingError(
        "같은 상태·요약·링크의 증거가 이미 있습니다. 새 시도의 달라진 결과와 회고를 기록해 주세요.",
      );
    }

    revalidateCurriculumPaths();
    return actionSuccess(
      input.rubricConfirmed
        ? assessment
          ? `자기검증 증거를 저장했습니다. ${evaluateAssessment(competency.id, assessment).label}. 미통과 시도는 통과 기준을 대신하지 않습니다.`
          : "자기검증 증거를 저장했습니다."
        : "증거 초안을 저장했습니다.",
    );
  } catch (error) {
    return actionFailure(error);
  }
}

export async function setCurriculumConditionActivationAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const userId = await requireOwnerResource();
    const input = curriculumConditionActivationInputSchema.parse({
      curriculumId: formData.get("curriculumId"),
      requirementId: formData.get("requirementId"),
      desiredActive: formData.get("desiredActive"),
    });
    const curriculum = getCurriculum(input.curriculumId);
    const requirement = validateConditionActivationTarget({
      requestedCurriculumId: input.curriculumId,
      requirementId: input.requirementId,
      curriculum,
    });

    if (input.desiredActive) {
      await activateCurriculumCondition(userId, curriculum.id, requirement.id);
    } else {
      await deactivateCurriculumCondition(
        userId,
        curriculum.id,
        requirement.id,
      );
    }

    revalidateCurriculumPaths();
    return actionSuccess(
      input.desiredActive
        ? "조건부 항목을 활성화했습니다."
        : "조건부 항목을 해제했습니다. 기존 증거 기록은 유지됩니다.",
    );
  } catch (error) {
    return actionFailure(error);
  }
}

export async function deleteCompetencyEvidenceAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const userId = await requireOwnerResource();
    const evidenceId = evidenceIdSchema.parse(formData.get("evidenceId"));
    const deleted = await deleteOwnedCompetencyEvidence(userId, evidenceId);

    if (!deleted) {
      throw userFacingError("삭제할 증거를 찾을 수 없습니다.");
    }

    revalidateCurriculumPaths();
    return actionSuccess("역량 증거를 삭제했습니다.");
  } catch (error) {
    return actionFailure(error);
  }
}
