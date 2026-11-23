import { z } from "zod";
export const createAgentConversationSchema = z.object({ title: z.string().trim().min(1).max(100).optional(), thinkingProjectId: z.uuid().optional() }).strict();
export function parseAgentConversationProject(url: URL) {
  return z.uuid().optional().parse(url.searchParams.get("thinkingProjectId") ?? undefined);
}
export { createAgentChatTurnSchema } from "@/modules/agent-runs/schemas";
