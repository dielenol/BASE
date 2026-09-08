import { readFile } from "node:fs/promises";
import postgres from "postgres";
import { frontendDatabaseUrl } from "./template/lib/frontend-database-url";
if (
  !["preview", "production"].includes(
    process.env.WORKSHOP_DATABASE_MODE ?? "",
  ) ||
  !process.env.WORKSHOP_DATABASE_URL
)
  throw new Error("배포 전용 mode와 DB URL을 지정하세요.");
const sql = postgres(frontendDatabaseUrl(), { max: 1 });
try {
  await sql.unsafe(
    await readFile(new URL("./init.sql", import.meta.url), "utf8"),
  );
  const [{ count }] =
    await sql`select count(*)::int as count from workshop_frontend_progress`;
  console.log({
    table: "workshop_frontend_progress",
    rows: count,
    mode: process.env.WORKSHOP_DATABASE_MODE,
  });
} finally {
  await sql.end();
}
