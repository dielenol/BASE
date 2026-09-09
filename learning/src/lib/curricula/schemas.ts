import { z } from "zod";

import { competencyAssessmentSchema } from "./assessment";

export const curriculumIdSchema = z.enum(["frontend-career", "fullstack-ax"]);
export type CurriculumId = z.infer<typeof curriculumIdSchema>;

export const DEFAULT_CURRICULUM_ID: CurriculumId = "frontend-career";

export const masteryDepthSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
]);
export type MasteryDepth = z.infer<typeof masteryDepthSchema>;

export const requirementImportanceSchema = z.enum([
  "required",
  "optional",
  "conditional",
]);
export type RequirementImportance = z.infer<typeof requirementImportanceSchema>;

const stableIdSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const learningSourceRefSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("lesson"),
      id: z.string().regex(/^lesson-[a-z0-9-]+$/),
    })
    .strict(),
  z
    .object({
      kind: z.literal("coding-unit"),
      id: z.string().regex(/^coding-unit-[a-z0-9-]+$/),
    })
    .strict(),
  z
    .object({
      kind: z.literal("career-unit"),
      id: z.string().regex(/^career-unit-[a-z0-9-]+$/),
    })
    .strict(),
  z
    .object({
      kind: z.literal("guided-activity"),
      id: z.string().regex(/^guided-activity-[a-z0-9-]+$/),
    })
    .strict(),
]);
export type LearningSourceRef = z.infer<typeof learningSourceRefSchema>;

export const atomicCompletionRuleSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("lesson-completed"),
      lessonId: z.string().regex(/^lesson-[a-z0-9-]+$/),
      demonstratedDepth: z.union([z.literal(2), z.literal(3)]),
    })
    .strict(),
  z
    .object({
      kind: z.literal("all-problems-solved"),
      unitId: z.string().regex(/^coding-unit-[a-z0-9-]+$/),
    })
    .strict(),
  z
    .object({
      kind: z.literal("career-stories"),
      unitId: z.string().regex(/^career-unit-[a-z0-9-]+$/),
      promptIds: z.array(z.string().regex(/^career-prompt-[a-z0-9-]+$/)).min(1),
      minimumStories: z.number().int().positive(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("competency-evidence"),
      minimumAttempts: z.number().int().positive().optional(),
      validForDays: z.number().int().min(1).max(3_650).optional(),
      requireAssessmentPass: z.boolean().optional(),
    })
    .strict(),
]);
export type AtomicCompletionRule = z.infer<typeof atomicCompletionRuleSchema>;

export const completionRuleSchema = z.union([
  atomicCompletionRuleSchema,
  z
    .object({
      kind: z.literal("all-of"),
      rules: z.array(atomicCompletionRuleSchema).min(1),
    })
    .strict(),
  z
    .object({
      kind: z.literal("any-of"),
      rules: z.array(atomicCompletionRuleSchema).min(1),
    })
    .strict(),
]);
export type CompletionRule = z.infer<typeof completionRuleSchema>;

const httpUrlSchema = z
  .url()
  .max(2048)
  .refine((value) => {
    const protocol = new URL(value).protocol;
    return protocol === "http:" || protocol === "https:";
  }, "자료 URL은 HTTP(S)만 사용할 수 있습니다.");

export const guidedActivityResourceSchema = z
  .object({
    title: z.string().trim().min(2).max(120),
    url: httpUrlSchema,
    readingGuide: z.string().trim().min(10).max(500),
  })
  .strict();
export type GuidedActivityResource = z.infer<
  typeof guidedActivityResourceSchema
>;

export const guidedActivitySchema = z
  .object({
    id: z.string().regex(/^guided-activity-[a-z0-9-]+$/),
    title: z.string().trim().min(2).max(120),
    outcome: z.string().trim().min(20).max(500),
    action: z.string().trim().min(20).max(1_000),
    resources: z.array(guidedActivityResourceSchema).min(1).max(5),
    evidencePrompt: z.string().trim().min(20).max(1_000),
    estimatedMinutes: z.number().int().min(15).max(2_400),
    privacyNotice: z.string().trim().min(20).max(500),
  })
  .strict();
export type GuidedActivity = z.infer<typeof guidedActivitySchema>;

export const competencyDefinitionSchema = z
  .object({
    id: z.string().regex(/^competency-[a-z0-9-]+$/),
    criteriaVersion: z.number().int().positive(),
    status: z.enum(["active", "deprecated"]),
    title: z.string().trim().min(2).max(120),
    observableOutcome: z.string().trim().min(20).max(700),
    sourceRefs: z.array(learningSourceRefSchema).min(1),
    estimatedMinutes: z.number().int().min(10).max(5_000),
    defaultCompletionRule: completionRuleSchema,
  })
  .strict();
export type CompetencyDefinition = z.infer<typeof competencyDefinitionSchema>;

export const curriculumRequirementSchema = z
  .object({
    id: z.string().regex(/^requirement-[a-z0-9-]+$/),
    competencyId: z.string().regex(/^competency-[a-z0-9-]+$/),
    laneId: stableIdSchema,
    importance: requirementImportanceSchema,
    prerequisiteRequirementIds: z.array(
      z.string().regex(/^requirement-[a-z0-9-]+$/),
    ),
    targetDepth: masteryDepthSchema,
  })
  .strict();
export type CurriculumRequirement = z.infer<typeof curriculumRequirementSchema>;

export const curriculumLaneSchema = z
  .object({
    id: stableIdSchema,
    title: z.string().trim().min(2).max(80),
    summary: z.string().trim().min(10).max(300),
  })
  .strict();
export type CurriculumLane = z.infer<typeof curriculumLaneSchema>;

export const curriculumStageSchema = z
  .object({
    id: stableIdSchema,
    title: z.string().trim().min(2).max(120),
    summary: z.string().trim().min(10).max(500),
    gate: z.string().trim().min(20).max(1_000),
    requirements: z.array(curriculumRequirementSchema).min(1),
  })
  .strict();
export type CurriculumStage = z.infer<typeof curriculumStageSchema>;

export const curriculumChangeSchema = z
  .object({
    version: z.number().int().positive(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    summary: z.string().trim().min(10).max(300),
  })
  .strict();

export const curriculumDefinitionSchema = z
  .object({
    id: curriculumIdSchema,
    version: z.number().int().positive(),
    title: z.string().trim().min(2).max(100),
    shortTitle: z.string().trim().min(2).max(40),
    summary: z.string().trim().min(20).max(500),
    paceLabel: z.string().trim().min(5).max(120),
    allocationHint: z.string().trim().min(5).max(200),
    lanes: z.array(curriculumLaneSchema).min(1),
    stages: z.array(curriculumStageSchema).min(1),
    changeLog: z.array(curriculumChangeSchema).min(1),
  })
  .strict();
export type CurriculumDefinition = z.infer<typeof curriculumDefinitionSchema>;

export const competencyEvidenceStatusSchema = z.enum([
  "submitted",
  "self_verified",
]);
export type CompetencyEvidenceStatus = z.infer<
  typeof competencyEvidenceStatusSchema
>;

export const competencyEvidenceAttemptSchema = z
  .object({
    id: z.string().optional(),
    competencyId: z.string().regex(/^competency-[a-z0-9-]+$/),
    criteriaVersion: z.number().int().positive(),
    demonstratedDepth: masteryDepthSchema,
    status: competencyEvidenceStatusSchema,
    completedAt: z.string().datetime().optional(),
    assessment: competencyAssessmentSchema.nullable().optional(),
    contentFingerprint: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
  })
  .strict();
export type CompetencyEvidenceAttempt = z.infer<
  typeof competencyEvidenceAttemptSchema
>;

export type EvidenceSnapshot = {
  completedLessonIds: readonly string[];
  solvedCodingUnitIds: readonly string[];
  careerStoryPromptIds: readonly string[];
  competencyEvidence: readonly CompetencyEvidenceAttempt[];
  activatedConditionalRequirementIds: readonly string[];
};

export function toCurriculumId(value: unknown): CurriculumId {
  const parsed = curriculumIdSchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_CURRICULUM_ID;
}

export function isHttpResourceUrl(value: string): boolean {
  return httpUrlSchema.safeParse(value).success;
}
