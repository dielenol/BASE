import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
const sql = postgres("postgresql://lab:lab@127.0.0.1:55441/reliability_lab", {
  max: 3,
});
const run = randomUUID(),
  sender = run + "-a",
  recipient = run + "-b";
try {
  await sql`INSERT INTO accounts VALUES(${sender},100),(${recipient},0)`;
  await assert.rejects(
    sql`SELECT lab_transfer(${run + "-fail"},${sender},${recipient},30,true)`,
    /injected failure/,
  );
  assert.equal(
    (await sql`SELECT balance FROM accounts WHERE id=${sender}`)[0].balance,
    100,
  );
  assert.equal(
    (
      await sql`SELECT count(*)::int AS n FROM transfers WHERE id=${run + "-fail"}`
    )[0].n,
    0,
  );
  const race = await Promise.allSettled([
    sql`SELECT lab_transfer(${run + "-one"},${sender},${recipient},80)`,
    sql`SELECT lab_transfer(${run + "-two"},${sender},${recipient},80)`,
  ]);
  assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(race.filter((r) => r.status === "rejected").length, 1);
  const balances =
    await sql`SELECT id,balance FROM accounts WHERE id IN(${sender},${recipient}) ORDER BY id`;
  assert.deepEqual(
    balances.map((r) => r.balance),
    [20, 80],
  );
  const winner = (
    await sql`SELECT id FROM transfers WHERE from_id=${sender}`
  )[0].id;
  assert.equal(
    (await sql`SELECT lab_transfer(${winner},${sender},${recipient},80)`)[0]
      .lab_transfer,
    "duplicate",
  );
  await assert.rejects(
    sql`SELECT lab_transfer(${winner},${sender},${recipient},1)`,
    /idempotency conflict/,
  );
  await sql.reserve().then(async (db) => {
    try {
      await db`CREATE TEMP TABLE plan_lab AS SELECT n AS id,n%1000 AS user_id,repeat('x',80) AS payload FROM generate_series(1,50000) n`;
      await db`ANALYZE plan_lab`;
      const before =
        await db`EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) SELECT * FROM plan_lab WHERE user_id=7`;
      await db`CREATE INDEX ON plan_lab(user_id)`;
      await db`ANALYZE plan_lab`;
      const after =
        await db`EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) SELECT * FROM plan_lab WHERE user_id=7`;
      assert.ok(JSON.stringify(before).includes("Seq Scan"));
      assert.ok(/Index Scan|Bitmap/.test(JSON.stringify(after)));
      console.log(
        JSON.stringify(
          {
            race: race.map((r) => r.status),
            balances: balances.map((r) => r.balance),
            before: before[0]["QUERY PLAN"][0].Plan["Node Type"],
            after: after[0]["QUERY PLAN"][0].Plan["Node Type"],
            queryPlans: {
              before: before[0]["QUERY PLAN"][0],
              after: after[0]["QUERY PLAN"][0],
            },
            passed: true,
          },
          null,
          2,
        ),
      );
    } finally {
      db.release();
    }
  });
} finally {
  await sql.end();
}
