"use server";

import { revalidatePath } from "next/cache";

import { requireOwnerResource } from "@learning/lib/auth/owner";
import { getCodingTestProblemById } from "@learning/lib/coding-tests/registry";
import { codingTestAttemptInputSchema } from "@learning/lib/coding-tests/schemas";
import { recordCodingTestAttempt } from "@learning/lib/db/coding-test-mutations";
import { getLearningCalendar } from "@learning/lib/db/history";
import { userFacingError } from "@learning/lib/errors/user-facing-error";
import type { ActionState } from "./state";
import { actionFailure, actionSuccess } from "./state";

export async function saveCodingTestAttemptAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const userId = await requireOwnerResource();
    const input = codingTestAttemptInputSchema.parse({
      problemId: formData.get("problemId"),
      idempotencyKey: formData.get("idempotencyKey"),
      result: formData.get("result"),
      language: formData.get("language"),
      durationMinutes: formData.get("durationMinutes"),
      solutionUrl: String(formData.get("solutionUrl") ?? ""),
      approach: formData.get("approach"),
      timeComplexity: formData.get("timeComplexity"),
      spaceComplexity: formData.get("spaceComplexity"),
      testEvidence: formData.get("testEvidence"),
      reflection: formData.get("reflection"),
    });
    const problem = getCodingTestProblemById(input.problemId);
    if (!problem) throw userFacingError("코딩 테스트 문제를 찾을 수 없습니다.");
    const { today } = await getLearningCalendar(userId);

    const { duplicate } = await recordCodingTestAttempt({
      userId,
      unitId: problem.unitId,
      studiedOn: today,
      attempt: input,
    });

    revalidatePath("/learning");
    revalidatePath("/learning/review");
    revalidatePath("/today");
    revalidatePath("/review");
    revalidatePath("/learning/coding-tests");
    revalidatePath(`/learning/coding-tests/${problem.unitSlug}`);
    revalidatePath(`/learning/coding-tests/${problem.unitSlug}/${problem.slug}`);
    return actionSuccess(
      duplicate
        ? "이미 저장된 동일한 풀이 요청입니다. 기존 기록과 학습 시간을 유지했습니다."
        : input.result === "solved"
          ? "풀이 증거를 저장했습니다. 3·7·14·30일 복습 주기에 반영됩니다."
          : "시도 기록을 저장했습니다. 내일 다시 풀 수 있도록 복습 큐에 넣었습니다.",
    );
  } catch (error) {
    return actionFailure(error);
  }
}
