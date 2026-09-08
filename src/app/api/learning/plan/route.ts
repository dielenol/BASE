import { revalidatePath } from "next/cache";

import { assertSameOrigin, jsonError, PublicHttpError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { learningPlanSchema, planLearningTask } from "@/modules/learning/planning";
import { getDateKey } from "@/modules/tasks/domain";
import { getLessonBySlug } from "@learning/lib/content/registry";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = learningPlanSchema.parse(await request.json());
    const lesson = getLessonBySlug(input.lessonSlug);
    if (!lesson) throw new PublicHttpError(404, "LESSON_NOT_FOUND", "수업을 찾을 수 없습니다.");
    const result = await planLearningTask(user.id, input, lesson.metadata, getDateKey(new Date(), user.timeZone));
    revalidatePath("/today");
    revalidatePath("/tasks");
    revalidatePath("/calendar");
    return Response.json(result, { status: result.reused ? 200 : 201 });
  } catch (error) {
    return jsonError(error);
  }
}
