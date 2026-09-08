import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
const repository = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);
const output = execFileSync(
  process.execPath,
  ["--import", "tsx", "learning-labs/week-07/setup.ts", "07"],
  { cwd: repository, encoding: "utf8" },
);
process.stdout.write(output);
console.log(
  "아직 Week07 시작 상태입니다. guided frontend 통합 교재의 apply.ts list → form 단계를 순서대로 수행하세요.",
);
