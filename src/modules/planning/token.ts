import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { requireEnv } from "@/lib/env";
import { PublicHttpError } from "@/lib/errors";
import { planningTokenSchema, type PlanningToken } from "./schemas";
export function planningFingerprint(value: unknown) { return createHash("sha256").update(JSON.stringify(value)).digest("hex"); }
export function signPlanningToken(payload: PlanningToken) {
  const body = Buffer.from(JSON.stringify(planningTokenSchema.parse(payload))).toString("base64url");
  const signature = createHmac("sha256", requireEnv("AUTH_SECRET")).update(`life-os-planning-v1:${body}`).digest("base64url");
  return `${body}.${signature}`;
}
export function verifyPlanningToken(token: string, userId: string): PlanningToken {
  const invalid = () => new PublicHttpError(400, "INVALID_PLANNING_PREVIEW", "유효한 배치 미리보기를 다시 만들어주세요.");
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra || !/^[a-zA-Z0-9_-]+$/.test(body) || !/^[a-zA-Z0-9_-]{43}$/.test(signature)) throw invalid();
  const expected = createHmac("sha256", requireEnv("AUTH_SECRET")).update(`life-os-planning-v1:${body}`).digest();
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw invalid();
  let payload: PlanningToken;
  try { payload = planningTokenSchema.parse(JSON.parse(Buffer.from(body, "base64url").toString("utf8"))); } catch { throw invalid(); }
  if (payload.userId !== userId) throw invalid();
  return payload;
}
