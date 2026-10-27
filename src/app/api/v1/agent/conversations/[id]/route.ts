import { z } from "zod";
import { jsonError } from "@/lib/http";
import { requireAgentBrowser } from "@/modules/agent-auth/http";
import { deleteAgentConversation, getAgentConversation } from "@/modules/agent-conversations/repository";
import { decodeAgentCursor } from "@/modules/agent-conversations/cursor";

export async function GET(request: Request, context: RouteContext<"/api/v1/agent/conversations/[id]">) {
  try {
    const user = await requireAgentBrowser(request);
    return Response.json(await getAgentConversation(user.id, z.uuid().parse((await context.params).id), new Date(), decodeAgentCursor(new URL(request.url).searchParams.get("before"))), { headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}

export async function DELETE(request: Request, context: RouteContext<"/api/v1/agent/conversations/[id]">) {
  try {
    const user = await requireAgentBrowser(request, true);
    return Response.json(await deleteAgentConversation(user.id, z.uuid().parse((await context.params).id)), { headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
