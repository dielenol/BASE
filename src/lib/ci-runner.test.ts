import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

import { expect, test } from "vitest";

const root = fileURLToPath(new URL("../../", import.meta.url));

function execute(command: string, args: string[]) {
  return new Promise<{ code: number; stdout: string; stderr: string }>((resolve) => {
    execFile(command, args, { cwd: root, timeout: 35_000, env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" } }, (error, stdout, stderr) => {
      resolve({ code: error ? typeof error.code === "number" ? error.code : -1 : 0, stdout, stderr });
    });
  });
}

test("temporary runner hooks and startup obey isolated-job policy and lifecycle", async () => {
  const result = await execute("python3", ["-m", "unittest", "discover", "-s", "tests/deployment", "-p", "test_ci_runner.py"]);
  expect(result.code, result.stdout + result.stderr).toBe(0);
  expect(result.stderr).toContain("OK");
}, 40_000);

test("immutable runner hooks parse as bash", async () => {
  for (const hook of ["ops/ci-runner/job-start.sh", "ops/ci-runner/job-complete.sh", "ops/ci-runner/network.sh"]) {
    const result = await execute("bash", ["-n", hook]);
    expect(result.code, result.stderr).toBe(0);
  }
});

test("only explicitly enabled main releases select isolated compute and its loopback database", async () => {
  const workflow = await readFile(new URL("../../.github/workflows/ci.yml", import.meta.url), "utf8");
  const quality = workflow.split("\n  quality:\n")[1].split("\n  deploy-worker:\n")[0];
  const runner = quality.match(/runs-on: \$\{\{ (.+) \}\}/)?.[1];
  const postgres = quality.match(/image: \$\{\{ (.+) \}\}/)?.[1];
  expect(runner).toBeDefined();
  expect(postgres).toBeDefined();
  for (const [event, ref, label, isolated] of [
    ["push", "refs/heads/main", "base-ci-isolated", true],
    ["workflow_dispatch", "refs/heads/main", "base-ci-isolated", true],
    ["pull_request", "refs/heads/main", "base-ci-isolated", false],
    ["pull_request_target", "refs/heads/main", "base-ci-isolated", false],
    ["push", "refs/heads/feature", "base-ci-isolated", false],
    ["push", "refs/heads/main", "", false],
    ["push", "refs/heads/main", "other-runner", false],
  ] as const) {
    const context = { github: { event_name: event, ref }, vars: { BASE_CI_RUNNER_LABEL: label } };
    expect(runInNewContext(runner!, context, { timeout: 100 })).toBe(isolated ? "base-ci-isolated" : "ubuntu-latest");
    expect(runInNewContext(postgres!, context, { timeout: 100 })).toBe(isolated ? "" : "postgres:17-alpine");
  }
});
