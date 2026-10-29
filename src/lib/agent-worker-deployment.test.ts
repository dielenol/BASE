import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

import { expect, test } from "vitest";

const root = fileURLToPath(new URL("../../", import.meta.url));

function execute(command: string, args: string[]) {
  return new Promise<{ code: number; stdout: string; stderr: string }>((resolve) => {
    execFile(command, args, { cwd: root, timeout: 25_000, env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" } }, (error, stdout, stderr) => {
      resolve({ code: error ? typeof error.code === "number" ? error.code : -1 : 0, stdout, stderr });
    });
  });
}

test("the forced-command deployment behavior suite passes without network, Docker or database access", async () => {
  const result = await execute("python3", ["-m", "unittest", "discover", "-s", "tests/deployment", "-p", "test_agent_deploy.py"]);
  expect(result.code, result.stdout + result.stderr).toBe(0);
  expect(result.stderr).toContain("OK");
}, 30_000);

test("the agent deployment wrapper is valid bash", async () => {
  const result = await execute("bash", ["-n", "scripts/deploy-life-os-agent-worker.sh"]);
  expect(result.code, result.stderr).toBe(0);
});

test("agent deployment runs only after quality on main and uses isolated concurrency and scoped permissions", async () => {
  const workflow = await readFile(new URL("../../.github/workflows/ci.yml", import.meta.url), "utf8");
  const job = workflow.split("\n  deploy-agent-worker:\n")[1];
  expect(job).toBeDefined();
  expect(job).toContain("    needs: quality\n");
  const condition = job.match(/^    if: (.+)$/m)?.[1];
  expect(condition).toBeDefined();
  for (const [event, ref, manual, allowed] of [
    ["push", "refs/heads/main", false, true],
    ["push", "refs/heads/feature", true, false],
    ["pull_request", "refs/heads/main", true, false],
    ["workflow_dispatch", "refs/heads/main", true, true],
    ["workflow_dispatch", "refs/heads/main", false, false],
    ["workflow_dispatch", "refs/heads/feature", true, false],
  ] as const) {
    expect(runInNewContext(condition!, { github: { event_name: event, ref }, inputs: { deploy_agent_worker: manual } }, { timeout: 100 })).toBe(allowed);
  }
  expect(job).toContain("    environment: life-os-agent-worker-deploy\n");
  expect(job).toContain("    permissions:\n      contents: read\n      actions: read\n");
  expect(job).toContain("      group: life-os-agent-worker-production\n      cancel-in-progress: false\n");
  expect(job).toContain("persist-credentials: false");
  expect(job).toContain("GITHUB_TOKEN: ${{ github.token }}");
  expect(job).not.toContain("GH_TOKEN");
  expect(job).not.toContain("id-token: write");
});
