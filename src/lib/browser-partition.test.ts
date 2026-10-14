import { execFile, spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import { expect, test } from "vitest";

test.each([
  { label: "both scopes pass", learningStatus: 0, appStatus: 0, elapsed: 120, expectedStatus: 0 },
  { label: "learning fails but app still runs", learningStatus: 7, appStatus: 0, elapsed: 120, expectedStatus: 1 },
  { label: "app fails", learningStatus: 0, appStatus: 9, elapsed: 120, expectedStatus: 1 },
  { label: "learning exhausts the shared budget", learningStatus: 0, appStatus: 0, elapsed: 1800, expectedStatus: 1 },
])("the CI browser partition preserves execution and failure handling when $label", async (scenario) => {
  const workflow = await readFile(new URL("../../.github/workflows/ci.yml", import.meta.url), "utf8");
  const body = workflow.match(/id: browser\n        run: \|\n((?:          .*\n)+)/)?.[1];
  if (!body) throw new Error("Missing CI browser shell block");
  const shell = body.split("\n").map((line) => line.slice(10)).join("\n");
  const directory = await mkdtemp(join(tmpdir(), "life-os-browser-partition-"));
  let processId: number | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  const stopFixture = () => {
    if (processId === undefined) return;
    try {
      // This detached process group belongs only to this test, including the
      // synthetic monitor. A broken EXIT trap must not leave it running.
      process.kill(-processId, "SIGKILL");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
    }
  };
  try {
    const result = await new Promise<{ code: number; stdout: string; stderr: string }>((resolve, reject) => {
      const child = spawn("bash", ["--noprofile", "--norc", "-e", "-o", "pipefail", "-c", `
        # Unsetting removes Bash's clock behavior; this deterministic fixture
        # advances the ordinary variable without waiting 30 real minutes.
        unset SECONDS
        SECONDS=0
        node() {
          [ "$*" = "scripts/browser-resource-monitor.mjs" ] || return 2
          trap 'printf "monitor-stopped\\n"; exit 0' TERM
          printf "monitor-started\\n"
          : > monitor.started
          while :; do sleep 0.01; done
        }
        pnpm() {
          # Ensure the background fixture has installed its signal handler.
          while [ ! -f monitor.started ]; do sleep 0.01; done
          printf 'CALL|%s|%s|%s\\n' "$E2E_SCOPE" "$1" "$2"
          if [ "$E2E_SCOPE" = "learning" ]; then
            SECONDS=$((SECONDS + FIXTURE_LEARNING_SECONDS))
            return "$FIXTURE_LEARNING_STATUS"
          fi
          return "$FIXTURE_APP_STATUS"
        }
        ${shell}
      `], {
        cwd: directory,
        detached: true,
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...process.env,
          FIXTURE_LEARNING_SECONDS: String(scenario.elapsed),
          FIXTURE_LEARNING_STATUS: String(scenario.learningStatus),
          FIXTURE_APP_STATUS: String(scenario.appStatus),
        },
      });
      let stdout = "";
      let stderr = "";
      child.stdout.setEncoding("utf8").on("data", (chunk) => { stdout += chunk; });
      child.stderr.setEncoding("utf8").on("data", (chunk) => { stderr += chunk; });
      child.once("error", reject);
      child.once("close", (code) => resolve({ code: code ?? -1, stdout, stderr }));
      processId = child.pid;
      deadline = setTimeout(stopFixture, 3_000);
    });
    expect(result.code, result.stderr).toBe(scenario.expectedStatus);
    const calls = result.stdout.split("\n").filter((line) => line.startsWith("CALL|"));
    const expectedCalls = ["CALL|learning|test:e2e|--global-timeout=1800000"];
    if (scenario.elapsed < 1800) expectedCalls.push("CALL|app|test:e2e|--global-timeout=1680000");
    expect(calls).toEqual(expectedCalls);
    if (scenario.elapsed === 1800) {
      expect(result.stdout).toContain("Browser time budget exhausted before the app scope");
    }
    expect(await readFile(join(directory, "browser-resources.jsonl"), "utf8"))
      .toBe("monitor-started\nmonitor-stopped\n");
  } finally {
    clearTimeout(deadline);
    stopFixture();
    await rm(directory, { recursive: true, force: true });
  }
});

test.each([
  { mode: "development", scope: "app" },
  { mode: "production", scope: "app" },
  { mode: "production", scope: "learning" },
])("$mode browser mode preserves scope $scope and isolates its authentication", async ({ mode, scope }) => {
  const { stdout } = await promisify(execFile)(process.execPath, [
    "--import", "tsx", "--input-type=module", "-e", `
      const { default: config } = await import('./playwright.config.ts');
      console.log(JSON.stringify({
        command: config.webServer.command,
        bypass: config.webServer.env.AUTH_DEV_BYPASS,
        storageState: config.use.storageState,
        globalSetup: config.globalSetup,
        testDir: config.testDir,
        workers: config.workers,
        database: process.env.DATABASE_URL,
      }));
    `,
  ], {
    cwd: new URL("../../", import.meta.url),
    env: {
      ...process.env,
      E2E_SERVER_MODE: mode,
      E2E_SCOPE: scope,
      E2E_PORT: "43118",
      APP_URL: "http://127.0.0.1:43118",
      AUTH_SECRET: "ci-only-not-a-production-secret-please-change",
      AUTH_DEV_EMAIL: "ci@life-os.local",
      ALLOWED_GOOGLE_EMAIL: "ci@life-os.local",
      DATABASE_URL: "postgresql://unused.example/production",
      TEST_DATABASE_URL: "postgresql://test:test@127.0.0.1/life_os_e2e",
    },
    timeout: 5_000,
  });
  const config = JSON.parse(stdout);
  expect(config.database).toBe("postgresql://test:test@127.0.0.1/life_os_e2e");
  expect(config.testDir).toBe(scope === "app" ? "tests/e2e" : "learning/tests/e2e");
  expect(config.workers).toBe(1);
  if (mode === "production") {
    expect(config.command).toBe("pnpm exec next start --hostname 127.0.0.1 --port 43118");
    expect(config.bypass).toBe("false");
    expect(config.storageState).toBe(join(process.cwd(), ".next-e2e", "auth", `${scope}.json`));
    expect(config.globalSetup).toBe("./tests/e2e/setup-auth.ts");
  } else {
    expect(config.command).toContain(`E2E_DIST_DIR=.next-e2e/${scope} pnpm exec next dev`);
    expect(config.storageState).toBeUndefined();
    expect(config.globalSetup).toBeUndefined();
  }
});
