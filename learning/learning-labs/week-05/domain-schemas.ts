import { z } from "zod";

// Reference implementation: the same field contract as the learning product.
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

export type LessonMeta = z.infer<typeof lessonMetaSchema>;
export type AssignmentSpec = z.infer<typeof assignmentSpecSchema>;
export type SubmissionInput = z.infer<typeof submissionInputSchema>;

export type UserInputResult<T> =
  { ok: true; data: T } | { ok: false; kind: "user"; messages: string[] };
export function validateSubmissionInput(
  input: unknown,
): UserInputResult<SubmissionInput> {
  const result = submissionInputSchema.safeParse(input);
  return result.success
    ? { ok: true, data: result.data }
    : {
        ok: false,
        kind: "user",
        messages: result.error.issues.map((issue) => issue.message),
      };
}
