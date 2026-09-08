import postgres from "postgres";
import { workshopDatabaseUrl } from "./database-url";

const clients = globalThis as typeof globalThis & {
  workshopSql?: ReturnType<typeof postgres>;
};
function db() {
  return (clients.workshopSql ??= postgres(workshopDatabaseUrl(), { max: 3 }));
}
export async function getProgress(
  userId: string,
  lessonId: string,
  scenario?: string,
) {
  if (scenario === "slow")
    await new Promise((resolve) => setTimeout(resolve, 1800));
  // Exercises the actual database error path, without taking another server down.
  if (scenario === "db-error") await db()`select 1 / 0`;
  const rows =
    await db()`select status from workshop_progress where user_id=${userId} and lesson_id=${lessonId}`;
  return (
    (rows[0]?.status as "started" | "completed" | undefined) ?? "not_started"
  );
}
export async function saveProgress(
  userId: string,
  lessonId: string,
  status: "started" | "completed",
) {
  await db()`insert into workshop_progress (user_id, lesson_id, status) values (${userId}, ${lessonId}, ${status})
    on conflict (user_id, lesson_id) do update set status=excluded.status, updated_at=now()`;
}
