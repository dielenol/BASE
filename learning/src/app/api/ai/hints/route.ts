import { createTextStreamResponse, streamText } from "ai";
import { z } from "zod";

import { ownerErrorResponse, requireOwnerResource } from "@learning/lib/auth/owner";
import {
  AI_PROMPT_VERSIONS,
  getAiModel,
  getServerAiLimit,
  safeAiErrorCode,
} from "@learning/lib/ai/config";
import { buildHintPrompt, buildStaticHint } from "@learning/lib/ai/prompts";
import { toSafeHintTextStream } from "@learning/lib/ai/hint-stream";
import { getLessonById } from "@learning/lib/content/registry";
import {
  finishAiRun,
  getAssignment,
  getUserSettings,
  recordAiRun,
  reserveAiRun,
} from "@learning/lib/db/queries";
import { apiErrorResponse } from "@learning/lib/http/api-error-response";

const requestSchema = z.object({
  assignmentId: z.uuid(),
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  learnerQuestion: z.string().max(1200).default(""),
});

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
    const assignment = await getAssignment(userId, input.assignmentId);
    if (!assignment)
      return Response.json(
        { error: "과제를 찾을 수 없습니다." },
        { status: 404 },
      );
    const lesson = getLessonById(assignment.lessonId);
    if (!lesson)
      return Response.json(
        { error: "lesson을 찾을 수 없습니다." },
        { status: 404 },
      );

    const settings = await getUserSettings(userId);
    const limit = Math.min(settings?.dailyAiLimit ?? 20, getServerAiLimit());
    const gatewayConfigured = Boolean(
      process.env.AI_GATEWAY_API_KEY && process.env.AI_MODEL,
    );
    const modelId = process.env.AI_MODEL ?? "not-configured";
    if (!gatewayConfigured) {
      await recordAiRun({
        userId,
        purpose: "hint",
        modelId: process.env.AI_MODEL ?? "not-configured",
        promptVersion: AI_PROMPT_VERSIONS.hint,
        status: "fallback",
        countsTowardLimit: false,
        latencyMs: Date.now() - startedAt,
        errorCode: "GATEWAY_NOT_CONFIGURED",
      });
      return new Response(buildStaticHint(assignment.spec, input.level), {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "X-AI-Fallback": "true",
        },
      });
    }

    const runId = await reserveAiRun({
      userId,
      purpose: "hint",
      modelId,
      promptVersion: AI_PROMPT_VERSIONS.hint,
      limit,
    });
    if (!runId) {
      await recordAiRun({
        userId,
        purpose: "hint",
        modelId,
        promptVersion: AI_PROMPT_VERSIONS.hint,
        status: "fallback",
        countsTowardLimit: false,
        latencyMs: Date.now() - startedAt,
        errorCode: "DAILY_LIMIT",
      });
      return new Response(buildStaticHint(assignment.spec, input.level), {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "X-AI-Fallback": "true",
        },
      });
    }
    reservedRunId = runId;

    let finalized = false;
    async function finalizeRun(input: Parameters<typeof finishAiRun>[0]) {
      if (finalized) return;
      finalized = true;
      try {
        await finishAiRun(input);
      } catch (error) {
        console.error("ai_hint_run_finalize_failed", {
          runId,
          errorName: error instanceof Error ? error.name : "UnknownError",
        });
      }
    }

    const result = streamText({
      model: getAiModel(),
      ...buildHintPrompt({
        lesson: lesson.metadata,
        assignment: assignment.spec,
        level: input.level,
        learnerQuestion: input.learnerQuestion,
      }),
      maxOutputTokens: 450,
      temperature: 0,
      abortSignal: request.signal,
      onEnd: async ({ usage: tokenUsage }) => {
        await finalizeRun({
          id: runId,
          userId,
          status: "succeeded",
          inputTokens: tokenUsage.inputTokens,
          outputTokens: tokenUsage.outputTokens,
          latencyMs: Date.now() - startedAt,
        });
      },
      onError: async ({ error }) => {
        await finalizeRun({
          id: runId,
          userId,
          status: "failed",
          latencyMs: Date.now() - startedAt,
          errorCode: safeAiErrorCode(error),
        });
      },
      onAbort: async () => {
        await finalizeRun({
          id: runId,
          userId,
          status: "failed",
          latencyMs: Date.now() - startedAt,
          errorCode: "CLIENT_ABORTED",
        });
      },
    });

    return createTextStreamResponse({
      stream: toSafeHintTextStream(result.stream),
    });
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
    return apiErrorResponse(error, "힌트를 만들지 못했습니다.");
  }
}
