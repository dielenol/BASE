import { hostname } from "node:os";
import { randomUUID } from "node:crypto";

import { NOTIFICATION_IDLE_SCAN_INTERVAL_MS } from "@life-os/notification-core";

export type WorkerMode = "shadow" | "active";

export interface WorkerConfig {
  mode: WorkerMode;
  host: string;
  port: number;
  instanceId: string;
  databaseUrl: string;
  neonApiKey?: string;
  neonProjectId?: string;
  databasePoolMax: 2;
  databaseIdleTimeoutMs: number;
  databaseConnectionTimeoutMs: number;
  vapid: {
    subject: string;
    publicKey: string;
    privateKey: string;
  };
  readyToken: string;
  wakeSecret: string;
  wakeReplayWindowMs: number;
  wakeBodyLimitBytes: number;
  wakeRateLimitPerMinute: number;
  recoveryIntervalMs: number;
  idleScanIntervalMs: number;
  leaseMs: number;
  batchSize: number;
  jobConcurrency: number;
  pushConcurrency: number;
  pushTimeoutMs: number;
  maxDeliveryAttempts: number;
  healthchecksPingUrl: string | null;
  discordWebhookUrl: string | null;
}

export class WorkerConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WorkerConfigurationError";
  }
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name]?.trim();
  if (!value) throw new WorkerConfigurationError(`${name} 환경변수가 필요합니다.`);
  return value;
}

function secret(env: NodeJS.ProcessEnv, name: string): string {
  const value = required(env, name);
  if (Buffer.byteLength(value, "utf8") < 32) {
    throw new WorkerConfigurationError(`${name}은 최소 32바이트여야 합니다.`);
  }
  return value;
}

function integerInRange(
  env: NodeJS.ProcessEnv,
  name: string,
  defaultValue: number,
  min: number,
  max: number,
): number {
  const raw = env[name]?.trim();
  if (!raw) return defaultValue;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new WorkerConfigurationError(
      `${name}은(는) ${min} 이상 ${max} 이하 정수여야 합니다.`,
    );
  }
  return value;
}

function optionalHttpsUrl(env: NodeJS.ProcessEnv, name: string): string | null {
  const raw = env[name]?.trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new WorkerConfigurationError(`${name}은 유효한 HTTPS URL이어야 합니다.`);
  }
  if (url.protocol !== "https:") {
    throw new WorkerConfigurationError(`${name}은 HTTPS URL이어야 합니다.`);
  }
  return url.toString();
}

function workerMode(env: NodeJS.ProcessEnv): WorkerMode {
  const value = env.LIFE_OS_WORKER_MODE?.trim() || "shadow";
  if (value !== "shadow" && value !== "active") {
    throw new WorkerConfigurationError(
      "LIFE_OS_WORKER_MODE는 shadow 또는 active여야 합니다.",
    );
  }
  return value;
}

function isLoopbackDatabase(connectionString: string): boolean {
  try {
    const databaseHost = new URL(connectionString).hostname;
    return databaseHost === "localhost"
      || databaseHost === "127.0.0.1"
      || databaseHost === "[::1]";
  } catch {
    return false;
  }
}

export function resolveWorkerDatabaseConnectionString(
  connectionString: string,
  isProduction = process.env.NODE_ENV === "production",
): string {
  if (!isProduction || isLoopbackDatabase(connectionString)) return connectionString;

  const databaseUrl = new URL(connectionString);
  databaseUrl.searchParams.set("sslmode", "verify-full");
  return databaseUrl.toString();
}

export function loadWorkerConfig(env: NodeJS.ProcessEnv = process.env): WorkerConfig {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim()
    || env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim()
    || "";
  if (!publicKey) {
    throw new WorkerConfigurationError(
      "VAPID_PUBLIC_KEY 또는 NEXT_PUBLIC_VAPID_PUBLIC_KEY 환경변수가 필요합니다.",
    );
  }

  const recoveryIntervalMs = integerInRange(
    env, "LIFE_OS_WORKER_RECOVERY_INTERVAL_MS", 600_000, 60_000, 3_600_000,
  );
  const idleScanIntervalMs = Math.max(recoveryIntervalMs, integerInRange(
    env, "LIFE_OS_WORKER_IDLE_SCAN_INTERVAL_MS",
    NOTIFICATION_IDLE_SCAN_INTERVAL_MS, 60_000, 3_600_000,
  ));

  return {
    mode: workerMode(env),
    host: env.LIFE_OS_WORKER_HOST?.trim() || "0.0.0.0",
    port: integerInRange(env, "LIFE_OS_WORKER_PORT", 3002, 1, 65_535),
    instanceId: env.LIFE_OS_WORKER_INSTANCE_ID?.trim()
      || `${hostname()}-${process.pid}-${randomUUID()}`,
    databaseUrl: resolveWorkerDatabaseConnectionString(
      required(env, "DATABASE_URL"),
      env.NODE_ENV === "production",
    ),
    ...(env.LIFE_OS_NEON_API_KEY?.trim()
      ? { neonApiKey: env.LIFE_OS_NEON_API_KEY.trim() } : {}),
    ...(env.LIFE_OS_NEON_PROJECT_ID?.trim()
      ? { neonProjectId: env.LIFE_OS_NEON_PROJECT_ID.trim() } : {}),
    databasePoolMax: 2,
    databaseIdleTimeoutMs: integerInRange(
      env,
      "LIFE_OS_WORKER_DATABASE_IDLE_TIMEOUT_MS",
      20_000,
      1_000,
      60_000,
    ),
    databaseConnectionTimeoutMs: integerInRange(
      env,
      "LIFE_OS_WORKER_DATABASE_CONNECTION_TIMEOUT_MS",
      10_000,
      1_000,
      60_000,
    ),
    vapid: {
      subject: env.VAPID_SUBJECT?.trim() || "mailto:owner@example.com",
      publicKey,
      privateKey: required(env, "VAPID_PRIVATE_KEY"),
    },
    readyToken: secret(env, "LIFE_OS_WORKER_READY_TOKEN"),
    wakeSecret: secret(env, "LIFE_OS_WORKER_WAKE_SECRET"),
    wakeReplayWindowMs: integerInRange(
      env,
      "LIFE_OS_WORKER_WAKE_REPLAY_WINDOW_MS",
      300_000,
      30_000,
      600_000,
    ),
    wakeBodyLimitBytes: integerInRange(
      env,
      "LIFE_OS_WORKER_WAKE_BODY_LIMIT_BYTES",
      1_024,
      64,
      8_192,
    ),
    wakeRateLimitPerMinute: integerInRange(
      env,
      "LIFE_OS_WORKER_WAKE_RATE_LIMIT_PER_MINUTE",
      60,
      1,
      600,
    ),
    recoveryIntervalMs,
    idleScanIntervalMs,
    leaseMs: integerInRange(
      env,
      "LIFE_OS_WORKER_LEASE_MS",
      120_000,
      30_000,
      600_000,
    ),
    batchSize: integerInRange(env, "LIFE_OS_WORKER_BATCH_SIZE", 50, 1, 50),
    jobConcurrency: integerInRange(
      env,
      "LIFE_OS_WORKER_JOB_CONCURRENCY",
      5,
      1,
      10,
    ),
    pushConcurrency: integerInRange(
      env,
      "LIFE_OS_WORKER_PUSH_CONCURRENCY",
      5,
      1,
      10,
    ),
    pushTimeoutMs: integerInRange(
      env,
      "LIFE_OS_WORKER_PUSH_TIMEOUT_MS",
      10_000,
      1_000,
      30_000,
    ),
    maxDeliveryAttempts: integerInRange(
      env,
      "LIFE_OS_WORKER_MAX_DELIVERY_ATTEMPTS",
      8,
      1,
      8,
    ),
    healthchecksPingUrl: optionalHttpsUrl(env, "HEALTHCHECKS_PING_URL"),
    discordWebhookUrl: optionalHttpsUrl(env, "LIFE_OS_DISCORD_WEBHOOK_URL"),
  };
}
