import { z } from "zod";

import { resourceSchema } from "@learning/lib/content/schemas";

export const careerUnitKindSchema = z.enum([
  "evidence",
  "protocol",
  "design",
  "index",
]);

export const careerUnitMetaSchema = z
  .object({
    id: z.string().regex(/^career-unit-[a-z0-9-]+$/),
    slug: z.string().regex(/^[a-z0-9-]+$/),
    order: z.number().int().min(1).max(20),
    kind: careerUnitKindSchema,
    title: z.string().min(2),
    summary: z.string().min(10),
    estimatedMinutes: z.number().int().min(20).max(300),
    relatedLessonIds: z.array(z.string().regex(/^lesson-[a-z0-9-]+$/)).min(1),
    outcomes: z.array(z.string().min(2)).min(2).max(5),
    tags: z.array(z.string().min(1)).min(1),
    resources: z.array(resourceSchema).min(1),
  })
  .strict();

/**
 * 면접 질문 하나와, 그 답을 만들 재료가 앱 어디에 이미 쌓여 있는지의 연결.
 * `id`는 저장된 답변(career_stories.prompt_id)이 참조하는 영구 식별자다.
 */
export const careerStoryPromptSchema = z
  .object({
    id: z.string().regex(/^career-prompt-[a-z0-9-]+$/),
    unitId: z.string().regex(/^career-unit-[a-z0-9-]+$/),
    question: z.string().min(10),
    intent: z.string().min(10),
    evidenceHints: z.array(z.string().min(2)).min(1).max(4),
  })
  .strict();

export const careerStoryInputSchema = z
  .object({
    promptId: z.string().regex(/^career-prompt-[a-z0-9-]+$/),
    situation: z.string().trim().min(20).max(2000),
    alternatives: z.string().trim().min(20).max(2000),
    decision: z.string().trim().min(20).max(2000),
    evidence: z.string().trim().min(20).max(2000),
    outcome: z.string().trim().min(20).max(2000),
    remainingRisk: z.string().trim().min(10).max(2000),
    sourceNote: z.string().trim().max(500),
  })
  .strict();

export const interviewQuestionSchema = z
  .object({
    id: z.string().regex(/^interview-q-[a-z0-9-]+$/),
    area: z.enum([
      "web",
      "javascript",
      "typescript",
      "react",
      "nextjs",
      "backend",
      "database",
      "quality",
      "ai",
      "system-design",
    ]),
    question: z.string().min(10),
    /** 답변에 반드시 들어가야 하는 요소. 모범 답변 전문 대신 채점 기준을 준다. */
    mustCover: z.array(z.string().min(2)).min(2).max(5),
    followUp: z.string().min(10),
    lessonId: z.string().regex(/^lesson-[a-z0-9-]+$/),
    glossaryIds: z.array(z.string().min(1)).min(1).max(4),
  })
  .strict();

export type CareerUnitMeta = z.infer<typeof careerUnitMetaSchema>;
export type CareerStoryPrompt = z.infer<typeof careerStoryPromptSchema>;
export type CareerStoryInput = z.infer<typeof careerStoryInputSchema>;
export type InterviewQuestion = z.infer<typeof interviewQuestionSchema>;
