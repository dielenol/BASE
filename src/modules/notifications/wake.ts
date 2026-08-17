import "server-only";

import { createHmac } from "node:crypto";

const WAKE_BODY = JSON.stringify({ reason: "jobs_changed" });
const WAKE_TIMEOUT_MS = 1_500;
const WAKE_ATTEMPTS = 3;

export function createWorkerWakeSignature(
  secret: string,
  timestamp: string,
  body = WAKE_BODY,
) {
  return createHmac("sha256", secret)
    .update(`${timestamp}\n${body}`)
    .digest("base64url");
}

export async function scheduleWorkerWake() {
  const baseUrl = process.env.LIFE_OS_WORKER_URL;
  const secret = process.env.LIFE_OS_WORKER_WAKE_SECRET;
  if (!baseUrl && !secret) return { status: "disabled" as const };
  if (!baseUrl || !secret) {
    console.error("Life OS worker wake is misconfigured", {
      code: "INCOMPLETE_WORKER_WAKE_CONFIG",
    });
    return { status: "failed" as const, code: "INCOMPLETE_WORKER_WAKE_CONFIG" };
  }
  if (Buffer.byteLength(secret, "utf8") < 32) {
    console.error("Life OS worker wake is misconfigured", {
      code: "INVALID_WORKER_WAKE_SECRET",
    });
    return { status: "failed" as const, code: "INVALID_WORKER_WAKE_SECRET" };
  }

  let wakeUrl: URL;
  try {
    wakeUrl = new URL("/internal/wake", baseUrl);
  } catch {
    console.error("Life OS worker wake is misconfigured", { code: "INVALID_WORKER_URL" });
    return { status: "failed" as const, code: "INVALID_WORKER_URL" };
  }
  if (!isAllowedWorkerUrl(wakeUrl)) {
    console.error("Life OS worker wake is misconfigured", { code: "INSECURE_WORKER_URL" });
    return { status: "failed" as const, code: "INSECURE_WORKER_URL" };
  }

  for (let attempt = 1; attempt <= WAKE_ATTEMPTS; attempt += 1) {
    const timestamp = Date.now().toString();
    try {
      const response = await fetch(wakeUrl, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-life-os-timestamp": timestamp,
          "x-life-os-signature": createWorkerWakeSignature(secret, timestamp),
        },
        body: WAKE_BODY,
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(WAKE_TIMEOUT_MS),
      });
      if (response.ok) return { status: "sent" as const, attempt };
      if (response.status >= 400 && response.status < 500 && response.status !== 429) {
        console.error("Life OS worker wake was rejected", {
          code: "WAKE_REJECTED",
          status: response.status,
        });
        return { status: "failed" as const, code: "WAKE_REJECTED" };
      }
    } catch {
      // A recovery scan is the durable fallback. Retry only within this invocation.
    }

    if (attempt < WAKE_ATTEMPTS) {
      await new Promise((resolve) => setTimeout(resolve, attempt * 150));
    }
  }

  console.error("Life OS worker wake failed", { code: "WAKE_UNAVAILABLE" });
  return { status: "failed" as const, code: "WAKE_UNAVAILABLE" };
}

function isAllowedWorkerUrl(url: URL) {
  if (url.protocol === "https:") return true;
  return process.env.NODE_ENV !== "production" &&
    url.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
}
