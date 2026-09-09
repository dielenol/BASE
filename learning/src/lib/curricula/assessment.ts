import { z } from "zod";

import { userFacingError } from "@learning/lib/errors/user-facing-error";

export const interviewScoreLabels = {
  accuracy: "정확성", evidence: "근거", alternatives: "대안", communication: "전달",
} as const;
export const interviewSectionLabels = {
  technical: "기술", behavioral: "행동", design: "설계", coding: "라이브 코딩",
} as const;
export const practicalCriterionLabels = {
  search: "제목 검색", empty: "빈 결과", loading: "조회 중 표시",
  "error-recovery": "조회 오류와 복구", "lesson-link": "실제 수업 링크",
  keyboard: "키보드 접근", responsive: "375px·1100px 배치",
} as const;

const protocolUrl = z.url().max(2048).refine(
  (value) => {
    try { return ["https:", "http:"].includes(new URL(value).protocol); } catch { return false; }
  },
  "사전 기준 문서는 HTTP(S) 링크로 기록해 주세요.",
);
const common = {
  version: z.literal(1),
  protocolUrl,
  attemptKey: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{2,79}$/, "시도 식별자는 영문 소문자·숫자·하이픈 3~80자입니다."),
  elapsedMinutes: z.number().int().min(1).max(1_440),
};
const score = z.number().int().min(0).max(2);
const problemIds = z.array(z.string().trim().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/)).max(20)
  .refine((values) => new Set(values).size === values.length, "문제 ID는 중복 없이 적어 주세요.");

export const competencyAssessmentSchema = z.discriminatedUnion("kind", [
  z.object({
    ...common, kind: z.literal("interview"),
    scores: z.object({ accuracy: score, evidence: score, alternatives: score, communication: score }).strict(),
    completedSections: z.array(z.enum(["technical", "behavioral", "design", "coding"])).max(4),
  }).strict(),
  z.object({
    ...common, kind: z.literal("coding"),
    timeLimitMinutes: z.number().int().min(10).max(480),
    requiredProblemIds: problemIds.refine((values) => values.length > 0, "사전에 정한 필수 문제가 필요합니다."),
    passedProblemIds: problemIds,
    complexityExplained: z.boolean(),
    boundaryTestsPassed: z.boolean(),
  }).strict().refine((value) => value.passedProblemIds.every((id) => value.requiredProblemIds.includes(id)),
    "통과 문제는 사전에 정한 필수 문제에 포함되어야 합니다."),
  z.object({
    ...common, kind: z.literal("practical"),
    verifiedCriteria: z.array(z.enum(["search", "empty", "loading", "error-recovery", "lesson-link", "keyboard", "responsive"])).max(7),
  }).strict(),
]);
export type CompetencyAssessment = z.infer<typeof competencyAssessmentSchema>;
export type AssessmentKind = CompetencyAssessment["kind"];

export function assessmentKindForCompetency(competencyId: string): AssessmentKind | undefined {
  if (competencyId === "competency-mock-interview") return "interview";
  if (competencyId === "competency-timed-coding-mock") return "coding";
  if (competencyId === "competency-frontend-practical") return "practical";
  return undefined;
}

export function evaluateAssessment(competencyId: string, value: unknown) {
  const parsed = competencyAssessmentSchema.safeParse(value);
  const expectedKind = assessmentKindForCompetency(competencyId);
  if (!parsed.success || !expectedKind || parsed.data.kind !== expectedKind)
    return { recorded: false, passed: false, label: "평가 기록 없음 또는 기준 불일치" };
  const assessment = parsed.data;
  let passed: boolean;
  if (assessment.kind === "interview") {
    const scores = Object.values(assessment.scores);
    passed = scores.every((item) => item > 0) && scores.reduce((sum, item) => sum + item, 0) >= 6 &&
      new Set(assessment.completedSections).size === 4 && assessment.elapsedMinutes <= 40;
  } else if (assessment.kind === "coding") {
    passed = assessment.requiredProblemIds.every((id) => assessment.passedProblemIds.includes(id)) &&
      assessment.elapsedMinutes <= assessment.timeLimitMinutes &&
      assessment.complexityExplained && assessment.boundaryTestsPassed;
  } else {
    passed = new Set(assessment.verifiedCriteria).size === 7 && assessment.elapsedMinutes <= 180;
  }
  return { recorded: true, passed, attemptKey: assessment.attemptKey, label: passed ? "연습 기준 통과 (자기보고)" : "연습 기준 미통과 (자기보고)" };
}

export function parseAssessmentSubmission(value: FormDataEntryValue | null, competencyId: string) {
  if (!value) return null;
  if (typeof value !== "string" || value.length > 10_000)
    throw userFacingError("평가 입력의 형식 또는 길이를 확인해 주세요.");
  let raw: unknown;
  try { raw = JSON.parse(value); } catch { throw userFacingError("평가 입력 형식을 확인해 주세요."); }
  const parsed = competencyAssessmentSchema.safeParse(raw);
  if (!parsed.success) throw userFacingError(`평가 기록을 확인해 주세요. ${parsed.error.issues[0]?.message ?? "필수 입력이 빠졌습니다."}`);
  if (parsed.data.kind !== assessmentKindForCompetency(competencyId))
    throw userFacingError("이 역량에 맞는 평가 형식으로 기록해 주세요.");
  return parsed.data;
}
