import { requireBackgroundBudget } from "@/lib/background-budget";
import { z } from "zod";
import { jsonError } from "@/lib/http";
import { readAgentBody, requireAgentBrowser } from "@/modules/agent-auth/http";
import { createAgentConversationTurn } from "@/modules/agent-conversations/repository";
import { createAgentChatTurnSchema } from "@/modules/agent-conversations/schemas";
import { requireAgentWorkerWakeConfig, scheduleAgentWorkerWake } from "@/modules/agent-runs/wake";

export async function POST(request: Request, context: RouteContext<"/api/v1/agent/conversations/[id]/turns">) {
  try {
    const user = await requireAgentBrowser(request, true);
    // A full set of excerpt selections may exceed 64 KiB after UTF-8 encoding.
    const input = createAgentChatTurnSchema.parse(JSON.parse(await readAgentBody(request, 196_608)));
    requireAgentWorkerWakeConfig();
    await requireBackgroundBudget();
    const run = await createAgentConversationTurn(user.id, z.uuid().parse((await context.params).id), input);
    if (run.status === "queued") await scheduleAgentWorkerWake({ runId: run.id, requestId: input.requestId });
    return Response.json({ run }, { status: 202, headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
