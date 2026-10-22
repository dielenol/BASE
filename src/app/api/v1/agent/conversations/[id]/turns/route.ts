import { after } from "next/server";
import { z } from "zod";
import { jsonError } from "@/lib/http";
import { readAgentBody, requireAgentBrowser } from "@/modules/agent-auth/http";
import { createAgentConversationTurn } from "@/modules/agent-conversations/repository";
import { createAgentChatTurnSchema } from "@/modules/agent-conversations/schemas";
import { scheduleAgentWorkerWake } from "@/modules/agent-runs/wake";

export async function POST(request: Request, context: RouteContext<"/api/v1/agent/conversations/[id]/turns">) {
  try {
    const user = await requireAgentBrowser(request, true);
    const input = createAgentChatTurnSchema.parse(JSON.parse(await readAgentBody(request, 20_000)));
    const run = await createAgentConversationTurn(user.id, z.uuid().parse((await context.params).id), input);
    if (run.status === "queued") after(scheduleAgentWorkerWake);
    return Response.json({ run }, { status: 202, headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
