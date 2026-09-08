import postgres from "postgres";
import { frontendDatabaseUrl } from "./frontend-database-url";
import {
  lessonMetadata,
  validateProgress,
  type LessonRow,
} from "./frontend-contract";
const clients = globalThis as typeof globalThis & {
  frontendSql?: ReturnType<typeof postgres>;
};
const db = () =>
  (clients.frontendSql ??= postgres(frontendDatabaseUrl(), { max: 3 }));
export async function listLessons(
  userId: string,
  scenario?: string,
): Promise<LessonRow[]> {
  if (scenario === "slow")
    await new Promise((resolve) => setTimeout(resolve, 1800));
  if (scenario === "db-error") await db()`select 1 / 0`;
  const rows =
    await db()`select lesson_id, status, minutes, version from workshop_frontend_progress where user_id=${userId}`;
  return lessonMetadata.map((lesson) => {
    const row = rows.find((value) => value.lesson_id === lesson.id);
    return {
      ...lesson,
      status: row?.status ?? "not_started",
      minutes: row?.minutes ?? 0,
      version: row?.version ?? 0,
    };
  });
}
export async function submitProgress(userId: string, raw: unknown) {
  const result = validateProgress(raw);
  if (!result.success)
    return { ok: false as const, writes: 0, fieldErrors: result.fieldErrors };
  const { lessonId, minutes } = result.data;
  // One row per owner/lesson. Repeating the same value does not accumulate time or increment version.
  const changed =
    await db()`insert into workshop_frontend_progress (user_id, lesson_id, minutes, status)
    values (${userId}, ${lessonId}, ${minutes}, 'completed')
    on conflict (user_id, lesson_id) do update set minutes=excluded.minutes, status=excluded.status,
      version=workshop_frontend_progress.version + 1
    where workshop_frontend_progress.minutes is distinct from excluded.minutes or workshop_frontend_progress.status is distinct from excluded.status
    returning lesson_id`;
  return { ok: true as const, writes: changed.length, fieldErrors: {} };
}
