"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireOwnerResource } from "@learning/lib/auth/owner";
import { getAssignmentTemplate, getLessonById } from "@learning/lib/content/registry";
import { getLessonCheckQuestions } from "@learning/lib/content/check-questions";
import { submissionInputSchema, templateToSpec } from "@learning/lib/content/schemas";
import { getDb } from "@learning/lib/db/client";
import {
  requestAssignmentRevision,
  submitAssignmentEvidence,
  verifyAssignmentEvidence,
} from "@learning/lib/db/mutations";
import {
  createAssignment,
  hasPassedLessonCheck,
} from "@learning/lib/db/queries";
import { getLearningCalendar, saveLearningWeeklyReview } from "@learning/lib/db/history";
import { learningReviewInputSchema, studySessionInputSchema } from "@learning/lib/domain/calendar";
import { languageWeekLessonIdMessage, languageWeekLessonIdSchema } from "@learning/lib/languages/progress";
import {
  assignmentInstances,
  diagnosticAttempts,
  lessonCheckAttempts,
  lessonProgress,
  studySessions,
  users,
} from "@learning/lib/db/schema";
import { userFacingError } from "@learning/lib/errors/user-facing-error";
import {
  diagnosticQuestions,
  recommendModule,
  scoreDiagnostic,
} from "@learning/lib/diagnostic/questions";
import type { ActionState } from "./state";
import { actionFailure, actionSuccess } from "./state";

const idSchema = z.uuid();
// Only a manual log from a language week page carries lessonId; every other caller omits the field.
const manualStudySessionSchema = studySessionInputSchema.extend({ lessonId: languageWeekLessonIdSchema.optional() });

export async function updateLessonProgressAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const userId = await requireOwnerResource();
    const lessonId = z.string().min(1).parse(formData.get("lessonId"));
    const target = z
      .enum(["in_progress", "completed"])
      .parse(formData.get("status"));
    const lesson = getLessonById(lessonId);
    if (!lesson) throw userFacingError("lesson을 찾을 수 없습니다.");

    if (target === "completed") {
      const passedCheck = await hasPassedLessonCheck(userId, lessonId);
      if (!passedCheck) {
        throw userFacingError(
          "lesson 확인 문제를 통과한 뒤 완료할 수 있습니다.",
        );
      }
    }

    if (target === "completed" && lesson.assignment) {
      const [verified] = await getDb()
        .select({ id: assignmentInstances.id })
        .from(assignmentInstances)
        .where(
          and(
            eq(assignmentInstances.userId, userId),
            eq(assignmentInstances.lessonId, lessonId),
            eq(assignmentInstances.status, "verified"),
          ),
        )
        .limit(1);
      if (!verified) {
        throw userFacingError(
          "연결된 과제를 검증한 뒤 lesson을 완료할 수 있습니다.",
        );
      }
    }

    const now = new Date();
    await getDb()
      .insert(lessonProgress)
      .values({
        userId,
        lessonId,
        status: target,
        startedAt: now,
        completedAt: target === "completed" ? now : null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [lessonProgress.userId, lessonProgress.lessonId],
        set: {
          status: target,
          startedAt: sql`coalesce(${lessonProgress.startedAt}, excluded.started_at)`,
          completedAt: target === "completed" ? now : null,
          updatedAt: now,
        },
      });

    revalidatePath("/learning");
    revalidatePath("/learning/roadmap");
    revalidatePath(`/learning/learn/${lesson.metadata.slug}`);
    return actionSuccess(
      target === "completed"
        ? "lesson을 완료했습니다."
        : "학습을 시작했습니다.",
    );
  } catch (error) {
    return actionFailure(error);
  }
}

export async function submitLessonCheckAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const userId = await requireOwnerResource();
    const lessonId = z.string().min(1).parse(formData.get("lessonId"));
    const lesson = getLessonById(lessonId);
    const questions = getLessonCheckQuestions(lessonId);
    if (!lesson || !questions) {
      throw userFacingError("lesson 확인 문제를 찾을 수 없습니다.");
    }

    const answers = Object.fromEntries(
      questions.map((item) => [
        item.id,
        z.enum(["a", "b", "c"]).parse(formData.get(`answer:${item.id}`)),
      ]),
    );
    const feedback = questions.map((item) => ({
      questionId: item.id,
      correct: answers[item.id] === item.correctOptionId,
      correctOptionId: item.correctOptionId,
      explanation: item.explanation,
    }));
    const correctCount = feedback.filter((item) => item.correct).length;
    const score = Math.round((correctCount / questions.length) * 100);
    const passed = correctCount === questions.length;
    const now = new Date();
    const reviewDueAt = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);

    await getDb().transaction(async (tx) => {
      await tx.insert(lessonCheckAttempts).values({
        userId,
        lessonId,
        answers,
        score,
        passed,
      });

      if (passed) {
        await tx
          .insert(lessonProgress)
          .values({
            userId,
            lessonId,
            status: "in_progress",
            startedAt: now,
            reviewDueAt,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: [lessonProgress.userId, lessonProgress.lessonId],
            set: {
              startedAt: sql`coalesce(${lessonProgress.startedAt}, excluded.started_at)`,
              reviewDueAt,
              updatedAt: now,
            },
          });
      }
    });

    revalidatePath(`/learning/learn/${lesson.metadata.slug}`);
    revalidatePath("/learning");
    return {
      status: passed ? "success" : "error",
      message: passed
        ? "확인 문제를 통과했습니다. 3일 뒤 복습 큐에 다시 표시됩니다."
        : "아직 통과하지 못했습니다. 해설을 확인하고 다시 시도하세요.",
      lessonCheck: { score, passed, feedback },
    };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function completeOnboardingAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const userId = await requireOwnerResource();
    const checklist = ["runtime", "git", "database", "requirements"];
    if (!checklist.every((name) => formData.get(name) === "on")) {
      throw userFacingError("환경 확인 항목을 모두 직접 점검해 주세요.");
    }
    await getDb()
      .update(users)
      .set({ onboardingCompletedAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, userId));
    revalidatePath("/learning");
    revalidatePath("/learning/start");
    return actionSuccess("Week 0 준비를 완료했습니다.");
  } catch (error) {
    return actionFailure(error);
  }
}

export async function createTemplateAssignmentAction(formData: FormData) {
  let assignmentId: string;
  try {
    const userId = await requireOwnerResource();
    const templateId = z.string().min(1).parse(formData.get("templateId"));
    const template = getAssignmentTemplate(templateId);
    if (!template) throw userFacingError("기본 과제를 찾을 수 없습니다.");
    const lesson = getLessonById(template.lessonId);
    if (!lesson) throw userFacingError("과제의 lesson을 찾을 수 없습니다.");

    const assignment = await createAssignment({
      userId,
      templateId,
      lessonId: template.lessonId,
      source: "template",
      difficulty: template.difficulty,
      spec: templateToSpec(template, lesson.metadata),
    });
    assignmentId = assignment.id;
  } catch (error) {
    const state = actionFailure(error);
    redirect(`/learning/roadmap?error=${encodeURIComponent(state.message)}`);
  }

  redirect(`/learning/assignments/${assignmentId}`);
}

export async function saveSubmissionAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const userId = await requireOwnerResource();
    const input = submissionInputSchema.parse({
      assignmentId: formData.get("assignmentId"),
      idempotencyKey: formData.get("idempotencyKey"),
      repositoryUrl: formData.get("repositoryUrl") ?? "",
      commitUrl: formData.get("commitUrl") ?? "",
      pullRequestUrl: formData.get("pullRequestUrl") ?? "",
      implementationSummary: formData.get("implementationSummary"),
      codeExcerpt: formData.get("codeExcerpt") ?? "",
      testEvidence: formData.get("testEvidence"),
      reflection: formData.get("reflection"),
      criteriaChecks: formData.getAll("criteria").map(String),
    });

    const { duplicate } = await submitAssignmentEvidence(userId, input);

    revalidatePath(`/learning/assignments/${input.assignmentId}`);
    revalidatePath("/learning");
    return actionSuccess(
      duplicate
        ? "이미 저장된 동일한 제출 요청입니다. 기존 증거를 유지했습니다."
        : "제출 증거를 저장했습니다. 이제 AI 피드백 또는 사람 검증을 진행하세요.",
    );
  } catch (error) {
    return actionFailure(error);
  }
}

export async function requestRevisionAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const userId = await requireOwnerResource();
    const assignmentId = idSchema.parse(formData.get("assignmentId"));
    await requestAssignmentRevision(userId, assignmentId);
    revalidatePath(`/learning/assignments/${assignmentId}`);
    return actionSuccess("수정이 필요한 과제로 표시했습니다.");
  } catch (error) {
    return actionFailure(error);
  }
}

export async function verifyAssignmentAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const userId = await requireOwnerResource();
    const assignmentId = idSchema.parse(formData.get("assignmentId"));
    const { passedCheck } = await verifyAssignmentEvidence(
      userId,
      assignmentId,
    );

    revalidatePath(`/learning/assignments/${assignmentId}`);
    revalidatePath("/learning");
    revalidatePath("/learning/roadmap");
    return actionSuccess(
      passedCheck
        ? "사람의 검증으로 과제와 lesson을 완료했습니다."
        : "과제는 검증했습니다. lesson 확인 문제를 통과하면 학습 완료로 반영됩니다.",
    );
  } catch (error) {
    return actionFailure(error);
  }
}

export async function logStudySessionAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const userId = await requireOwnerResource();
    const { today } = await getLearningCalendar(userId);
    const parsed = manualStudySessionSchema.safeParse({
      ...Object.fromEntries(formData),
      studiedOn: formData.get("studiedOn") || today,
      note: formData.get("note") ?? "",
    });
    if (!parsed.success) {
      // lessonId is a hidden field, so its field error would never be shown; surface one fixed message for
      // every lessonId issue (a forged non-string value would otherwise show zod's English type error).
      if (parsed.error.issues.some((issue) => issue.path[0] === "lessonId")) throw userFacingError(languageWeekLessonIdMessage);
      throw parsed.error;
    }
    const input = parsed.data;
    if (input.studiedOn > today) throw userFacingError("학습 날짜는 오늘 이전으로 선택하세요.");

    await getDb()
      .insert(studySessions)
      .values({
        userId,
        ...input,
        source: "manual",
      });
    revalidatePath("/learning");
    revalidatePath("/learning/review");
    // Layout paths follow the route file structure, including the `(app)` route group.
    revalidatePath("/(app)/learning/languages", "layout");
    revalidatePath("/today");
    revalidatePath("/review");
    return actionSuccess("학습 시간을 기록했습니다.");
  } catch (error) {
    return actionFailure(error);
  }
}

export async function saveWeeklyReviewAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const userId = await requireOwnerResource();
    const { weekStart } = await getLearningCalendar(userId);
    const input = learningReviewInputSchema.parse({
      ...Object.fromEntries(formData),
      weekStart: formData.get("weekStart") || weekStart,
      baseUpdatedAt: formData.get("baseUpdatedAt") || undefined,
    });
    if (input.weekStart > weekStart) throw userFacingError("아직 시작하지 않은 주의 회고는 저장할 수 없습니다.");
    await saveLearningWeeklyReview(userId, input);
    revalidatePath("/learning");
    revalidatePath("/learning/review");
    revalidatePath("/learning/career", "layout");
    return actionSuccess(input.weekStart === weekStart ? "이번 주 회고를 저장했습니다." : "선택한 주의 회고를 저장했습니다.");
  } catch (error) {
    return actionFailure(error);
  }
}

export async function saveSettingsAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const userId = await requireOwnerResource();
    const input = z
      .object({
        displayName: z.string().min(1).max(60),
        weeklyGoalMinutes: z.coerce.number().int().min(60).max(3000),
        dailyAiLimit: z.coerce.number().int().min(0).max(100),
      })
      .parse({
        displayName: formData.get("displayName"),
        weeklyGoalMinutes: formData.get("weeklyGoalMinutes"),
        dailyAiLimit: formData.get("dailyAiLimit"),
      });

    await getDb()
      .update(users)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(users.id, userId));
    revalidatePath("/learning");
    revalidatePath("/learning/settings");
    return actionSuccess("학습 설정을 저장했습니다.");
  } catch (error) {
    return actionFailure(error);
  }
}

export async function saveDiagnosticAction(formData: FormData) {
  try {
    const userId = await requireOwnerResource();
    const values = Object.fromEntries(
      diagnosticQuestions.map((question) => [
        question.id,
        String(formData.get(question.id) ?? ""),
      ]),
    );
    if (Object.values(values).some((value) => !value)) {
      throw userFacingError("모든 진단 문항에 답해 주세요.");
    }
    const scores = scoreDiagnostic(values);
    const recommendedModuleId = recommendModule(scores);
    await getDb().insert(diagnosticAttempts).values({
      userId,
      scores,
      recommendedModuleId,
    });
  } catch (error) {
    const state = actionFailure(error);
    redirect(`/learning/diagnostic?error=${encodeURIComponent(state.message)}`);
  }

  redirect("/learning?diagnostic=complete");
}
