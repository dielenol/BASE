import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { agentConversations } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import { assertAgentChatEnabled } from "@/modules/agent-auth/capabilities";
import { createAgentChatTurn, listAgentConversationRuns } from "@/modules/agent-runs/repository";
import { createAgentConversationSchema } from "./schemas";

function dto(conversation: typeof agentConversations.$inferSelect) {
  return { id: conversation.id, title: conversation.title, createdAt: conversation.createdAt.toISOString(), updatedAt: conversation.updatedAt.toISOString() };
}
export type AgentConversationDto = ReturnType<typeof dto>;
export async function createAgentConversation(userId: string, input: { title?: string } = {}, now = new Date()) {
  assertAgentChatEnabled(userId);
  const { title = "새 대화" } = createAgentConversationSchema.parse(input);
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`agent-conversation-create:${userId}`}, 0))`);
    const rows = await tx.select({ id: agentConversations.id }).from(agentConversations).where(eq(agentConversations.userId, userId)).limit(100);
    if (rows.length >= 100) throw new PublicHttpError(429, "AGENT_CONVERSATION_COUNT_LIMIT", "대화 보관 한도에 도달했습니다.");
    const [conversation] = await tx.insert(agentConversations).values({ userId, title, createdAt: now, updatedAt: now }).returning();
    return dto(conversation);
  });
}
export async function listAgentConversations(userId: string) {
  return (await getDb().select().from(agentConversations).where(eq(agentConversations.userId, userId)).orderBy(desc(agentConversations.updatedAt), desc(agentConversations.id)).limit(100)).map(dto);
}
export async function getAgentConversation(userId: string, id: string, now = new Date()) {
  const [conversation] = await getDb().select().from(agentConversations).where(and(eq(agentConversations.userId, userId), eq(agentConversations.id, id)));
  if (!conversation) throw new PublicHttpError(404, "AGENT_CONVERSATION_NOT_FOUND", "대화를 찾을 수 없습니다.");
  return { conversation: dto(conversation), runs: await listAgentConversationRuns(userId, id, now) };
}
export async function createAgentConversationTurn(userId: string, conversationId: string, input: { requestId: string; prompt: string }, now = new Date()) {
  return createAgentChatTurn(userId, conversationId, input, now);
}
