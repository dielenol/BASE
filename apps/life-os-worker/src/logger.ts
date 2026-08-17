const REDACTED = "[redacted]";
const SENSITIVE_KEY = /(authorization|auth|body|content|database.?url|endpoint|key|password|payload|p256dh|secret|title|token|webhook)/i;
const URL_PATTERN = /\b(?:https?:\/\/|mailto:)[^\s"']+/gi;

export interface WorkerLogger {
  info(event: string, details?: Record<string, unknown>): void;
  warn(event: string, details?: Record<string, unknown>): void;
  error(event: string, error: unknown, details?: Record<string, unknown>): void;
}

function sanitizeString(value: string): string {
  return value.replace(URL_PATTERN, "[redacted-url]").slice(0, 1_000);
}

export function sanitizeLogValue(value: unknown, key = ""): unknown {
  if (SENSITIVE_KEY.test(key)) return REDACTED;
  if (value === null || typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "string") return sanitizeString(value);
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.slice(0, 50).map((item) => sanitizeLogValue(item));
  if (typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .slice(0, 50)
        .map(([entryKey, entryValue]) => [entryKey, sanitizeLogValue(entryValue, entryKey)]),
    );
  }
  return sanitizeString(String(value));
}

function serializeError(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    const coded = error as Error & { code?: unknown; statusCode?: unknown };
    return {
      errorName: error.name,
      errorMessage: sanitizeString(error.message),
      ...(typeof coded.code === "string" ? { errorCode: coded.code } : {}),
      ...(typeof coded.statusCode === "number" ? { statusCode: coded.statusCode } : {}),
    };
  }
  return { errorMessage: sanitizeString(String(error)) };
}

function write(
  level: "info" | "warn" | "error",
  event: string,
  details: Record<string, unknown> = {},
): void {
  const output = JSON.stringify({
    timestamp: new Date().toISOString(),
    service: "life-os-worker",
    level,
    event,
    ...(sanitizeLogValue(details) as Record<string, unknown>),
  });
  if (level === "error") console.error(output);
  else if (level === "warn") console.warn(output);
  else console.info(output);
}

export const logger: WorkerLogger = {
  info(event, details) {
    write("info", event, details);
  },
  warn(event, details) {
    write("warn", event, details);
  },
  error(event, error, details) {
    write("error", event, { ...details, ...serializeError(error) });
  },
};
