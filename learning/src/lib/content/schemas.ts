import { z } from "zod";

export const trackSchema = z.enum([
  "web",
  "javascript",
  "typescript",
  "react",
  "nextjs",
  "backend",
  "database",
  "quality",
  "ai",
  "ax",
]);

export const resourceSchema = z.object({
  title: z.string().min(1),
  url: z.url(),
});

export const lessonMetaSchema = z
  .object({
    id: z.string().regex(/^lesson-[a-z0-9-]+$/),
    slug: z.string().regex(/^[a-z0-9-]+$/),
    track: trackSchema,
    module: z.string().regex(/^week-(0[1-9]|1[0-6])$/),
    order: z.number().int().positive(),
    title: z.string().min(2),
    summary: z.string().min(10),
    estimatedMinutes: z.number().int().min(15).max(240),
    prerequisites: z.array(z.string()),
    outcomes: z.array(z.string().min(2)).min(2),
    tags: z.array(z.string().min(1)).min(1),
    resources: z.array(resourceSchema).min(1),
  })
  .strict();

export const assignmentTypeSchema = z.enum([
  "quiz",
  "code",
  "project",
  "reflection",
]);

export const difficultySchema = z.enum(["foundation", "standard", "stretch"]);

export const assignmentTemplateSchema = z
  .object({
    id: z.string().regex(/^assignment-[a-z0-9-]+$/),
    lessonId: z.string().regex(/^lesson-[a-z0-9-]+$/),
    type: assignmentTypeSchema,
    difficulty: difficultySchema,
    brief: z.string().min(20),
    constraints: z.array(z.string().min(2)).min(1),
    acceptanceCriteria: z.array(z.string().min(2)).min(2),
    testPlan: z.array(z.string().min(2)).min(1),
    reflectionQuestions: z.array(z.string().min(2)).min(1),
    estimatedMinutes: z.number().int().min(15).max(480),
  })
  .strict();

export const assignmentSpecSchema = z
  .object({
    title: z.string().min(3),
    objectives: z.array(z.string().min(2)).min(2).max(5),
    brief: z.string().min(20),
    constraints: z.array(z.string().min(2)).min(1).max(8),
    acceptanceCriteria: z.array(z.string().min(2)).min(2).max(10),
    testPlan: z.array(z.string().min(2)).min(1).max(8),
    reflectionQuestions: z.array(z.string().min(2)).min(1).max(6),
    estimatedMinutes: z.number().int().min(15).max(480),
  })
  .strict();

export const feedbackCriterionSchema = z
  .object({
    criterion: z.string().min(2),
    score: z.number().int().min(0).max(4),
    met: z.boolean(),
    evidence: z.string().min(2),
    improvement: z.string().min(2),
  })
  .strict();

export const feedbackReportSchema = z
  .object({
    summary: z.string().min(10),
    criteria: z.array(feedbackCriterionSchema).min(1),
    strengths: z.array(z.string().min(2)).min(1),
    gaps: z.array(z.string().min(2)),
    nextActions: z.array(z.string().min(2)).min(1).max(5),
    recommendation: z.enum(["revise", "ready_for_human_verification"]),
  })
  .strict();

export const submissionInputSchema = z
  .object({
    assignmentId: z.uuid(),
    idempotencyKey: z.uuid(),
    repositoryUrl: z.union([
      z.literal(""),
      z.url().startsWith("https://github.com/"),
    ]),
    commitUrl: z.union([
      z.literal(""),
      z.url().regex(/^https:\/\/github\.com\/[^/]+\/[^/]+\/commit\/[a-f0-9]+/i),
    ]),
    pullRequestUrl: z.union([
      z.literal(""),
      z.url().regex(/^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+/),
    ]),
    implementationSummary: z.string().min(20).max(4000),
    codeExcerpt: z.string().max(12000),
    testEvidence: z.string().min(10).max(6000),
    reflection: z.string().min(20).max(4000),
    criteriaChecks: z.array(z.string()).min(1),
  })
  .strict();

export const diagnosticScoresSchema = z.record(
  z.string(),
  z.number().int().min(0).max(100),
);

export type LessonMeta = z.infer<typeof lessonMetaSchema>;
export type AssignmentTemplate = z.infer<typeof assignmentTemplateSchema>;
export type AssignmentSpec = z.infer<typeof assignmentSpecSchema>;
export type FeedbackReport = z.infer<typeof feedbackReportSchema>;
export type SubmissionInput = z.infer<typeof submissionInputSchema>;
export type Track = z.infer<typeof trackSchema>;

export function templateToSpec(
  template: AssignmentTemplate,
  lesson: LessonMeta,
): AssignmentSpec {
  return assignmentSpecSchema.parse({
    title: `${lesson.title} 기본 실습`,
    objectives: lesson.outcomes,
    brief: template.brief,
    constraints: template.constraints,
    acceptanceCriteria: template.acceptanceCriteria,
    testPlan: template.testPlan,
    reflectionQuestions: template.reflectionQuestions,
    estimatedMinutes: template.estimatedMinutes,
  });
}
