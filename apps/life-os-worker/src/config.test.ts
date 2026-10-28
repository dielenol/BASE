import { describe, expect, it } from "vitest";

import {
  loadWorkerConfig,
  resolveWorkerDatabaseConnectionString,
  WorkerConfigurationError,
} from "./config.js";

const REQUIRED_ENV: NodeJS.ProcessEnv = {
  DATABASE_URL: "postgresql://example.invalid/life_os",
  VAPID_PUBLIC_KEY: "public-key",
  VAPID_PRIVATE_KEY: "private-key",
  LIFE_OS_WORKER_READY_TOKEN: "r".repeat(32),
  LIFE_OS_WORKER_WAKE_SECRET: "w".repeat(32),
};

describe("loadWorkerConfig", () => {
  it("keeps budget credentials optional and trims supplied values", () => {
    const missing = loadWorkerConfig(REQUIRED_ENV);
    expect(missing.neonApiKey).toBeUndefined();
    expect(missing.neonProjectId).toBeUndefined();
    const configured = loadWorkerConfig({
      ...REQUIRED_ENV, LIFE_OS_NEON_API_KEY: " key ", LIFE_OS_NEON_PROJECT_ID: " project ",
    });
    expect(configured.neonApiKey).toBe("key");
    expect(configured.neonProjectId).toBe("project");
  });

  it("uses isolated Life OS worker names and production defaults", () => {
    const config = loadWorkerConfig({
      ...REQUIRED_ENV,
      WORKER_MODE: "active",
      WORKER_PORT: "9999",
      LIFE_OS_WORKER_MODE: "shadow",
      LIFE_OS_WORKER_PORT: "3002",
    });

    expect(config.mode).toBe("shadow");
    expect(config.port).toBe(3002);
    expect(config.databasePoolMax).toBe(2);
    expect(config.databaseIdleTimeoutMs).toBe(20_000);
    expect(config.recoveryIntervalMs).toBe(600_000);
    expect(config.idleScanIntervalMs).toBe(3_600_000);
    expect(config.leaseMs).toBe(120_000);
    expect(config.batchSize).toBe(50);
    expect(config.pushConcurrency).toBe(5);
    expect(config.pushTimeoutMs).toBe(10_000);
  });

  it("allows the old ten-minute missed-wake recovery tolerance", () => {
    const config = loadWorkerConfig({
      ...REQUIRED_ENV, LIFE_OS_WORKER_IDLE_SCAN_INTERVAL_MS: "600000",
    });
    expect(config.idleScanIntervalMs).toBe(600_000);
  });

  it("does not make idle scans more frequent than the recovery interval", () => {
    const config = loadWorkerConfig({
      ...REQUIRED_ENV,
      LIFE_OS_WORKER_RECOVERY_INTERVAL_MS: "900000",
      LIFE_OS_WORKER_IDLE_SCAN_INTERVAL_MS: "60000",
    });
    expect(config.idleScanIntervalMs).toBe(900_000);
  });

  it.each(["59999", "3600001", "60000.5", "invalid"])(
    "rejects invalid idle scan intervals (%s)", (value) => {
      expect(() => loadWorkerConfig({
        ...REQUIRED_ENV, LIFE_OS_WORKER_IDLE_SCAN_INTERVAL_MS: value,
      })).toThrow(WorkerConfigurationError);
    },
  );

  it("rejects short server-to-server secrets", () => {
    expect(() => loadWorkerConfig({
      ...REQUIRED_ENV,
      LIFE_OS_WORKER_WAKE_SECRET: "short",
    })).toThrow(WorkerConfigurationError);
  });

  it("requires HTTPS monitoring endpoints", () => {
    expect(() => loadWorkerConfig({
      ...REQUIRED_ENV,
      HEALTHCHECKS_PING_URL: "http://example.invalid/ping",
    })).toThrow("HEALTHCHECKS_PING_URL은 HTTPS URL이어야 합니다.");
  });

  it("keeps production loopback database connections unchanged", () => {
    const connectionString = "postgresql://life_os:life_os@127.0.0.1:55432/life_os_test";

    expect(resolveWorkerDatabaseConnectionString(connectionString, true)).toBe(connectionString);
  });

  it("forces verified TLS for remote production database connections", () => {
    const connectionString =
      "postgresql://user:secret@example.com/database?sslmode=require&channel_binding=require";

    const resolved = new URL(resolveWorkerDatabaseConnectionString(connectionString, true));
    expect(resolved.searchParams.get("sslmode")).toBe("verify-full");
    expect(resolved.searchParams.get("channel_binding")).toBe("require");
  });

  it("keeps non-production remote database connections unchanged", () => {
    const connectionString = "postgresql://user:secret@example.com/database?sslmode=require";

    expect(resolveWorkerDatabaseConnectionString(connectionString, false)).toBe(connectionString);
  });
});
