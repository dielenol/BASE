import { describe, expect, it } from "vitest";

import {
  createWakeSignature,
  ReplayCache,
  verifyBearer,
  verifyWakeRequest,
  WAKE_BODY,
} from "./security.js";

describe("worker request security", () => {
  const secret = "secret".repeat(8);
  const nowMs = 1_800_000_000_000;
  const timestamp = String(nowMs);

  it("accepts the exact Next wake contract", () => {
    const signature = createWakeSignature(secret, timestamp, WAKE_BODY);
    expect(verifyWakeRequest({
      secret,
      timestamp,
      signature,
      rawBody: WAKE_BODY,
      nowMs,
      replayWindowMs: 300_000,
    })).toEqual({ ok: true, replayKey: signature });
  });

  it("rejects changed bodies, stale timestamps, and signatures", () => {
    const signature = createWakeSignature(secret, timestamp, WAKE_BODY);
    expect(verifyWakeRequest({
      secret,
      timestamp,
      signature,
      rawBody: '{"reason":"other"}',
      nowMs,
      replayWindowMs: 300_000,
    })).toEqual({ ok: false, reason: "body" });
    expect(verifyWakeRequest({
      secret,
      timestamp,
      signature,
      rawBody: WAKE_BODY,
      nowMs: nowMs + 300_001,
      replayWindowMs: 300_000,
    })).toEqual({ ok: false, reason: "stale" });
    expect(verifyWakeRequest({
      secret,
      timestamp,
      signature: "invalid",
      rawBody: WAKE_BODY,
      nowMs,
      replayWindowMs: 300_000,
    })).toEqual({ ok: false, reason: "signature" });
  });

  it("consumes signatures once within the replay window", () => {
    const cache = new ReplayCache(300_000);
    expect(cache.consume("signature", nowMs)).toBe(true);
    expect(cache.consume("signature", nowMs + 1)).toBe(false);
    expect(cache.consume("signature", nowMs + 300_001)).toBe(true);
  });

  it("compares readiness bearer tokens", () => {
    expect(verifyBearer("Bearer ready-token", "ready-token")).toBe(true);
    expect(verifyBearer("Bearer wrong", "ready-token")).toBe(false);
    expect(verifyBearer(undefined, "ready-token")).toBe(false);
  });
});
