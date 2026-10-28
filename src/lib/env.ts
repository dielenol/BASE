import "server-only";

import { z } from "zod";

const serverEnvSchema = z.object({
  DATABASE_URL: z.string().min(1),
  LIFE_OS_NEON_API_KEY: z.string().optional(),
  LIFE_OS_NEON_PROJECT_ID: z.string().optional(),
  AUTH_SECRET: z.string().min(16).optional(),
  AUTH_GOOGLE_ID: z.string().optional(),
  AUTH_GOOGLE_SECRET: z.string().optional(),
  ALLOWED_GOOGLE_EMAIL: z.string().email().optional(),
  TOKEN_ENCRYPTION_KEY: z.string().optional(),
  APP_URL: z.string().url().default("http://127.0.0.1:43117"),
  APP_TIME_ZONE: z.string().default("Asia/Seoul"),
  AUTH_DEV_BYPASS: z.enum(["true", "false"]).default("false"),
  AUTH_DEV_EMAIL: z.string().email().default("owner@example.com"),
  GOOGLE_CALENDAR_FAMILY_NAME: z.string().default("가족"),
  GOOGLE_CALENDAR_LIFE_OS_NAME: z.string().default("Life OS"),
  GOOGLE_WEBHOOK_SECRET: z.string().optional(),
  CRON_SECRET: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default("mailto:owner@example.com"),
  LIFE_OS_WORKER_URL: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().url().optional(),
  ),
  LIFE_OS_WORKER_WAKE_SECRET: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().min(32).optional(),
  ),
  LIFE_OS_AGENT_WORKER_SECRET: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().min(32).optional(),
  ),
  LIFE_OS_AGENT_WORKER_URL: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().optional(),
  ),
  LIFE_OS_AGENT_OWNER_ID: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.uuid().optional(),
  ),
  LIFE_OS_AGENT_WORKER_ID: z.string().min(1).max(100).default("base-agent-1"),
  LIFE_OS_AGENT_CHAT_ENABLED: z.enum(["true", "false"]).default("false"),
  BLOB_READ_WRITE_TOKEN: z.string().optional(),
  BACKUP_ENCRYPTION_KEY: z.string().optional(),
  // Vercel injects this as a host name (without a URL scheme).
  VERCEL_URL: z.string().optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedEnv: ServerEnv | undefined;

export function getServerEnv() {
  if (cachedEnv) {
    return cachedEnv;
  }

  const parsed = serverEnvSchema.safeParse(process.env);

  if (!parsed.success) {
    const missing = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Invalid server environment: ${missing}`);
  }

  cachedEnv = parsed.data;
  return cachedEnv;
}

export function isDevelopmentBypassEnabled() {
  const env = getServerEnv();
  return process.env.NODE_ENV !== "production" && env.AUTH_DEV_BYPASS === "true";
}

export function requireEnv<K extends keyof ServerEnv>(key: K): NonNullable<ServerEnv[K]> {
  const value = getServerEnv()[key];

  if (value === undefined || value === "") {
    throw new Error(`${String(key)} is not configured.`);
  }

  return value as NonNullable<ServerEnv[K]>;
}
