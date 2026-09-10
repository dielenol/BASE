import { defineConfig, devices } from "@playwright/test";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });

const testDatabaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
if (!process.env.CI && !isDedicatedTestDatabase(testDatabaseUrl)) {
  throw new Error(
    "Set TEST_DATABASE_URL to a PostgreSQL database whose name ends in _test or _e2e before running E2E tests.",
  );
}
if (testDatabaseUrl) process.env.DATABASE_URL = testDatabaseUrl;

const port = Number(process.env.E2E_PORT ?? 43118);
const baseURL = `http://127.0.0.1:${port}`;
const scope = process.env.E2E_SCOPE;
if (scope !== undefined && scope !== "learning" && scope !== "app") {
  throw new Error("E2E_SCOPE must be learning or app when specified.");
}
const distDir = scope ? `.next-e2e/${scope}` : ".next-e2e";

export default defineConfig({
  testDir: scope === "learning" ? "learning/tests/e2e" : scope === "app" ? "tests/e2e" : ".",
  testMatch: ["tests/e2e/**/*.spec.ts", "learning/tests/e2e/**/*.spec.ts"],
  // A later scope must not erase the earlier scope's failure traces.
  outputDir: scope ? `test-results/${scope}` : "test-results",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  // Finish reporting and close browser contexts before CI's 30-minute hard stop.
  globalTimeout: process.env.CI ? 25 * 60_000 : undefined,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile-chromium", use: { ...devices["Galaxy S24"] } },
  ],
  webServer: {
    // Next dev restarts at 80% of its V8 heap limit. Give this combined app a
    // bounded 4 GiB heap and avoid Node's development source-map retention;
    // Leave room for Chromium and PostgreSQL on the CI runner.
    command: `E2E_DIST_DIR=${distDir} pnpm exec next dev --disable-source-maps --hostname 127.0.0.1 --port ${port}`,
    env: {
      NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --max-old-space-size=4096`.trim(),
    },
    stdout: process.env.CI ? "pipe" : "ignore",
    url: `${baseURL}/today`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});

function isDedicatedTestDatabase(connectionString: string | undefined) {
  if (!connectionString) return false;
  try {
    const databaseName = new URL(connectionString).pathname.split("/").filter(Boolean).at(-1) ?? "";
    return databaseName.endsWith("_test") || databaseName.endsWith("_e2e");
  } catch {
    return false;
  }
}
