import { jsonError } from "@/lib/http";
import { agentChatEnabled, readAgentBody, requireAgentBrowser } from "@/modules/agent-auth/http";
import { createAgentConversation, listAgentConversationsPage } from "@/modules/agent-conversations/repository";
import { createAgentConversationSchema, parseAgentConversationProject } from "@/modules/agent-conversations/schemas";
import { decodeAgentCursor } from "@/modules/agent-conversations/cursor";

export async function GET(request: Request) {
  try {
    const user = await requireAgentBrowser(request);
    const enabled = agentChatEnabled(user.id);
    const url = new URL(request.url);
    const cursor = decodeAgentCursor(url.searchParams.get("cursor"));
    const thinkingProjectId = parseAgentConversationProject(url);
    return Response.json({ enabled, ...(enabled ? await listAgentConversationsPage(user.id, cursor, thinkingProjectId) : { conversations: [], nextCursor: null }) }, { headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
export async function POST(request: Request) {
  try {
    const user = await requireAgentBrowser(request, true);
    const input = createAgentConversationSchema.parse(JSON.parse(await readAgentBody(request, 1024)));
    return Response.json({ conversation: await createAgentConversation(user.id, input) }, { status: 201, headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
