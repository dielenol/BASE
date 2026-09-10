import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

import { expect, test } from "vitest";

const repositoryRoot = fileURLToPath(new URL("../../", import.meta.url));
const script = fileURLToPath(new URL("../../scripts/deploy-life-os-worker.sh", import.meta.url));
const expectedRevision = "a".repeat(64);
const expectedReady = { status: 200, body: { ready: true, sourceRevision: expectedRevision } };
const staleReady = { status: 200, body: { ready: true, sourceRevision: "b".repeat(64) } };
const privateResponse = "fixture-private-response-must-not-be-logged";
const readyToken = "fixture-readiness-token-must-not-be-logged";
const webhookToken = "fixture-webhook-token-must-not-be-logged";

type ReadyResponse = { status: number; body: unknown } | "disconnect";

async function runShell(args: string[], env: Partial<NodeJS.ProcessEnv>) {
  return new Promise<{ code: number; stdout: string; stderr: string }>((resolve) => {
    execFile("bash", args, {
      cwd: repositoryRoot,
      timeout: 8_000,
      env: { ...process.env, ...env },
    }, (error, stdout, stderr) => {
      resolve({ code: error ? (typeof error.code === "number" ? error.code : -1) : 0, stdout, stderr });
    });
  });
}

async function runDeployment(options: {
  readiness: ReadyResponse[];
  force?: boolean | string;
  readinessTimeout?: string;
  webhookStatus?: number;
}) {
  const readinessHeaders: (string | undefined)[] = [];
  const webhookRequests: { event: string | string[] | undefined; body: unknown }[] = [];
  const server = createServer((request, response) => {
    if (request.url === "/readyz" && request.method === "GET") {
      readinessHeaders.push(request.headers.authorization);
      const reply = options.readiness[Math.min(readinessHeaders.length - 1, options.readiness.length - 1)];
      if (reply === "disconnect") {
        request.socket.destroy();
        return;
      }
      response.writeHead(reply.status, { "content-type": "application/json" });
      response.end(typeof reply.body === "string" ? reply.body : JSON.stringify(reply.body));
      return;
    }
    if (request.url === `/deploy?token=${webhookToken}` && request.method === "POST") {
      let body = "";
      request.setEncoding("utf8");
      request.on("data", (chunk) => { body += chunk; });
      request.on("end", () => {
        webhookRequests.push({ event: request.headers["x-github-event"], body: JSON.parse(body) });
        response.writeHead(options.webhookStatus ?? 200, { "content-type": "application/json" });
        response.end(JSON.stringify({ detail: privateResponse }));
      });
      return;
    }
    response.writeHead(404).end();
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing fixture server port");
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const result = await runShell([script], {
      DOKPLOY_WEBHOOK_URL: `${baseUrl}/deploy?token=${webhookToken}`,
      WORKER_READY_URL: `${baseUrl}/readyz`,
      WORKER_READY_TOKEN: readyToken,
      EXPECTED_SOURCE_REVISION: expectedRevision,
      FORCE_WORKER_DEPLOY: String(options.force ?? false),
      WORKER_READY_TIMEOUT_SECONDS: options.readinessTimeout ?? "1",
      GITHUB_REF: "refs/heads/main",
      GITHUB_SHA: "c".repeat(40),
      GITHUB_REPOSITORY: "fixture/life-os",
      // Keep these synthetic HTTP requests local even under a developer proxy.
      NO_PROXY: "127.0.0.1",
      no_proxy: "127.0.0.1",
    });
    expect(result.stdout + result.stderr).not.toContain(privateResponse);
    expect(result.stdout + result.stderr).not.toContain(readyToken);
    expect(result.stdout + result.stderr).not.toContain(webhookToken);
    expect(readinessHeaders.every((header) => header === `Bearer ${readyToken}`)).toBe(true);
    return { ...result, readinessHeaders, webhookRequests };
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test("an authenticated exact live revision skips the deployment webhook", async () => {
  const result = await runDeployment({ readiness: [expectedReady] });
  expect(result.code).toBe(0);
  expect(result.stdout).toContain("already ready");
  expect(result.readinessHeaders).toHaveLength(1);
  expect(result.webhookRequests).toHaveLength(0);
});

test("a stale live revision deploys even when the latest commit did not change worker files", async () => {
  const result = await runDeployment({ readiness: [staleReady, expectedReady] });
  expect(result.code).toBe(0);
  expect(result.readinessHeaders).toHaveLength(2);
  expect(result.webhookRequests).toEqual([{
    event: "push",
    body: {
      ref: "refs/heads/main",
      repository: { full_name: "fixture/life-os" },
      head_commit: { id: "c".repeat(40), message: "GitHub Actions life-os-worker deploy" },
      commits: [{ modified: ["apps/life-os-worker/package.json"] }],
    },
  }]);
  expect(result.stdout).toContain(`is ready at source revision ${expectedRevision}`);
});

test("an explicit force request redeploys an already matching revision", async () => {
  const result = await runDeployment({ readiness: [expectedReady], force: true });
  expect(result.code).toBe(0);
  expect(result.webhookRequests).toHaveLength(1);
  expect(result.readinessHeaders).toHaveLength(2);
});

test("an invalid force value fails before any HTTP request", async () => {
  const result = await runDeployment({ readiness: [expectedReady], force: "TRUE" });
  expect(result.code).toBe(1);
  expect(result.stdout).toContain("FORCE_WORKER_DEPLOY must be true or false");
  expect(result.readinessHeaders).toHaveLength(0);
  expect(result.webhookRequests).toHaveLength(0);
});

test.each(["0", "601", "1+1", "01", "invalid"])("an invalid readiness budget %s fails before any HTTP request", async (readinessTimeout) => {
  const result = await runDeployment({ readiness: [expectedReady], readinessTimeout });
  expect(result.code).toBe(1);
  expect(result.stdout).toContain("WORKER_READY_TIMEOUT_SECONDS must be between 1 and 600");
  expect(result.readinessHeaders).toHaveLength(0);
  expect(result.webhookRequests).toHaveLength(0);
});

test("the maximum readiness budget remains accepted", async () => {
  const result = await runDeployment({ readiness: [expectedReady], readinessTimeout: "600" });
  expect(result.code).toBe(0);
  expect(result.webhookRequests).toHaveLength(0);
});

test.each<ReadyResponse>([
  { status: 503, body: expectedReady.body },
  { status: 200, body: { ready: false, sourceRevision: expectedRevision } },
  { status: 200, body: privateResponse },
  "disconnect",
])("a non-ready or unreachable worker cannot be mistaken for a successful skip: %j", async (initial) => {
  const result = await runDeployment({ readiness: [initial, expectedReady] });
  expect(result.code).toBe(0);
  expect(result.webhookRequests).toHaveLength(1);
  expect(result.readinessHeaders).toHaveLength(2);
});

test.each([401, 403])("HTTP %i readiness authentication failure blocks deployment", async (status) => {
  const result = await runDeployment({ readiness: [{ status, body: { detail: privateResponse } }] });
  expect(result.code).toBe(1);
  expect(result.stdout).toContain(`authentication failed (HTTP ${status})`);
  expect(result.webhookRequests).toHaveLength(0);
});

test("a rejected deployment fails without logging the webhook response body", async () => {
  const result = await runDeployment({ readiness: [staleReady], webhookStatus: 502 });
  expect(result.code).toBe(1);
  expect(result.stdout).toContain("Dokploy rejected");
  expect(result.webhookRequests).toHaveLength(1);
  expect(result.readinessHeaders).toHaveLength(1);
});

test("authentication failure after deployment propagates rather than reporting ready", async () => {
  const result = await runDeployment({ readiness: [staleReady, { status: 401, body: privateResponse }] });
  expect(result.code).toBe(1);
  expect(result.stdout).toContain("authentication failed");
  expect(result.webhookRequests).toHaveLength(1);
});

test("a healthy but incorrect revision after deployment fails at the bounded verification deadline", async () => {
  const result = await runDeployment({ readiness: [staleReady] });
  expect(result.code).toBe(1);
  expect(result.stdout).toContain("readiness verification timed out");
  expect(result.webhookRequests).toHaveLength(1);
  expect(result.readinessHeaders.length).toBeGreaterThanOrEqual(2);
});

test("the CI deployment gate reconciles only successful main pushes or explicit main dispatches", async () => {
  const workflow = await readFile(new URL("../../.github/workflows/ci.yml", import.meta.url), "utf8");
  const deployJob = workflow.split("\n  deploy-worker:\n")[1];
  expect(deployJob).toBeDefined();
  expect(workflow).not.toContain("worker-changes");
  expect(deployJob).toContain("    needs: quality\n");
  const condition = deployJob.match(/^    if: (.+)$/m)?.[1];
  expect(condition).toBeDefined();
  for (const [event, ref, force, allowed] of [
    ["push", "refs/heads/main", false, true],
    ["push", "refs/heads/feature", false, false],
    ["pull_request", "refs/pull/1/merge", true, false],
    ["pull_request", "refs/heads/main", true, false],
    ["workflow_dispatch", "refs/heads/main", true, true],
    ["workflow_dispatch", "refs/heads/main", false, false],
    ["workflow_dispatch", "refs/heads/feature", true, false],
  ] as const) {
    expect(runInNewContext(condition!, {
      github: { event_name: event, ref },
      inputs: { deploy_worker: force },
    }, { timeout: 100 })).toBe(allowed);
  }
  expect(deployJob).toContain("      group: life-os-worker-production\n      cancel-in-progress: false");
  expect(deployJob).toContain("timeout 30s git ls-remote --exit-code origin refs/heads/main");
  expect(deployJob.match(/if: steps.current-main.outputs.current == 'true'/g)).toHaveLength(2);
  expect(deployJob).toContain("FORCE_WORKER_DEPLOY: ${{ github.event_name == 'workflow_dispatch' && inputs.deploy_worker }}");
});

test.each([
  { label: "current", remote: `${"c".repeat(40)}\trefs/heads/main`, status: 0, output: "current=true", code: 0 },
  { label: "superseded", remote: `${"d".repeat(40)}\trefs/heads/main`, status: 0, output: "current=false", code: 0 },
  { label: "empty reference", remote: "", status: 0, output: "Invalid main reference", code: 1 },
  { label: "invalid reference", remote: "invalid\trefs/heads/main", status: 0, output: "Invalid main reference", code: 1 },
  { label: "lookup failure", remote: "", status: 2, output: "Cannot verify the current main commit", code: 1 },
  { label: "lookup timeout", remote: "", status: 124, output: "Cannot verify the current main commit", code: 1 },
])("the real CI shell guard handles $label without deploying stale or unknown state", async (scenario) => {
  const workflow = await readFile(new URL("../../.github/workflows/ci.yml", import.meta.url), "utf8");
  const guard = workflow.match(/id: current-main\n        run: \|\n([\s\S]*?)(?=\n      - name:)/)?.[1];
  expect(guard).toBeDefined();
  const shell = guard!.split("\n").map((line) => line.slice(10)).join("\n");
  // Replace only the external Git lookup and its timeout process. Execute the
  // workflow's actual guard unchanged; no remote repository is contacted.
  const outputDirectory = await mkdtemp(join(tmpdir(), "life-os-worker-guard-"));
  try {
    // GitHub provides a regular output file. Node's piped stdout cannot be
    // reopened through /dev/stdout on Linux (ENXIO), unlike macOS.
    const outputFile = join(outputDirectory, "github-output");
    await writeFile(outputFile, "");
    const result = await runShell(["-c", `
      timeout() { [ "$1" = "30s" ] || return 2; shift; "$@"; }
      git() {
        [ "$*" = "ls-remote --exit-code origin refs/heads/main" ] || return 2
        printf '%s\\n' "$FIXTURE_REMOTE_HEAD"
        return "$FIXTURE_GIT_STATUS"
      }
      ${shell}
    `], {
      GITHUB_SHA: "c".repeat(40),
      GITHUB_OUTPUT: outputFile,
      FIXTURE_REMOTE_HEAD: scenario.remote,
      FIXTURE_GIT_STATUS: String(scenario.status),
    });
    expect(result.code, result.stderr).toBe(scenario.code);
    const output = await readFile(outputFile, "utf8");
    if (scenario.code === 0) {
      expect(output).toBe(`${scenario.output}\n`);
    } else {
      expect(result.stdout).toContain(scenario.output);
      expect(output).toBe("");
    }
  } finally {
    await rm(outputDirectory, { recursive: true, force: true });
  }
});
