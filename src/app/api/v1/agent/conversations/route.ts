import { jsonError } from "@/lib/http";
import { agentChatEnabled, readAgentBody, requireAgentBrowser } from "@/modules/agent-auth/http";
import { createAgentConversation, listAgentConversations } from "@/modules/agent-conversations/repository";
import { createAgentConversationSchema } from "@/modules/agent-conversations/schemas";

export async function GET(request: Request) {
  try {
    const user = await requireAgentBrowser(request);
    const enabled = agentChatEnabled(user.id);
    return Response.json({ enabled, conversations: enabled ? await listAgentConversations(user.id) : [] }, { headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
export async function POST(request: Request) {
  try {
    const user = await requireAgentBrowser(request, true);
    const input = createAgentConversationSchema.parse(JSON.parse(await readAgentBody(request, 1024)));
    return Response.json({ conversation: await createAgentConversation(user.id, input) }, { status: 201, headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
