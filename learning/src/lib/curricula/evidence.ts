import { createHash } from "node:crypto";

import { z } from "zod";

import { userFacingError } from "@learning/lib/errors/user-facing-error";

import type { CompetencyAssessment } from "./assessment";

import type {
  CompetencyDefinition,
  CurriculumDefinition,
  CurriculumRequirement,
} from "./schemas";

export const curriculumFormIdSchema = z.string().trim().min(1).max(100);
export const evidenceIdSchema = z.uuid();

export const curriculumConditionActivationInputSchema = z
  .object({
    curriculumId: curriculumFormIdSchema,
    requirementId: z
      .string()
      .trim()
      .regex(/^requirement-[a-z0-9-]+$/)
      .max(200),
    desiredActive: z
      .enum(["true", "false"])
      .transform((value) => value === "true"),
  })
  .strict();

export const competencyEvidenceInputSchema = z.object({
  curriculumId: curriculumFormIdSchema,
  competencyId: z.string().trim().min(1).max(160),
  criteriaVersion: z.coerce.number().int().min(1),
  demonstratedDepth: z.coerce.number().int().min(1).max(4),
  evidenceSummary: z.string().trim().min(20).max(2000),
  evidenceUrl: z.string().trim().max(2048),
  rubricConfirmed: z.boolean(),
  depthCriteria: z.array(z.coerce.number().int().min(1).max(4)),
});

type CompletionRuleShape = {
  kind: string;
  rules?: readonly CompletionRuleShape[];
};

export function allowsCompetencyEvidence(rule: CompletionRuleShape): boolean {
  if (rule.kind === "competency-evidence") return true;
  return rule.rules?.some(allowsCompetencyEvidence) ?? false;
}

export function parseOptionalEvidenceHttpUrl(value: string) {
  if (!value) return null;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw userFacingError("증거 링크는 올바른 URL이어야 합니다.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw userFacingError("증거 링크는 HTTP(S) URL만 사용할 수 있습니다.");
  }

  const normalizedUrl = url.toString();
  if (normalizedUrl.length > 2048) {
    throw userFacingError("증거 링크는 2,048자 이하여야 합니다.");
  }

  return normalizedUrl;
}

export function createEvidenceFingerprint(summary: string, url: string | null, assessment?: CompetencyAssessment | null) {
  const normalizedSummary = summary.replace(/\s+/g, " ").trim();
  const assessmentFingerprint = assessment
    ? `\0${canonicalAssessment(assessment)}`
    : "";
  return createHash("sha256")
    .update(`${normalizedSummary}\0${url ?? ""}${assessmentFingerprint}`)
    .digest("hex");
}

function canonicalAssessment(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalAssessment).sort().join(",")}]`;
  if (value !== null && typeof value === "object")
    return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${canonicalAssessment(item)}`).join(",")}}`;
  return JSON.stringify(value);
}

export function validateConfirmedDepthCriteria({
  demonstratedDepth,
  depthCriteria,
  rubricConfirmed,
}: {
  demonstratedDepth: number;
  depthCriteria: readonly number[];
  rubricConfirmed: boolean;
}) {
  if (!rubricConfirmed) return;

  const confirmed = new Set(depthCriteria);
  const missing = Array.from(
    { length: demonstratedDepth },
    (_, index) => index + 1,
  ).filter((depth) => !confirmed.has(depth));
  if (missing.length > 0) {
    throw userFacingError(
      `D${demonstratedDepth} 자기검증에 필요한 D${missing.join("·D")} 체크를 모두 확인해 주세요.`,
    );
  }
}

export function validateConditionActivationTarget({
  requestedCurriculumId,
  requirementId,
  curriculum,
}: {
  requestedCurriculumId: string;
  requirementId: string;
  curriculum: CurriculumDefinition;
}): CurriculumRequirement {
  if (curriculum.id !== requestedCurriculumId) {
    throw userFacingError("커리큘럼을 찾을 수 없습니다.");
  }

  const requirement = curriculum.stages
    .flatMap((stage) => stage.requirements)
    .find((candidate) => candidate.id === requirementId);
  if (!requirement) {
    throw userFacingError("커리큘럼 항목을 찾을 수 없습니다.");
  }
  if (requirement.importance !== "conditional") {
    throw userFacingError("조건부 항목만 활성화하거나 해제할 수 있습니다.");
  }

  return requirement;
}

export function validateConditionalEvidenceAccess({
  requirement,
  activeConditionalRequirementIds,
}: {
  requirement: CurriculumRequirement;
  activeConditionalRequirementIds: ReadonlySet<string>;
}) {
  if (
    requirement.importance === "conditional" &&
    !activeConditionalRequirementIds.has(requirement.id)
  ) {
    throw userFacingError(
      "조건부 항목을 먼저 활성화한 뒤 증거를 제출해 주세요.",
    );
  }
}

export function findCurriculumRequirementByCompetency(
  curriculum: CurriculumDefinition,
  competencyId: string,
) {
  return curriculum.stages
    .flatMap((stage) => stage.requirements)
    .find((requirement) => requirement.competencyId === competencyId);
}

export function validateEvidenceSubmissionTarget({
  requestedCurriculumId,
  requestedCriteriaVersion,
  curriculum,
  competency,
  activeConditionalRequirementIds = new Set<string>(),
}: {
  requestedCurriculumId: string;
  requestedCriteriaVersion: number;
  curriculum: CurriculumDefinition;
  competency: CompetencyDefinition | undefined;
  activeConditionalRequirementIds?: ReadonlySet<string>;
}) {
  if (curriculum.id !== requestedCurriculumId) {
    throw userFacingError("커리큘럼을 찾을 수 없습니다.");
  }
  if (!competency) {
    throw userFacingError("역량 항목을 찾을 수 없습니다.");
  }
  if (competency.status !== "active") {
    throw userFacingError("더 이상 새 증거를 받지 않는 역량 항목입니다.");
  }
  if (competency.criteriaVersion !== requestedCriteriaVersion) {
    throw userFacingError(
      "평가 기준이 변경되었습니다. 최신 기준을 확인한 뒤 다시 제출해 주세요.",
    );
  }

  const routeRequirement = findCurriculumRequirementByCompetency(
    curriculum,
    competency.id,
  );
  if (
    !routeRequirement ||
    !allowsCompetencyEvidence(competency.defaultCompletionRule)
  ) {
    throw userFacingError("이 루트에서는 해당 역량 증거를 제출할 수 없습니다.");
  }

  validateConditionalEvidenceAccess({
    requirement: routeRequirement,
    activeConditionalRequirementIds,
  });

  return competency;
}
