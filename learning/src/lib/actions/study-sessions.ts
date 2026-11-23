"use server";

import { revalidatePath } from "next/cache";

import { requireOwnerResource } from "@learning/lib/auth/owner";
import { deleteStudySession, getLearningCalendar, updateStudySession } from "@learning/lib/db/history";
import { studySessionIdentitySchema, studySessionInputSchema } from "@learning/lib/domain/calendar";
import { userFacingError } from "@learning/lib/errors/user-facing-error";
import { actionFailure, actionSuccess, type ActionState } from "./state";

export async function updateStudySessionAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const userId = await requireOwnerResource();
    const identity = studySessionIdentitySchema.parse(Object.fromEntries(formData));
    const input = studySessionInputSchema.parse(Object.fromEntries(formData));
    const { today } = await getLearningCalendar(userId);
    if (input.studiedOn > today) throw userFacingError("학습 날짜는 오늘 이전으로 선택하세요.");
    await updateStudySession(userId, identity, input);
    revalidateStudyHistory();
    return actionSuccess("학습 시간 기록을 수정했습니다.");
  } catch (error) {
    return actionFailure(error);
  }
}

export async function deleteStudySessionAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const userId = await requireOwnerResource();
    const identity = studySessionIdentitySchema.parse(Object.fromEntries(formData));
    await deleteStudySession(userId, identity);
    revalidateStudyHistory();
    return actionSuccess("학습 시간 기록을 삭제했습니다. 풀이와 과제 증거는 유지됩니다.");
  } catch (error) {
    return actionFailure(error);
  }
}

function revalidateStudyHistory() {
  for (const path of ["/learning", "/learning/review", "/today", "/review"]) revalidatePath(path);
  // Language hub, roadmap and week pages all read the linked study rows.
  // Layout paths follow the route file structure, including the `(app)` route group.
  revalidatePath("/(app)/learning/languages", "layout");
}
