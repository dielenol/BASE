"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireOwnerResource } from "@learning/lib/auth/owner";
import { careerStoryInputSchema } from "@learning/lib/career/schemas";
import { getCareerStoryPrompt } from "@learning/lib/career/story-prompts";
import { getDb } from "@learning/lib/db/client";
import { careerStories } from "@learning/lib/db/schema";
import { recordGlossaryRecall } from "@learning/lib/db/glossary-mutations";
import { userFacingError } from "@learning/lib/errors/user-facing-error";
import { getGlossaryEntry } from "@learning/lib/content/glossary";
import { actionFailure, actionSuccess, type ActionState } from "./state";

export async function saveCareerStoryAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const userId = await requireOwnerResource();
    const input = careerStoryInputSchema.parse({
      promptId: formData.get("promptId"),
      situation: formData.get("situation"),
      alternatives: formData.get("alternatives"),
      decision: formData.get("decision"),
      evidence: formData.get("evidence"),
      outcome: formData.get("outcome"),
      remainingRisk: formData.get("remainingRisk"),
      sourceNote: String(formData.get("sourceNote") ?? ""),
    });

    if (!getCareerStoryPrompt(input.promptId)) {
      throw userFacingError("존재하지 않는 면접 질문입니다.");
    }

    const { promptId, sourceNote, ...fields } = input;
    await getDb()
      .insert(careerStories)
      .values({ userId, promptId, sourceNote: sourceNote || null, ...fields })
      .onConflictDoUpdate({
        target: [careerStories.userId, careerStories.promptId],
        set: {
          ...fields,
          sourceNote: sourceNote || null,
          updatedAt: new Date(),
        },
      });

    revalidatePath("/learning/career/evidence-bank");
    return actionSuccess("증거 카드를 저장했습니다.");
  } catch (error) {
    return actionFailure(error);
  }
}

export async function recordGlossaryRecallAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const userId = await requireOwnerResource();
    const input = z
      .object({
        termId: z.string().min(1).max(80),
        result: z.enum(["again", "recalled"]),
      })
      .parse({
        termId: formData.get("termId"),
        result: formData.get("result"),
      });

    if (!getGlossaryEntry(input.termId)) {
      throw userFacingError("존재하지 않는 용어입니다.");
    }

    await recordGlossaryRecall({ userId, ...input });

    revalidatePath("/learning/glossary");
    revalidatePath("/learning");
    return actionSuccess(
      input.result === "recalled"
        ? "설명했습니다. 다음 복습 일정으로 넘겼습니다."
        : "다시 볼 목록에 두었습니다. 내일 다시 나타납니다.",
    );
  } catch (error) {
    return actionFailure(error);
  }
}
