import "server-only";
import { and, desc, eq, lt, or } from "drizzle-orm";
import { getDb } from "@/db/client";
import { agentConversations } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import { assertAgentChatEnabled } from "@/modules/agent-auth/capabilities";
import { createAgentChatTurn, deleteAgentConversationWithRuns, listAgentConversationRunsPage, type AgentRunCursor } from "@/modules/agent-runs/repository";
import { createAgentConversationSchema } from "./schemas";
import { encodeAgentCursor } from "./cursor";

function dto(conversation: typeof agentConversations.$inferSelect) {
  return { id: conversation.id, title: conversation.title, createdAt: conversation.createdAt.toISOString(), updatedAt: conversation.updatedAt.toISOString() };
}
export type AgentConversationDto = ReturnType<typeof dto>;
export async function createAgentConversation(userId: string, input: { title?: string } = {}, now = new Date()) {
  assertAgentChatEnabled(userId);
  const { title = "새 대화" } = createAgentConversationSchema.parse(input);
  const [conversation] = await getDb().insert(agentConversations).values({ userId, title, createdAt: now, updatedAt: now }).returning();
  return dto(conversation);
}
export async function listAgentConversations(userId: string) {
  return (await listAgentConversationsPage(userId)).conversations;
}
export async function listAgentConversationsPage(userId: string, cursor?: AgentRunCursor) {
  const rows = await getDb().select().from(agentConversations).where(and(eq(agentConversations.userId, userId), cursor ? or(lt(agentConversations.updatedAt, cursor.createdAt), and(eq(agentConversations.updatedAt, cursor.createdAt), lt(agentConversations.id, cursor.id))) : undefined)).orderBy(desc(agentConversations.updatedAt), desc(agentConversations.id)).limit(51);
  const conversations = rows.slice(0, 50);
  const last = conversations.at(-1);
  return { conversations: conversations.map(dto), nextCursor: rows.length > 50 && last ? encodeAgentCursor(last.updatedAt, last.id) : null };
}
export async function getAgentConversation(userId: string, id: string, now = new Date(), before?: AgentRunCursor) {
  const [conversation] = await getDb().select().from(agentConversations).where(and(eq(agentConversations.userId, userId), eq(agentConversations.id, id)));
  if (!conversation) throw new PublicHttpError(404, "AGENT_CONVERSATION_NOT_FOUND", "대화를 찾을 수 없습니다.");
  return { conversation: dto(conversation), ...await listAgentConversationRunsPage(userId, id, now, before) };
}
export async function createAgentConversationTurn(userId: string, conversationId: string, input: { requestId: string; prompt: string }, now = new Date()) {
  return createAgentChatTurn(userId, conversationId, input, now);
}
export async function deleteAgentConversation(userId: string, id: string) {
  return deleteAgentConversationWithRuns(userId, id);
}
