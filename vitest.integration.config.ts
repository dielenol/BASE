import { fileURLToPath } from "node:url";

import { config } from "dotenv";
import { defineConfig } from "vitest/config";

config({ path: ".env.local", quiet: true });

const testDatabaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
if (!process.env.CI && !isDedicatedTestDatabase(testDatabaseUrl)) {
  throw new Error(
    "Set TEST_DATABASE_URL to a PostgreSQL database whose name ends in _test or _e2e before running integration tests.",
  );
}
if (testDatabaseUrl) process.env.DATABASE_URL = testDatabaseUrl;

export default defineConfig({
  resolve: {
    alias: {
      "@learning": fileURLToPath(new URL("./learning/src", import.meta.url)),
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/server-only.ts", import.meta.url)),
    },
  },
  test: {
    env: {
      APP_URL: "https://life-os.test",
      AUTH_SECRET: "life-os-integration-planning-test-secret",
      AUTH_GOOGLE_ID: "calendar-test-client",
      AUTH_GOOGLE_SECRET: "calendar-test-secret",
      GOOGLE_WEBHOOK_SECRET: "calendar-test-webhook-secret",
      BLOB_READ_WRITE_TOKEN: "backup-test-blob-token",
    },
    environment: "node",
    include: ["tests/integration/**/*.test.ts", "learning/tests/integration/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 20_000,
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
