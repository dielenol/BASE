import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import {
  defaultWorkshopUrl,
  workshopDatabaseUrl,
} from "../week-07/database-url";
import { submit } from "./submission";

const url = workshopDatabaseUrl(
  process.env.WORKSHOP_DATABASE_URL ?? `${defaultWorkshopUrl}_race`,
);
const a = postgres(url, { max: 1 }),
  b = postgres(url, { max: 1 });
const schema = `w10_${randomUUID().replaceAll("-", "")}`;
let created = false;
try {
  const [[pidA], [pidB]] = await Promise.all([
    a`select pg_backend_pid() as pid`,
    b`select pg_backend_pid() as pid`,
  ]);
  assert.notEqual(pidA.pid, pidB.pid);
  await a`create schema ${a(schema)}`;
  created = true;
  await a`create table ${a(`${schema}.assignments`)} (id uuid primary key, user_id text not null, status text not null check(status in ('assigned','submitted')))`;
  await a`create table ${a(`${schema}.submissions`)} (
    id uuid primary key default gen_random_uuid(), user_id text not null,
    assignment_id uuid not null references ${a(`${schema}.assignments`)}(id), request_key uuid not null, answer text not null,
    unique(user_id,assignment_id,request_key))`;
  const assignmentId = randomUUID(),
    failId = randomUUID(),
    claimId = randomUUID();
  await a`insert into ${a(`${schema}.assignments`)} (id,user_id,status) values
    (${assignmentId},'alice','assigned'),(${failId},'alice','assigned'),(${claimId},'alice','assigned')`;
  const input = {
    userId: "alice",
    assignmentId,
    requestKey: randomUUID(),
    answer: "HTTP는 요청과 응답",
  };

  // Hold the first row update open until the second connection is ready to compete.
  let updated!: () => void;
  const firstUpdated = new Promise<void>((resolve) => {
    updated = resolve;
  });
  let release!: () => void;
  const mayCommit = new Promise<void>((resolve) => {
    release = resolve;
  });
  let blockedByA!: () => Promise<boolean>;
  const first = a.begin(async (tx) => {
    const result =
      await tx`update ${tx(`${schema}.assignments`)} set status='submitted' where id=${claimId} and status='assigned' returning id`;
    blockedByA = async () => {
      const [row] =
        await tx`select ${pidA.pid} = any(pg_blocking_pids(${pidB.pid})) as blocked`;
      return Boolean(row.blocked);
    };
    updated();
    await mayCommit;
    return result.length;
  });
  await Promise.race([firstUpdated, first.then(() => undefined)]);
  const second = b`update ${b(`${schema}.assignments`)} set status='submitted' where id=${claimId} and status='assigned' returning id`;
  // .then starts the lazy postgres query while A still owns the row lock.
  const secondResult = second.then((rows) => rows.length);
  let observedLockWait = false;
  try {
    for (let attempt = 0; attempt < 200; attempt++) {
      if (await blockedByA()) {
        observedLockWait = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  } finally {
    release();
  }
  assert.deepEqual(await Promise.all([first, secondResult]), [1, 0]);
  assert.equal(
    observedLockWait,
    true,
    "B가 A의 행 잠금을 기다리는 상태를 관찰해야 합니다.",
  );
  console.log(
    `PASS: separate DB connections (${pidA.pid}, ${pidB.pid}); observed B waiting for A; conditional UPDATE affected rows 1 / 0`,
  );

  const receipts = await Promise.all([
    submit(a, schema, input),
    submit(b, schema, input),
  ]);
  assert.equal(receipts[0].id, receipts[1].id);
  assert.deepEqual(receipts.map((receipt) => receipt.reused).sort(), [
    false,
    true,
  ]);
  const [stored] =
    await a`select count(*)::int as count from ${a(`${schema}.submissions`)} where assignment_id=${assignmentId}`;
  const [assignment] =
    await a`select status from ${a(`${schema}.assignments`)} where id=${assignmentId}`;
  assert.equal(stored.count, 1);
  assert.equal(assignment.status, "submitted");
  await assert.rejects(
    submit(a, schema, { ...input, answer: "다른 답안" }),
    /같은 요청 키/,
  );
  console.log(
    "PASS: concurrent retry returns the same submission id; 1 submission / submitted; mismatched payload rejected",
  );

  await assert.rejects(
    submit(
      a,
      schema,
      { ...input, assignmentId: failId, requestKey: randomUUID() },
      true,
    ),
    /연습용 중간 오류/,
  );
  const [partial] =
    await a`select count(*)::int as count from ${a(`${schema}.submissions`)} where assignment_id=${failId}`;
  const [unchanged] =
    await a`select status from ${a(`${schema}.assignments`)} where id=${failId}`;
  assert.equal(partial.count, 0);
  assert.equal(unchanged.status, "assigned");
  console.log(
    "PASS: injected failure rolls back both writes; 0 submissions / assigned",
  );

  await a`create table ${a(`${schema}.requests`)} (user_id integer not null, request_key text not null, created_at integer not null, unique(user_id,request_key))`;
  await a`insert into ${a(`${schema}.requests`)} select i%100,'key-'||i,i from generate_series(1,20000) i`;
  await a`analyze ${a(`${schema}.requests`)}`;
  const before =
    await a`explain analyze select * from ${a(`${schema}.requests`)} where user_id=7 order by created_at desc limit 10`;
  await a`create index on ${a(`${schema}.requests`)} (user_id,created_at)`;
  await a`analyze ${a(`${schema}.requests`)}`;
  const after =
    await a`explain analyze select * from ${a(`${schema}.requests`)} where user_id=7 order by created_at desc limit 10`;
  await assert.rejects(
    a`insert into ${a(`${schema}.requests`)} values(7,null,1)`,
    (error: unknown) => (error as { code: string }).code === "23502",
  );
  console.log(
    "BEFORE INDEX\n" + before.map((row) => row["QUERY PLAN"]).join("\n"),
  );
  console.log(
    "AFTER INDEX\n" + after.map((row) => row["QUERY PLAN"]).join("\n"),
  );
  console.log(
    "PASS: NULL request key rejected (23502); compare actual Scan/Sort/rows, not a promised speedup",
  );
} finally {
  try {
    if (created) await a`drop schema ${a(schema)} cascade`;
  } finally {
    await Promise.all([a.end(), b.end()]);
  }
}
