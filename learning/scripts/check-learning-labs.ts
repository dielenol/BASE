import { execFileSync } from "node:child_process";
import { readdir } from "node:fs/promises";
import path from "node:path";

async function filesUnder(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    if (
      ["node_modules", ".terraform", ".next", "artifacts"].includes(entry.name)
    )
      continue;
    const filename = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await filesUnder(filename)));
    else if (/\.test\.mjs$|checks\.mjs$/.test(entry.name)) files.push(filename);
  }
  return files;
}

const files = (await filesUnder("learning-labs"))
  .filter((filename) => filename !== "learning-labs/week-16/checks.mjs")
  .sort();
files.push("learning-labs/guided/web-language-tool/test/inspect-url.test.ts");
console.log(
  `학습용 Node 테스트 ${files.length}개 파일을 순서대로 실행합니다. DB·브라우저·외부 계정 실습은 별도 검증입니다.`,
);
execFileSync(
  process.execPath,
  ["--import", "tsx", "--test", "--test-concurrency=1", ...files],
  {
    stdio: "inherit",
    timeout: 120_000,
  },
);

const cliLab = "learning-labs/guided/web-language-tool";
console.log(
  "학습 CLI를 NodeNext로 빌드하고 실제 생성된 프로그램의 종료 상태를 확인합니다.",
);
execFileSync("pnpm", ["--dir", cliLab, "build"], {
  stdio: "inherit",
  timeout: 30_000,
});
execFileSync(process.execPath, [`${cliLab}/verify-build.mjs`], {
  stdio: "inherit",
  timeout: 30_000,
});
