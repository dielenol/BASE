import { readFile } from "node:fs/promises";
import postgres from "postgres";
import { workshopDatabaseUrl } from "../../week-07/database-url";
const sql = postgres(workshopDatabaseUrl(), { max: 1 });
try {
  await sql.unsafe(
    await readFile(new URL("./init.sql", import.meta.url), "utf8"),
  );
  console.log(
    "workshop_frontend_progress 준비 완료; 기존 Week07 진도는 보존했습니다.",
  );
} finally {
  await sql.end();
}
