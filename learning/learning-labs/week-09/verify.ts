import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import {
  defaultWorkshopUrl,
  workshopDatabaseUrl,
} from "../week-07/database-url";
const db = postgres(
  workshopDatabaseUrl(
    process.env.WORKSHOP_DATABASE_URL ?? `${defaultWorkshopUrl}_migrations`,
  ),
  { max: 1 },
);
const userId = `verify-${randomUUID()}`;
const lessonA = `${userId}-a`,
  lessonB = `${userId}-b`;
let fixtureCreated = false;
try {
  await db`insert into workshop_users (id,name) values (${userId}, '검증용')`;
  fixtureCreated = true;
  await db`insert into workshop_lessons (id,title) values (${lessonA}, '첫 레슨'), (${lessonB}, '둘째 레슨')`;
  await db`insert into workshop_progress (user_id,lesson_id,status) values (${userId},${lessonA},'completed')`;
  await db`insert into workshop_sessions (user_id,lesson_id,minutes) values (${userId},${lessonA},25), (${userId},${lessonA},10)`;
  await assert.rejects(
    db`insert into workshop_progress (user_id,lesson_id,status) values (${userId},${lessonA},'completed')`,
    (error: unknown) => (error as { code: string }).code === "23505",
  );
  await assert.rejects(
    db`insert into workshop_progress (user_id,lesson_id,status) values (null,${lessonA},'completed')`,
    (error: unknown) => (error as { code: string }).code === "23502",
  );
  await assert.rejects(
    db`insert into workshop_progress (user_id,lesson_id,status) values ('missing-user',${lessonA},'completed')`,
    (error: unknown) => (error as { code: string }).code === "23503",
  );
  const rows =
    await db`select l.id, coalesce(p.status,'not_started') as status, coalesce(sum(s.minutes),0)::int as minutes
    from workshop_lessons l left join workshop_progress p on p.lesson_id=l.id and p.user_id=${userId}
    left join workshop_sessions s on s.lesson_id=l.id and s.user_id=${userId}
    where l.id in (${lessonA},${lessonB}) group by l.id,p.status order by l.id`;
  assert.deepEqual(
    rows.map((row) => [row.status, row.minutes]),
    [
      ["completed", 35],
      ["not_started", 0],
    ],
  );
  const [summary] = await db`select
    (select count(*)::int from workshop_progress where user_id=${userId} and status='completed') as completed,
    (select coalesce(sum(minutes),0)::int from workshop_sessions where user_id=${userId}) as minutes`;
  assert.deepEqual(
    { completed: summary.completed, minutes: summary.minutes },
    { completed: 1, minutes: 35 },
  );
  console.log(
    "PASS: per-user dashboard aggregate = completed 1 / minutes 35; no count inflation from session JOIN",
  );
  console.log(
    "PASS: duplicate 23505, NULL 23502, FK 23503; LEFT JOIN two lessons = completed/35 and not_started/0",
  );
} finally {
  try {
    if (fixtureCreated) {
      await db`delete from workshop_users where id=${userId}`;
      await db`delete from workshop_lessons where id in (${lessonA},${lessonB})`;
    }
  } finally {
    await db.end();
  }
}
