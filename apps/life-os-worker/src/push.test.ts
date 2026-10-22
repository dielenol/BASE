import webPush from "web-push";
import { describe, expect, it, vi } from "vitest";

import type { WorkerConfig } from "./config.js";
import { classifyPushError, WebPushGateway } from "./push.js";

describe("Web Push failure classification", () => {
  const now = new Date("2026-08-17T00:00:00.000Z");

  it("removes expired subscriptions", () => {
    expect(classifyPushError({ statusCode: 410 }, now)).toEqual({
      status: "gone",
      code: "PUSH_410",
    });
  });

  it("retries throttling with Retry-After", () => {
    expect(classifyPushError({
      statusCode: 429,
      headers: { "retry-after": "120" },
    }, now)).toEqual({
      status: "retry",
      code: "PUSH_429",
      retryAfterMs: 120_000,
    });
  });

  it("marks non-retryable provider failures dead", () => {
    expect(classifyPushError({ statusCode: 403 }, now)).toEqual({
      status: "dead",
      code: "PUSH_403",
    });
    expect(classifyPushError(new Error("network"), now)).toEqual({
      status: "retry",
      code: "PUSH_NETWORK_ERROR",
    });
    expect(classifyPushError({ statusCode: 500 }, now)).toEqual({
      status: "retry",
      code: "PUSH_500",
    });
    const timeout = new Error("request timed out");
    timeout.name = "TimeoutError";
    expect(classifyPushError(timeout, now)).toEqual({
      status: "retry",
      code: "PUSH_NETWORK_ERROR",
    });
  });

  it("limits provider calls globally and applies the request timeout", async () => {
    const vapid = webPush.generateVAPIDKeys();
    const config: WorkerConfig = {
      mode: "active",
      host: "127.0.0.1",
      port: 3002,
      instanceId: "test-worker",
      databaseUrl: "postgresql://example.invalid/life_os",
      databasePoolMax: 2,
      databaseIdleTimeoutMs: 20_000,
      databaseConnectionTimeoutMs: 10_000,
      vapid: {
        subject: "mailto:test@example.com",
        publicKey: vapid.publicKey,
        privateKey: vapid.privateKey,
      },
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
      pushConcurrency: 2,
      pushTimeoutMs: 10_000,
      maxDeliveryAttempts: 8,
      healthchecksPingUrl: null,
      discordWebhookUrl: null,
    };
    let active = 0;
    let peak = 0;
    const send = vi.spyOn(webPush, "sendNotification").mockImplementation(
      async (_subscription, _payload, options) => {
        active += 1;
        peak = Math.max(peak, active);
        expect(options?.timeout).toBe(10_000);
        await new Promise((resolve) => setTimeout(resolve, 5));
        active -= 1;
        return { statusCode: 201, headers: {}, body: "" };
      },
    );
    const gateway = new WebPushGateway(config);
    const input = {
      target: {
        deliveryId: "delivery",
        subscriptionId: "subscription",
        subscriptionUpdatedAt: now,
        endpoint: "https://push.example.invalid/subscription",
        p256dh: "p256dh",
        auth: "auth",
        expirationTime: null,
        attempts: 0,
      },
      message: { title: "title", body: "body", url: "/today" as const, tag: "tag" },
      expiresAt: new Date(now.getTime() + 60_000),
      urgency: "normal" as const,
      now,
    };

    await Promise.all(Array.from({ length: 6 }, () => gateway.send(input)));

    expect(send).toHaveBeenCalledTimes(6);
    expect(peak).toBe(2);
  });
});
