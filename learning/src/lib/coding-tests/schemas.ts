import { z } from "zod";

import { difficultySchema, resourceSchema } from "@learning/lib/content/schemas";

export const codingTestUnitMetaSchema = z
  .object({
    id: z.string().regex(/^coding-unit-[a-z0-9-]+$/),
    slug: z.string().regex(/^[a-z0-9-]+$/),
    order: z.number().int().min(1).max(20),
    title: z.string().min(2),
    summary: z.string().min(10),
    estimatedMinutes: z.number().int().min(30).max(360),
    recommendedWeeks: z.array(z.number().int().min(1).max(16)).min(1),
    prerequisites: z.array(z.string().regex(/^coding-unit-[a-z0-9-]+$/)),
    relatedLessonIds: z.array(z.string().regex(/^lesson-[a-z0-9-]+$/)).min(1),
    outcomes: z.array(z.string().min(2)).min(2).max(5),
    tags: z.array(z.string().min(1)).min(1),
    resources: z.array(resourceSchema).min(1),
  })
  .strict();

export const codingTestExampleSchema = z
  .object({
    input: z.string().min(1),
    output: z.string().min(1),
    explanation: z.string().min(5),
  })
  .strict();

export const codingTestProblemSchema = z
  .object({
    id: z.string().regex(/^coding-problem-[a-z0-9-]+$/),
    slug: z.string().regex(/^[a-z0-9-]+$/),
    title: z.string().min(2),
    summary: z.string().min(10),
    difficulty: difficultySchema,
    estimatedMinutes: z.number().int().min(15).max(180),
    functionSignature: z.string().min(10),
    prompt: z.string().min(40),
    constraints: z.array(z.string().min(2)).min(2).max(8),
    examples: z.array(codingTestExampleSchema).min(1).max(3),
    edgeCases: z.array(z.string().min(2)).min(2).max(8),
    acceptanceCriteria: z.array(z.string().min(2)).min(2).max(8),
    hints: z.tuple([z.string().min(5), z.string().min(5), z.string().min(5)]),
    reflectionQuestions: z.array(z.string().min(5)).min(1).max(4),
  })
  .strict();

export const codingTestResultSchema = z.enum([
  "attempted",
  "review_needed",
  "solved",
]);

export const codingTestLanguageSchema = z.enum([
  "typescript",
  "javascript",
  "python",
  "java",
  "kotlin",
  "other",
]);

const complexitySchema = z
  .string()
  .trim()
  .min(4)
  .max(120)
  .regex(/^O\(.+\)$/, "Big O 표기법으로 입력해 주세요. 예: O(n)");

export const codingTestAttemptInputSchema = z
  .object({
    problemId: z.string().regex(/^coding-problem-[a-z0-9-]+$/),
    idempotencyKey: z.uuid(),
    result: codingTestResultSchema,
    language: codingTestLanguageSchema,
    durationMinutes: z.coerce.number().int().min(1).max(720),
    solutionUrl: z.union([z.literal(""), z.url().startsWith("https://")]),
    approach: z.string().trim().min(20).max(4000),
    timeComplexity: complexitySchema,
    spaceComplexity: complexitySchema,
    testEvidence: z.string().trim().min(20).max(4000),
    reflection: z.string().trim().min(20).max(4000),
  })
  .strict();

export type CodingTestUnitMeta = z.infer<typeof codingTestUnitMetaSchema>;
export type CodingTestProblem = z.infer<typeof codingTestProblemSchema>;
export type CodingTestResult = z.infer<typeof codingTestResultSchema>;
export type CodingTestAttemptInput = z.infer<
  typeof codingTestAttemptInputSchema
>;
