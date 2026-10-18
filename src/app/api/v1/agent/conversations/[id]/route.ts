import { z } from "zod";
import { jsonError } from "@/lib/http";
import { requireAgentBrowser } from "@/modules/agent-auth/http";
import { getAgentConversation } from "@/modules/agent-conversations/repository";

export async function GET(request: Request, context: RouteContext<"/api/v1/agent/conversations/[id]">) {
  try {
    const user = await requireAgentBrowser(request);
    return Response.json(await getAgentConversation(user.id, z.uuid().parse((await context.params).id)), { headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
