import { z } from "zod";

import { ownerErrorResponse, requireOwnerResource } from "@learning/lib/auth/owner";
import {
  AI_PROMPT_VERSIONS,
  getServerAiLimit,
  safeAiErrorCode,
} from "@learning/lib/ai/config";
import { generateFeedbackReport } from "@learning/lib/ai/generate";
import { buildFeedbackPrompt, feedbackFallback } from "@learning/lib/ai/prompts";
import { getLessonById } from "@learning/lib/content/registry";
import {
  finishAiRun,
  getAssignment,
  getLatestSubmission,
  getUserSettings,
  recordAiRun,
  reserveAiRun,
  saveFeedback,
} from "@learning/lib/db/queries";
import { apiErrorResponse } from "@learning/lib/http/api-error-response";

const requestSchema = z.object({ assignmentId: z.uuid() });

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
    const [assignment, submission, settings] = await Promise.all([
      getAssignment(userId, input.assignmentId),
      getLatestSubmission(userId, input.assignmentId),
      getUserSettings(userId),
    ]);
    if (!assignment || !submission) {
      return Response.json(
        { error: "제출된 과제를 찾을 수 없습니다." },
        { status: 404 },
      );
    }
    const lesson = getLessonById(assignment.lessonId);
    if (!lesson)
      return Response.json(
        { error: "lesson을 찾을 수 없습니다." },
        { status: 404 },
      );

    const limit = Math.min(settings?.dailyAiLimit ?? 20, getServerAiLimit());
    const modelId = process.env.AI_MODEL ?? "not-configured";
    const gatewayConfigured = Boolean(
      process.env.AI_GATEWAY_API_KEY && process.env.AI_MODEL,
    );
    if (!gatewayConfigured) {
      const fallback = feedbackFallback(assignment.spec.acceptanceCriteria);
      await saveFeedback({
        userId,
        submissionId: submission.id,
        feedback: fallback,
      });
      await recordAiRun({
        userId,
        purpose: "feedback",
        modelId,
        promptVersion: AI_PROMPT_VERSIONS.feedback,
        status: "fallback",
        countsTowardLimit: false,
        latencyMs: Date.now() - startedAt,
        errorCode: "GATEWAY_NOT_CONFIGURED",
      });
      return Response.json({ feedback: fallback, source: "fallback" });
    }

    const runId = await reserveAiRun({
      userId,
      purpose: "feedback",
      modelId,
      promptVersion: AI_PROMPT_VERSIONS.feedback,
      limit,
    });
    if (!runId) {
      return Response.json(
        { error: "오늘의 AI 사용 한도에 도달했습니다." },
        { status: 429 },
      );
    }
    reservedRunId = runId;

    let result: Awaited<ReturnType<typeof generateFeedbackReport>>;
    try {
      result = await generateFeedbackReport(
        buildFeedbackPrompt({
          lesson: lesson.metadata,
          assignment: assignment.spec,
          submission,
        }),
        assignment.spec.acceptanceCriteria,
      );
    } catch (error) {
      const fallback = feedbackFallback(assignment.spec.acceptanceCriteria);
      await saveFeedback({
        userId,
        submissionId: submission.id,
        feedback: fallback,
      });
      await finishAiRun({
        id: runId,
        userId,
        status: "fallback",
        latencyMs: Date.now() - startedAt,
        errorCode: safeAiErrorCode(error),
      });
      return Response.json({ feedback: fallback, source: "fallback" });
    }

    await saveFeedback({
      userId,
      submissionId: submission.id,
      feedback: result.output,
    });
    await finishAiRun({
      id: runId,
      userId,
      status: "succeeded",
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      latencyMs: Date.now() - startedAt,
      responseJson: result.output,
    });
    return Response.json({ feedback: result.output });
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
    return apiErrorResponse(error, "피드백을 만들지 못했습니다.");
  }
}
