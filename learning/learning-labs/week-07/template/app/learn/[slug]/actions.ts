"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getLesson } from "../../../lib/lessons";
import { requireOwner } from "../../../lib/owner";
import { saveProgress } from "../../../lib/store";
const inputSchema = z.object({
  lessonId: z.string().min(1),
  status: z.enum(["started", "completed"]),
});
export async function updateProgress(formData: FormData) {
  const userId = await requireOwner();
  const { lessonId, status } = inputSchema.parse(Object.fromEntries(formData));
  if (!(await getLesson(lessonId))) throw new Error("없는 레슨입니다.");
  await saveProgress(userId, lessonId, status);
  revalidatePath(`/learn/${lessonId}`);
}
