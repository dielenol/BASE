import "server-only";

import { and, eq, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";

import { getDb } from "@/db/client";
import { tasks } from "@/db/schema";
import { dateKeySchema } from "@/lib/validation";
import { PublicHttpError } from "@/lib/errors";

export const learningPlanSchema = z.object({
  lessonSlug: z.string().min(1).max(120),
  plannedOn: dateKeySchema,
  durationMinutes: z.number().int().min(5).max(240),
}).strict();

export async function planLearningTask(userId: string, input: z.infer<typeof learningPlanSchema>, lesson: { title: string; slug: string }, today: string) {
  if (input.plannedOn < today) throw new PublicHttpError(400, "PAST_LEARNING_PLAN", "오늘 이후 날짜를 선택해주세요.");
  const legacyNotes = `학습 수업: ${lesson.title}\n/learning/learn/${lesson.slug}\n\n할 일 완료는 공부 시간을 확보하고 수행했다는 기록입니다. 수업 확인·과제 검증과 실제 공부 시간은 학습 화면에서 기록하세요.`;
  const notes = legacyNotes.replace(`/learning/learn/${lesson.slug}`, `[수업 열기](/learning/learn/${lesson.slug})`);
  return getDb().transaction(async (tx) => {
    // Double clicks and network retries for the same lesson/day share one planning task.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`learning-plan:${userId}:${lesson.slug}:${input.plannedOn}`}, 0))`);
    const [existing] = await tx.select({ id: tasks.id, notes: tasks.notes }).from(tasks).where(and(eq(tasks.userId, userId), or(eq(tasks.notes, notes), eq(tasks.notes, legacyNotes)), eq(tasks.plannedOn, input.plannedOn), isNull(tasks.deletedAt), ne(tasks.status, "canceled"))).limit(1);
    if (existing) {
      if (existing.notes === legacyNotes) {
        await tx.update(tasks).set({ notes, updatedAt: new Date() }).where(and(eq(tasks.id, existing.id), eq(tasks.userId, userId), eq(tasks.notes, legacyNotes)));
      }
      return { taskId: existing.id, reused: true };
    }
    const [task] = await tx.insert(tasks).values({ userId, title: `${lesson.title} 학습`, notes, status: "active", plannedOn: input.plannedOn, durationMinutes: input.durationMinutes }).returning({ id: tasks.id });
    return { taskId: task.id, reused: false };
  });
}
