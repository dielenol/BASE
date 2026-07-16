import { getPool } from "../src/db/client";
import { cleanupRecurringTaskCopies } from "../src/modules/tasks/recurrence";

const apply = process.argv.includes("--apply");
const userFlagIndex = process.argv.indexOf("--user");
const userId =
  userFlagIndex >= 0 ? process.argv[userFlagIndex + 1] : undefined;

if (userFlagIndex >= 0 && !userId) {
  throw new Error("--user 뒤에 사용자 UUID를 입력해주세요.");
}

const report = await cleanupRecurringTaskCopies({ apply, userId });
console.log(JSON.stringify(report, null, 2));
await getPool().end();
