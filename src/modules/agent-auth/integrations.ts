import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { agentIntegrations } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";

export const createIntegrationSchema = z.object({ name: z.string().trim().min(1).max(80) }).strict();
const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const projection = {
  id: agentIntegrations.id, name: agentIntegrations.name, scopes: agentIntegrations.scopes,
  expiresAt: agentIntegrations.expiresAt, revokedAt: agentIntegrations.revokedAt,
  lastUsedAt: agentIntegrations.lastUsedAt, createdAt: agentIntegrations.createdAt,
};
export async function listAgentIntegrations(userId: string) {
  return getDb().select(projection).from(agentIntegrations).where(eq(agentIntegrations.userId, userId)).orderBy(desc(agentIntegrations.createdAt)).limit(30);
}
export async function createAgentIntegration(userId: string, input: unknown, now = new Date()) {
  const { name } = createIntegrationSchema.parse(input);
  const active = await getDb().select({ id: agentIntegrations.id }).from(agentIntegrations).where(and(eq(agentIntegrations.userId, userId), isNull(agentIntegrations.revokedAt), gt(agentIntegrations.expiresAt, now))).limit(10);
  if (active.length >= 10) throw new PublicHttpError(429, "AGENT_INTEGRATION_LIMIT", "기존 연결을 폐기한 뒤 새로 만들어주세요.");
  const token = `base_pat_${randomBytes(32).toString("base64url")}`;
  const [integration] = await getDb().insert(agentIntegrations).values({ userId, name, tokenHash: hash(token), scopes: ["read", "propose"], expiresAt: new Date(now.getTime() + 30 * 86_400_000), createdAt: now }).returning(projection);
  return { integration, token };
}
export async function revokeAgentIntegration(userId: string, id: string, now = new Date()) {
  const [row] = await getDb().update(agentIntegrations).set({ revokedAt: now }).where(and(eq(agentIntegrations.id, z.uuid().parse(id)), eq(agentIntegrations.userId, userId))).returning({ id: agentIntegrations.id });
  if (!row) throw new PublicHttpError(404, "AGENT_INTEGRATION_NOT_FOUND", "연결을 찾을 수 없습니다.");
}
export async function authenticateAgentIntegration(token: string, now = new Date()) {
  if (!/^base_pat_[A-Za-z0-9_-]{43}$/.test(token)) throw new PublicHttpError(401, "AGENT_INVALID_TOKEN", "유효한 연결 토큰이 필요합니다.");
  const [row] = await getDb().update(agentIntegrations).set({ lastUsedAt: now }).where(and(eq(agentIntegrations.tokenHash, hash(token)), isNull(agentIntegrations.revokedAt), gt(agentIntegrations.expiresAt, now))).returning({ userId: agentIntegrations.userId, scopes: agentIntegrations.scopes });
  if (!row) throw new PublicHttpError(401, "AGENT_INVALID_TOKEN", "연결 토큰이 만료되었거나 폐기되었습니다.");
  return row;
}
