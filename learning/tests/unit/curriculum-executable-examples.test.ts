import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import { describe, expect, it } from "vitest";

const directory = path.join(process.cwd(), "content/curriculum");
const require = createRequire(import.meta.url);
const tsxCli = path.join(path.dirname(require.resolve("tsx/package.json")), "dist/cli.mjs");

function firstExperiment(week: string, language: string) {
  const file = readdirSync(directory).find((name) =>
    name.startsWith(`week-${week}-`),
  );
  if (!file) throw new Error(`Missing lesson ${week}`);
  const source = readFileSync(path.join(directory, file), "utf8");
  const section = source
    .split("## 직접 실행할 준비와 첫 실험")[1]
    ?.split("## 실습 전 ")[0];
  const code = section?.match(
    new RegExp("```" + language + "\\n([\\s\\S]*?)```"),
  )?.[1];
  if (!code)
    throw new Error(`Missing executable ${language} experiment: ${file}`);
  return code;
}

function runJavaScript(week: string) {
  return execFileSync(process.execPath, ["--input-type=module"], {
    input: firstExperiment(week, "js"),
    encoding: "utf8",
    timeout: 10_000,
  });
}

function runTypeScript(week: string) {
  return execFileSync(
    process.execPath,
    [
      tsxCli,
      "--eval",
      firstExperiment(week, "ts"),
    ],
    { encoding: "utf8", timeout: 10_000 },
  );
}

describe("learner-facing executable examples", () => {
  it("demonstrates scope, separate closure state, and asynchronous ordering", () => {
    expect(runJavaScript("03-01")).toContain("'바깥', 'AX'");
    expect(runJavaScript("03-02")).toContain("1 2 1");
    expect(runJavaScript("04-01")).toMatch(
      /A 동기 시작\nB 동기 끝\nC Promise\nD 타이머/,
    );
  });

  it.each(["04-02"])(
    "runs the lesson %s assertions without invented fixtures",
    (week) => {
      expect(runJavaScript(week)).toContain("fail 0");
    },
  );

  it("rejects malformed and forbidden inputs before the example save", () => {
    expect(runTypeScript("05-01")).toContain(
      "25분 저장\n시간을 입력하세요\n저장 완료",
    );
    expect(runTypeScript("05-02")).toContain(
      "허용\ntitle\nurl\n타입 단언은 실제 값을 바꾸지 않음",
    );
    expect(runTypeScript("08-01")).toContain(
      "로그인 필요 0\n입력 형식 오류 0\n하루 최대 600분 0\n저장 성공 1",
    );
  });

  // Complete Week 11–16 module assertions run through pnpm test:labs,
  // using Node's runner. They must not be collected as Vitest test modules.
});
