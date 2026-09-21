import { createHash } from "node:crypto";

import { getNotificationTtlSeconds } from "@life-os/notification-core";
import webPush from "web-push";

import type { WorkerConfig } from "./config.js";
import type { PushDeliveryTarget } from "./database.js";

export interface PushMessage {
  title: string;
  body: string;
  url: "/today" | "/calendar" | `/today?notificationJobId=${string}` | `/tasks?taskId=${string}` | `/projects/${string}`;
  tag: string;
}

export type PushResult =
  | { status: "sent" }
  | { status: "gone"; code: string }
  | { status: "retry"; code: string; retryAfterMs?: number }
  | { status: "dead"; code: string };

export interface PushGateway {
  send(input: {
    target: PushDeliveryTarget;
    message: PushMessage;
    expiresAt: Date;
    urgency: "normal" | "high";
    now: Date;
  }): Promise<PushResult>;
}

class Semaphore {
  #available: number;
  readonly #waiting: Array<() => void> = [];

  constructor(limit: number) {
    this.#available = limit;
  }

  async run<T>(work: () => Promise<T>): Promise<T> {
    if (this.#available === 0) {
      await new Promise<void>((resolve) => this.#waiting.push(resolve));
    } else {
      this.#available -= 1;
    }
    try {
      return await work();
    } finally {
      const next = this.#waiting.shift();
      if (next) next();
      else this.#available += 1;
    }
  }
}

export class WebPushGateway implements PushGateway {
  readonly #semaphore: Semaphore;
  readonly #timeoutMs: number;

  constructor(config: WorkerConfig) {
    this.#semaphore = new Semaphore(config.pushConcurrency);
    this.#timeoutMs = config.pushTimeoutMs;
    webPush.setVapidDetails(
      config.vapid.subject,
      config.vapid.publicKey,
      config.vapid.privateKey,
    );
  }

  async send(input: {
    target: PushDeliveryTarget;
    message: PushMessage;
    expiresAt: Date;
    urgency: "normal" | "high";
    now: Date;
  }): Promise<PushResult> {
    return this.#semaphore.run(async () => {
      const ttl = getNotificationTtlSeconds(input.expiresAt, input.now);
      if (ttl <= 0) return { status: "dead", code: "NOTIFICATION_EXPIRED" };
      try {
        await webPush.sendNotification(
          {
            endpoint: input.target.endpoint,
            expirationTime: input.target.expirationTime,
            keys: { p256dh: input.target.p256dh, auth: input.target.auth },
          },
          JSON.stringify(input.message),
          {
            TTL: ttl,
            urgency: input.urgency,
            topic: createHash("sha256").update(input.message.tag).digest("base64url").slice(0, 32),
            timeout: this.#timeoutMs,
          },
        );
        return { status: "sent" };
      } catch (error) {
        return classifyPushError(error, input.now);
      }
    });
  }
}

export function classifyPushError(error: unknown, now = new Date()): PushResult {
  const responseError = error as {
    statusCode?: unknown;
    headers?: Record<string, string | string[] | undefined>;
  };
  const statusCode = typeof responseError?.statusCode === "number"
    ? responseError.statusCode
    : null;
  if (statusCode === 404 || statusCode === 410) {
    return { status: "gone", code: `PUSH_${statusCode}` };
  }
  if (
    statusCode === null
    || statusCode === 408
    || statusCode === 425
    || statusCode === 429
    || statusCode >= 500
  ) {
    const retryAfterMs = parseRetryAfter(responseError.headers?.["retry-after"], now);
    return {
      status: "retry",
      code: statusCode === null ? "PUSH_NETWORK_ERROR" : `PUSH_${statusCode}`,
      ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
    };
  }
  return { status: "dead", code: `PUSH_${statusCode}` };
}

function parseRetryAfter(value: string | string[] | undefined, now: Date): number | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return undefined;
  if (/^\d+$/.test(raw.trim())) return Number(raw.trim()) * 1_000;
  const at = Date.parse(raw);
  return Number.isFinite(at) ? Math.max(0, at - now.getTime()) : undefined;
}
