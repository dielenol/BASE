import { z } from "zod";

import { ownerErrorResponse, requireOwnerResource } from "@learning/lib/auth/owner";
import {
  AI_PROMPT_VERSIONS,
  getServerAiLimit,
  safeAiErrorCode,
} from "@learning/lib/ai/config";
import { generateAssignmentSpec } from "@learning/lib/ai/generate";
import { buildAssignmentPrompt } from "@learning/lib/ai/prompts";
import { getLessonBySlug } from "@learning/lib/content/registry";
import { templateToSpec } from "@learning/lib/content/schemas";
import { persistAiAssignmentSuccess } from "@learning/lib/db/mutations";
import {
  createAssignment,
  finishAiRun,
  getUserSettings,
  recordAiRun,
  reserveAiRun,
} from "@learning/lib/db/queries";
import { apiErrorResponse } from "@learning/lib/http/api-error-response";

const requestSchema = z.object({
  lessonSlug: z.string().min(1),
  difficulty: z.enum(["foundation", "standard", "stretch"]),
  recentMistakes: z.string().max(1200).default(""),
});

function fallbackSpec(lesson: NonNullable<ReturnType<typeof getLessonBySlug>>) {
  if (lesson.assignment)
    return templateToSpec(lesson.assignment, lesson.metadata);
  return {
    title: `${lesson.metadata.title} 복습 실습`,
    objectives: lesson.metadata.outcomes,
    brief: `${lesson.metadata.title}에서 배운 핵심 개념을 작은 예제로 재현하고, 결과와 실패 원인을 기록하세요.`,
    constraints: [
      "공식 lesson 문맥만 사용한다",
      "가장 작은 재현 예제부터 시작한다",
    ],
    acceptanceCriteria: [
      "학습 목표를 자신의 말로 설명한다",
      "실행 가능한 예제와 검증 결과를 남긴다",
    ],
    testPlan: ["정상 예제와 의도적인 실패 예제를 각각 확인한다"],
    reflectionQuestions: [
      "가장 어려웠던 판단은 무엇이었고 어떤 증거로 해결했는가?",
    ],
    estimatedMinutes: 90,
  };
}

export async function POST(request: Request) {
  const startedAt = Date.now();
  let reservedRunId: string | null = null;
  let userId: string;
  try {
    userId = await requireOwnerResource();
  } catch (error) {
    return (
      ownerErrorResponse(error) ??
      Response.json({ error: "인증 실패" }, { status: 500 })
    );
  }

  try {
    const input = requestSchema.parse(await request.json());
    const lesson = getLessonBySlug(input.lessonSlug);
    if (!lesson)
      return Response.json(
        { error: "lesson을 찾을 수 없습니다." },
        { status: 404 },
      );

    const settings = await getUserSettings(userId);
    const limit = Math.min(settings?.dailyAiLimit ?? 20, getServerAiLimit());
    const modelId = process.env.AI_MODEL ?? "not-configured";
    const gatewayConfigured = Boolean(
      process.env.AI_GATEWAY_API_KEY && process.env.AI_MODEL,
    );

    if (!gatewayConfigured) {
      const spec = fallbackSpec(lesson);
      const assignment = await createAssignment({
        userId,
        templateId: lesson.assignment?.id,
        lessonId: lesson.metadata.id,
        source: "template",
        difficulty: input.difficulty,
        spec,
      });
      await recordAiRun({
        userId,
        purpose: "assignment",
        modelId,
        promptVersion: AI_PROMPT_VERSIONS.assignment,
        status: "fallback",
        countsTowardLimit: false,
        latencyMs: Date.now() - startedAt,
        errorCode: "GATEWAY_NOT_CONFIGURED",
      });
      return Response.json({
        assignmentId: assignment.id,
        source: "fallback",
        notice: "AI가 설정되지 않아 기본 과제를 사용합니다.",
      });
    }

    const runId = await reserveAiRun({
      userId,
      purpose: "assignment",
      modelId,
      promptVersion: AI_PROMPT_VERSIONS.assignment,
      limit,
    });
    if (!runId) {
      const spec = fallbackSpec(lesson);
      const assignment = await createAssignment({
        userId,
        templateId: lesson.assignment?.id,
        lessonId: lesson.metadata.id,
        source: "template",
        difficulty: input.difficulty,
        spec,
      });
      await recordAiRun({
        userId,
        purpose: "assignment",
        modelId,
        promptVersion: AI_PROMPT_VERSIONS.assignment,
        status: "fallback",
        countsTowardLimit: false,
        latencyMs: Date.now() - startedAt,
        errorCode: "DAILY_LIMIT",
      });
      return Response.json({
        assignmentId: assignment.id,
        source: "fallback",
        notice: "오늘의 AI 한도에 도달해 기본 과제를 사용합니다.",
      });
    }
    reservedRunId = runId;

    let result: Awaited<ReturnType<typeof generateAssignmentSpec>>;
    try {
      result = await generateAssignmentSpec(
        buildAssignmentPrompt({ lesson: lesson.metadata, ...input }),
      );
    } catch (error) {
      const spec = fallbackSpec(lesson);
      const assignment = await createAssignment({
        userId,
        templateId: lesson.assignment?.id,
        lessonId: lesson.metadata.id,
        source: "template",
        difficulty: input.difficulty,
        spec,
      });
      await finishAiRun({
        id: runId,
        userId,
        status: "fallback",
        latencyMs: Date.now() - startedAt,
        errorCode: safeAiErrorCode(error),
      });
      return Response.json({
        assignmentId: assignment.id,
        source: "fallback",
        notice: "AI 응답을 검증하지 못해 기본 과제로 전환했습니다.",
      });
    }

    const assignment = await persistAiAssignmentSuccess({
      runId,
      userId,
      lessonId: lesson.metadata.id,
      difficulty: input.difficulty,
      spec: result.output,
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      latencyMs: Date.now() - startedAt,
    });
    return Response.json({ assignmentId: assignment.id, source: "ai" });
  } catch (error) {
    if (reservedRunId) {
      try {
        await finishAiRun({
          id: reservedRunId,
          userId,
          status: "failed",
          latencyMs: Date.now() - startedAt,
          errorCode: "ROUTE_PROCESSING_FAILED",
        });
      } catch {
        // The original request failure remains the primary error.
      }
    }
    return apiErrorResponse(error, "과제를 만들지 못했습니다.");
  }
}
