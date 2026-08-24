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
const localChrome = process.env.CI ? {} : { channel: "chrome" as const };

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"], ...localChrome } },
    { name: "mobile-chromium", use: { ...devices["Galaxy S24"], ...localChrome } },
  ],
  webServer: {
    command: `E2E_DIST_DIR=.next-e2e pnpm exec next dev --hostname 127.0.0.1 --port ${port}`,
    url: `${baseURL}/today`,
    reuseExistingServer: !process.env.CI,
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
