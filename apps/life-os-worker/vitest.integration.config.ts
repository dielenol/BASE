import { fileURLToPath } from "node:url";

import { config } from "dotenv";
import { defineConfig } from "vitest/config";

config({
  path: fileURLToPath(new URL("../../.env.local", import.meta.url)),
  quiet: true,
});

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (!testDatabaseUrl || !isDedicatedTestDatabase(testDatabaseUrl)) {
  throw new Error("TEST_DATABASE_URL must point to a database ending in _test or _e2e.");
}
process.env.DATABASE_URL = testDatabaseUrl;

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.integration.ts"],
    fileParallelism: false,
    testTimeout: 20_000,
  },
});

function isDedicatedTestDatabase(connectionString: string): boolean {
  try {
    const databaseName = new URL(connectionString).pathname.split("/").filter(Boolean).at(-1) ?? "";
    return databaseName.endsWith("_test") || databaseName.endsWith("_e2e");
  } catch {
    return false;
  }
}
