import { createHmac, timingSafeEqual } from "node:crypto";

export const WAKE_BODY = '{"reason":"jobs_changed"}';
export const WAKE_TIMESTAMP_HEADER = "x-life-os-timestamp";
export const WAKE_SIGNATURE_HEADER = "x-life-os-signature";

export function createWakeSignature(secret: string, timestamp: string, rawBody: string): string {
  return createHmac("sha256", secret)
    .update(`${timestamp}\n${rawBody}`, "utf8")
    .digest("base64url");
}

function constantTimeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left, "utf8");
  const rightBuffer = Buffer.from(right, "utf8");
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

export function verifyBearer(header: string | undefined, expected: string): boolean {
  if (!header?.startsWith("Bearer ")) return false;
  return constantTimeEqual(header.slice("Bearer ".length), expected);
}

export type WakeVerification =
  | { ok: true; replayKey: string }
  | { ok: false; reason: "body" | "timestamp" | "stale" | "signature" };

export function verifyWakeRequest(input: {
  secret: string;
  timestamp: string | undefined;
  signature: string | undefined;
  rawBody: string;
  nowMs: number;
  replayWindowMs: number;
}): WakeVerification {
  if (input.rawBody !== WAKE_BODY) return { ok: false, reason: "body" };
  if (!input.timestamp || !/^\d{13}$/.test(input.timestamp)) {
    return { ok: false, reason: "timestamp" };
  }
  const timestampMs = Number(input.timestamp);
  if (!Number.isSafeInteger(timestampMs)) return { ok: false, reason: "timestamp" };
  if (Math.abs(input.nowMs - timestampMs) > input.replayWindowMs) {
    return { ok: false, reason: "stale" };
  }
  if (!input.signature) return { ok: false, reason: "signature" };
  const expected = createWakeSignature(input.secret, input.timestamp, input.rawBody);
  if (!constantTimeEqual(input.signature, expected)) return { ok: false, reason: "signature" };
  return { ok: true, replayKey: input.signature };
}

export class ReplayCache {
  readonly #entries = new Map<string, number>();

  constructor(private readonly ttlMs: number) {}

  consume(key: string, nowMs: number): boolean {
    for (const [entry, expiresAt] of this.#entries) {
      if (expiresAt <= nowMs) this.#entries.delete(entry);
    }
    if (this.#entries.has(key)) return false;
    this.#entries.set(key, nowMs + this.ttlMs);
    return true;
  }
}

export class FixedWindowRateLimiter {
  readonly #windows = new Map<string, { startsAt: number; count: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs = 60_000,
  ) {}

  allow(key: string, nowMs: number): boolean {
    const current = this.#windows.get(key);
    if (!current || nowMs - current.startsAt >= this.windowMs) {
      this.#windows.set(key, { startsAt: nowMs, count: 1 });
      return true;
    }
    if (current.count >= this.limit) return false;
    current.count += 1;
    return true;
  }
}
