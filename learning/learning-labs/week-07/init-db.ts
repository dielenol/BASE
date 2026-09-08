import { readFile } from "node:fs/promises";
import postgres from "postgres";
import { workshopDatabaseUrl } from "./database-url";
const sql = postgres(workshopDatabaseUrl(), { max: 1 });
try {
  await sql.unsafe(
    await readFile(new URL("./init.sql", import.meta.url), "utf8"),
  );
  console.log("workshop_progress 준비 완료 (학습 서비스 DB는 사용하지 않음)");
} finally {
  await sql.end();
}
