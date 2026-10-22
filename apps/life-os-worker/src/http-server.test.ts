import { afterEach, describe, expect, it, vi } from "vitest";

import type { WorkerConfig } from "./config.js";
import { WorkerHealthState } from "./health.js";
import { WorkerHttpServer } from "./http-server.js";
import type { WorkerLogger } from "./logger.js";
import { createWakeSignature, WAKE_BODY } from "./security.js";

const servers: WorkerHttpServer[] = [];
const silentLogger: WorkerLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
};

function makeConfig(): WorkerConfig {
  return {
    mode: "shadow",
    host: "127.0.0.1",
    port: 0,
    instanceId: "test-worker",
    databaseUrl: "postgresql://example.invalid/life_os",
    databasePoolMax: 2,
    databaseIdleTimeoutMs: 20_000,
    databaseConnectionTimeoutMs: 10_000,
    vapid: { subject: "mailto:test@example.com", publicKey: "public", privateKey: "private" },
    readyToken: "r".repeat(32),
    wakeSecret: "w".repeat(32),
    wakeReplayWindowMs: 300_000,
    wakeBodyLimitBytes: 1_024,
    wakeRateLimitPerMinute: 60,
    recoveryIntervalMs: 600_000,
    idleScanIntervalMs: 3_600_000,
    leaseMs: 120_000,
    batchSize: 50,
    jobConcurrency: 5,
    pushConcurrency: 5,
    pushTimeoutMs: 10_000,
    maxDeliveryAttempts: 8,
    healthchecksPingUrl: null,
    discordWebhookUrl: null,
  };
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()));
});

describe("WorkerHttpServer", () => {
  it("protects readiness while keeping liveness public", async () => {
    const config = makeConfig();
    const health = new WorkerHealthState("shadow", "revision", 720_000);
    health.setComponent("database", true);
    health.setComponent("push", true);
    health.setComponent("scheduler", true);
    health.recordScan(new Date());
    health.setProcessState("RUNNING");
    const server = new WorkerHttpServer(config, health, { wake: vi.fn() }, silentLogger);
    servers.push(server);
    const port = await server.listen();

    expect((await fetch(`http://127.0.0.1:${port}/healthz`)).status).toBe(200);
    expect((await fetch(`http://127.0.0.1:${port}/readyz`)).status).toBe(401);
    const ready = await fetch(`http://127.0.0.1:${port}/readyz`, {
      headers: { authorization: `Bearer ${config.readyToken}` },
    });
    expect(ready.status).toBe(200);
    await expect(ready.json()).resolves.toMatchObject({
      service: "life-os-worker",
      sourceRevision: "revision",
      ready: true,
    });
  });

  it("accepts one signed wake and rejects its replay", async () => {
    const config = makeConfig();
    const wake = vi.fn();
    const health = new WorkerHealthState("shadow", "revision", 720_000);
    const server = new WorkerHttpServer(config, health, { wake }, silentLogger);
    servers.push(server);
    const port = await server.listen();
    const timestamp = Date.now().toString();
    const signature = createWakeSignature(config.wakeSecret, timestamp, WAKE_BODY);
    const request = () => fetch(`http://127.0.0.1:${port}/internal/wake`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-life-os-timestamp": timestamp,
        "x-life-os-signature": signature,
      },
      body: WAKE_BODY,
    });

    expect((await request()).status).toBe(202);
    expect((await request()).status).toBe(409);
    expect(wake).toHaveBeenCalledTimes(1);
  });
});
