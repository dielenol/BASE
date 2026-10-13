import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/env", () => ({ requireEnv: () => "deterministic-planning-test-secret" }));
import { planningFingerprint, signPlanningToken, verifyPlanningToken } from "./token";
import type { PlanningToken } from "./schemas";
const userId = "850ea21c-7460-41c7-8442-aa6b80797dc0";
const payload: PlanningToken = { version: 1, userId, calendarId: userId, fingerprint: planningFingerprint({ revision: 1 }), mode: "current", issuedAt: "2026-10-12T00:00:00.000Z", expiresAt: "2026-10-12T00:10:00.000Z", timeZone: "Asia/Seoul", period: { start: "2026-10-12", end: "2026-10-18", days: ["2026-10-12"] }, proposals: [] };
describe("signed server planning previews", () => {
  it("roundtrips the server payload", () => { expect(verifyPlanningToken(signPlanningToken(payload), userId)).toEqual(payload); });
  it("rejects tampering, malformed tokens and another user's replay", () => {
    const token = signPlanningToken(payload);
    const [body, signature] = token.split(".");
    const tampered = Buffer.from(JSON.stringify({ ...payload, calendarId: "d822f0e9-774a-4b58-98ac-705f7b7a0d96" })).toString("base64url");
    expect(() => verifyPlanningToken(`${tampered}.${signature}`, userId)).toThrow();
    expect(() => verifyPlanningToken(`${body}.x`, userId)).toThrow();
    expect(() => verifyPlanningToken(token, "d822f0e9-774a-4b58-98ac-705f7b7a0d96")).toThrow();
  });
});
