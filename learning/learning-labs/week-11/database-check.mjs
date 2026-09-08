import assert from "node:assert/strict";
import postgres from "postgres";
import { requireLocalTestDatabaseUrl } from "../../tests/helpers/local-database.ts";
const sql = postgres(
  requireLocalTestDatabaseUrl(process.env.DATABASE_URL ?? ""),
  {
    max: 1,
  },
);
try {
  await sql`CREATE TEMP TABLE lab_submissions (id integer PRIMARY KEY, summary text NOT NULL)`;
  await sql.begin(async (tx) => {
    await assert.rejects(
      tx.savepoint(async (savepoint) => {
        await savepoint`INSERT INTO lab_submissions VALUES (1, '첫 증거')`;
        await savepoint`INSERT INTO lab_submissions VALUES (1, '중복으로 실패')`;
      }),
      (error) => error.code === "23505",
    );
    const [afterFailure] =
      await tx`SELECT count(*)::int AS count FROM lab_submissions`;
    assert.equal(afterFailure.count, 0);
    await tx`INSERT INTO lab_submissions VALUES (1, '복구된 증거')`;
  });
  const [afterRetry] =
    await sql`SELECT count(*)::int AS count FROM lab_submissions`;
  assert.equal(afterRetry.count, 1);
  console.log(
    "PASS: PostgreSQL failed savepoint=0 rows; retry=1 row; TEMP removed on close",
  );
} finally {
  await sql.end();
}
