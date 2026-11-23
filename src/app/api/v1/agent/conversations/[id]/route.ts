import { z } from "zod";
import { jsonError } from "@/lib/http";
import { requireAgentBrowser } from "@/modules/agent-auth/http";
import { deleteAgentConversation, getAgentConversation } from "@/modules/agent-conversations/repository";
import { decodeAgentCursor } from "@/modules/agent-conversations/cursor";
import { parseAgentConversationProject } from "@/modules/agent-conversations/schemas";

export async function GET(request: Request, context: RouteContext<"/api/v1/agent/conversations/[id]">) {
  try {
    const user = await requireAgentBrowser(request);
    const url = new URL(request.url);
    return Response.json(await getAgentConversation(user.id, z.uuid().parse((await context.params).id), new Date(), decodeAgentCursor(url.searchParams.get("before")), parseAgentConversationProject(url)), { headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}

export async function DELETE(request: Request, context: RouteContext<"/api/v1/agent/conversations/[id]">) {
  try {
    const user = await requireAgentBrowser(request, true);
    return Response.json(await deleteAgentConversation(user.id, z.uuid().parse((await context.params).id), parseAgentConversationProject(new URL(request.url))), { headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
