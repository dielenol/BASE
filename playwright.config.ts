import { defineConfig, devices } from "@playwright/test";
import { config } from "dotenv";

import { productionStorageStatePath, validateProductionAuthEnvironment } from "./tests/e2e/setup-auth";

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
const serverMode = process.env.E2E_SERVER_MODE ?? "development";
if (serverMode !== "development" && serverMode !== "production") {
  throw new Error("E2E_SERVER_MODE must be development or production.");
}
const production = serverMode === "production";
// Validate before Playwright starts a server, not only in globalSetup.
if (production) validateProductionAuthEnvironment(process.env, baseURL);

export default defineConfig({
  globalSetup: production ? "./tests/e2e/setup-auth.ts" : undefined,
  testDir: scope === "learning" ? "learning/tests/e2e" : scope === "app" ? "tests/e2e" : ".",
  testMatch: ["tests/e2e/**/*.spec.ts", "learning/tests/e2e/**/*.spec.ts"],
  // A later scope must not erase the earlier scope's failure traces.
  outputDir: scope ? `test-results/${scope}` : "test-results",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  // Bound a complete standalone CI run too; the workflow shares this budget across scopes.
  globalTimeout: process.env.CI ? 40 * 60_000 : undefined,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL,
    storageState: production ? productionStorageStatePath(scope) : undefined,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile-chromium", use: { ...devices["Galaxy S24"] } },
  ],
  webServer: {
    // CI reuses the quality gate's build: no route compiler competes with the
    // browser or database. Local dev remains available without a prior build.
    command: production
      ? `pnpm exec next start --hostname 127.0.0.1 --port ${port}`
      : `E2E_DIST_DIR=${distDir} pnpm exec next dev --disable-source-maps --hostname 127.0.0.1 --port ${port}`,
    env: {
      NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --max-old-space-size=4096`.trim(),
      ...(production ? {
        NODE_ENV: "production",
        E2E_DIST_DIR: "",
        AUTH_DEV_BYPASS: "false",
        AUTH_URL: baseURL,
        NEXTAUTH_URL: baseURL,
        // Never inherit a developer's external-service credentials.
        AUTH_GOOGLE_ID: "",
        AUTH_GOOGLE_SECRET: "",
        BLOB_READ_WRITE_TOKEN: "",
        AI_GATEWAY_API_KEY: "",
        LIFE_OS_WORKER_URL: "",
        LIFE_OS_WORKER_WAKE_SECRET: "",
        VAPID_PRIVATE_KEY: "",
        NEXT_PUBLIC_VAPID_PUBLIC_KEY: "",
        CRON_SECRET: "",
        GOOGLE_WEBHOOK_SECRET: "",
        VERCEL_URL: "",
      } : {}),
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
