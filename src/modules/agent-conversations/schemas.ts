import { z } from "zod";
export const createAgentConversationSchema = z.object({ title: z.string().trim().min(1).max(100).optional() }).strict();
export { createAgentChatTurnSchema } from "@/modules/agent-runs/schemas";
